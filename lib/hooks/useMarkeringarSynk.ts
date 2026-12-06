'use client';

// Planeringsvyns markeringar: lokalt först, kö mot servern, och hämtning som SAMMANFOGAS med det som väntar (lib/markeringSynk + lib/markeringSynkKo).
// En hook så att exakt samma kod körs av sidan och av testerna (sidan själv går inte att montera i test).
//
//   • Ny/ändrad markering → det lokala lagret (IndexedDB) INNAN något annat; kön skickar den till servern och försöker igen utan att kasta.
//   • Borttagen markering → en grav i det lokala lagret tills servern bekräftat; en hämtning släpper aldrig tillbaka den.
//   • Öppna trakten → det lokala visas först (serverns senast sparade bild + det som väntar); sedan skickas det som väntar, servern läses och de
//     lokala ändringarna läggs OVANPÅ. Ingen hämtning tar bort eller skriver över en lokal ändring som inte kommit fram.
//   • En markering räknas som "känd" (persisted*) FÖRST när den ligger i det lokala lagret — inte innan, som förut (då markerades den som sparad innan
//     upserten gjorts, en misslyckad upsert loggades bara, och den såg ren ut för alltid).

import { useCallback, useEffect, useRef, useState } from 'react';
import type { RaderingsKontext } from '../markeringSkydd';
import { hamtaMarkeringarSammanfogade, korMarkeringSynk, laggMarkeringDelete, laggMarkeringUpsert, lasLokaltForst } from '../markeringSynkKo';
import { tomFotoForMarkering } from '../markeringFotoKo';
import type { ServerRad } from '../markeringSynk';
import { BORTTAGEN_MS } from '../borttagenKvitto';
import { stampla } from '../nyttFranPlaneraren';
import { hamtningBackoffMs, loggaHamtning, sovTillNatEllerTid } from '../hamtning';

type Ref<T> = { current: T };

export interface MarkeringarSynkRefs {
  /** id:n som är "kända" (finns på servern eller i det lokala lagret) */
  persistedIds: Ref<Set<string>>;
  /** senast kända JSON per markering — bara markeringar vars JSON skiljer sig från denna skrivs (dirty-only) */
  persistedSnapshot: Ref<Map<string, string>>;
  mergeChecked: Ref<Set<string>>;
  /** vilket objekt `markers` tillhör (skrivvägarna bailar om det inte är valt objekt) */
  objekt: Ref<string | undefined>;
  /** en merge/skrivning pågår → skjut upp en hämtning */
  sparPagar: Ref<boolean>;
  /** handen ritar/placerar → skjut upp en hämtning */
  upptagen: Ref<boolean>;
}

export interface MarkeringarSynkIn<M extends { id: string | number }> {
  objektId: string | undefined;
  markers: M[];
  markersLoaded: boolean;
  setMarkers: (v: M[]) => void;
  setMarkersLoaded: (b: boolean) => void;
  typAv: (m: M) => string;
  /** serverns rader för objektet; null = gick inte att läsa */
  hamtaServer: (objektId: string) => Promise<ServerRad[] | null>;
  refs: MarkeringarSynkRefs;
  setUppdaterar?: (b: boolean) => void;
  /** Vem som sparar (lib/nyttFranPlaneraren): stämplas som `andradAv`/`andradAvNamn` i det som skrivs, så andra skärmar kan säga "Nytt från Martin". Utan den skrivs markeringen som förut. */
  forfattare?: () => { id: string | null; namn: string } | null;
  /** Vilken vy/maskin en radering görs från (lib/markeringSkydd.raderingsVy): följer med graven till servern, där raderingsloggen sparar det tillsammans med vem som raderade. */
  raderingsKontext?: () => RaderingsKontext | null;
  /** efter att en hämtning lagts in: `farsk` = serverns rader lästes just nu (annars den sparade bilden) */
  onHamtad?: (r: { markers: M[]; farsk: boolean; efterRefetch: boolean }) => void;
}

const RETRY_MAX = 15;
/** Så länge får en trakt öppnas utan att serverns markeringar lästs innan föraren får veta det (raden "Symbolerna laddas inte …"). */
export const MARKERINGAR_LADDAR_INTE_MS = 10_000;

/** Ett väntande foto städas FÖRST när Ångra-raden gått ut (BORTTAGEN_MS + marginal för att Ångra-trycket ska hinna bli en lokal sparning). Ångra ger
 *  tillbaka markeringen MED fotot. Modulnivå: städningen ska ske även om sidan hunnit lämnas. */
export const FOTO_STAD_MS = BORTTAGEN_MS + 2000;
const fotoStad = new Map<string, ReturnType<typeof setTimeout>>();
const avbrytFotoStad = (nyckel: string) => { const t = fotoStad.get(nyckel); if (t) { clearTimeout(t); fotoStad.delete(nyckel); } };

export function useMarkeringarSynk<M extends { id: string | number }>(i: MarkeringarSynkIn<M>) {
  const inRef = useRef(i);
  inRef.current = i;
  const flushData = useRef({ markers: i.markers, objektId: i.objektId, loaded: i.markersLoaded });
  flushData.current = { markers: i.markers, objektId: i.objektId, loaded: i.markersLoaded };
  const sparPagarPerId = useRef<Map<string, Promise<void>>>(new Map());
  const lokaltPagar = useRef<Set<string>>(new Set());
  const syncTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const refetchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const refetchForsok = useRef(0);
  const senasteRefetch = useRef(0);
  const lagraNuRef = useRef<() => Promise<void>>(async () => {});
  const senasteFel = useRef<string | null>(null);
  const senasteAntal = useRef(0);
  const refetchRef = useRef<(force: boolean) => Promise<boolean>>(async () => true);
  /** true = serverns markeringar har inte lästs 10 s efter att trakten öppnats (visas som en rad; försvinner när de lästs). */
  const [laddarInte, setLaddarInte] = useState(false);

  // Skriver en markering till det lokala lagret. "Känd" sätts först när den ligger där; misslyckas skrivningen ser den fortfarande ändrad ut → nästa varv.
  const lagraLokalt = useCallback(async (objektId: string, marker: M): Promise<void> => {
    const { refs, typAv } = inRef.current;
    const id = String(marker.id);
    avbrytFotoStad(`${objektId}/${id}`);   // markeringen finns (igen): fotot som väntar hör till den
    const json = JSON.stringify(marker);
    lokaltPagar.current.add(id);
    try {
      // Författaren stämplas bara i det som SKRIVS; minnets markering (och därmed `json` ovan) är orörd — annars skulle den se ändrad ut vid varje jämförelse.
      const f = inRef.current.forfattare?.() ?? null;
      await laggMarkeringUpsert(objektId, (f ? stampla(marker, f) : marker) as any, typAv(marker));
      if (refs.objekt.current === objektId) {   // objektet kan ha bytts under skrivningen: de refs som finns nu hör till ett annat
        refs.persistedIds.current.add(id);
        refs.persistedSnapshot.current.set(id, json);
      }
    } catch (e) {
      console.error('Kunde inte spara markering lokalt (försöker igen):', e);
      setTimeout(() => { void lagraNuRef.current(); }, 3000);
    } finally {
      lokaltPagar.current.delete(id);
    }
  }, []);

  /** Skriver ALLA ändrade/nya markeringar i minnet lokalt nu (dirty-only: en markering som bara ligger orörd i minnet skrivs inte om). */
  lagraNuRef.current = async () => {
    const { markers: ms, objektId, loaded } = flushData.current;
    const { refs } = inRef.current;
    if (!objektId || !loaded || refs.objekt.current !== objektId) return;
    if (syncTimeout.current) { clearTimeout(syncTimeout.current); syncTimeout.current = null; }
    const dirty = ms.filter((m) => refs.persistedSnapshot.current.get(String(m.id)) !== JSON.stringify(m));
    await Promise.all(dirty.map((m) => lagraLokalt(objektId, m)));
  };

  const saveMarker = useCallback(async (marker: M) => {
    const objektId = inRef.current.objektId;
    if (!objektId) return;
    const id = String(marker.id);
    const sparning = lagraLokalt(String(objektId), marker);
    sparPagarPerId.current.set(id, sparning);
    try { await sparning; } finally { if (sparPagarPerId.current.get(id) === sparning) sparPagarPerId.current.delete(id); }
  }, [lagraLokalt]);

  const deleteMarker = useCallback(async (markerId: string | number) => {
    const { objektId, refs } = inRef.current;
    if (!objektId) return;
    const oid = String(objektId);
    const mid = String(markerId);
    // Ett foto som väntar på uppladdning hör till markeringen: tas den bort ska fotot bort också (Storage-filen städas av nattcronet) — men FÖRST när
    // Ångra-raden gått ut, och inte om markeringen då är tillbaka i minnet (Ångra ger tillbaka markeringen med sitt väntande foto).
    const fotoNyckel = `${oid}/${mid}`;
    avbrytFotoStad(fotoNyckel);
    fotoStad.set(fotoNyckel, setTimeout(() => {
      fotoStad.delete(fotoNyckel);
      const nu = flushData.current;
      if (nu.objektId != null && String(nu.objektId) === oid && nu.markers.some((m) => String(m.id) === mid)) return;   // tillbaka (Ångra)
      tomFotoForMarkering(oid, mid).catch(() => {});
    }, FOTO_STAD_MS));
    // En lokal sparning som är på väg ska vara klar FÖRE graven läggs — annars kan den skriva över den.
    const pagar = sparPagarPerId.current.get(mid);
    if (pagar) { try { await pagar; } catch { /* loggas redan */ } }
    // Glöm "känd"-status: kommer markeringen tillbaka (Ångra/undo) ska den räknas som NY och sparas igen (en ny ändring ersätter graven).
    refs.persistedIds.current.delete(mid);
    refs.persistedSnapshot.current.delete(mid);
    try { await laggMarkeringDelete(oid, mid, inRef.current.raderingsKontext?.() ?? null); } catch (e) { console.error('Kunde inte lägga raderingen lokalt:', e); }
    // Fotofilen i Storage RÖRS INTE här: Ångra måste kunna ge tillbaka markeringen med sitt foto.
  }, []);

  // ── Ladda när objektet byts ─────────────────────────────────────────────────────────────────────────────────────────
  useEffect(() => {
    const { setMarkersLoaded, setMarkers, refs, hamtaServer, onHamtad } = inRef.current;
    setMarkersLoaded(false);   // vid VARJE objektbyte: effekter som hänger på markersLoaded kör om för det NYA objektet
    const objektId = i.objektId;
    // Byte av trakt: den gamla traktens markeringar tas bort ur minnet DIREKT, så de aldrig ritas på den nya traktens plats medan den läses.
    // Först skrivs det som ändrats i den gamla trakten lokalt (under den GAMLA traktens id) — inget går förlorat av bytet.
    const gammalt = refs.objekt.current;
    if (gammalt !== undefined && gammalt !== objektId) {
      const fore = flushData.current.markers;
      const oid = String(gammalt);
      const dirty = fore.filter((m) => refs.persistedSnapshot.current.get(String(m.id)) !== JSON.stringify(m));
      for (const m of dirty) void lagraLokalt(oid, m);
      refs.objekt.current = undefined;
      setMarkers([]);
    }
    setLaddarInte(false);
    if (!objektId) return;
    let avbruten = false;
    const oppnad = Date.now();
    let farskLast = false;
    const larmTimer = setTimeout(() => {
      if (avbruten || farskLast) return;
      setLaddarInte(true);
      loggaHamtning('markeringar:saknas-10s', Date.now() - oppnad, { lokala: flushData.current.markers.length, fel: senasteFel.current });
    }, MARKERINGAR_LADDAR_INTE_MS);
    const laggIn = (laddade: M[]) => {
      refs.persistedIds.current = new Set(laddade.map((m) => String(m.id)));
      refs.persistedSnapshot.current = new Map(laddade.map((m) => [String(m.id), JSON.stringify(m)]));
      refs.mergeChecked.current = new Set(laddade.map((m) => String(m.id)));   // laddade basvägar ska aldrig utlösa merge-fråga
      refs.objekt.current = objektId;
      setMarkers(laddade);
      setMarkersLoaded(true);
    };
    (async () => {
      // 1) Det som finns LOKALT visas först (serverns senast sparade bild + det som väntar på att skickas) — innan nätet svarat, och utan täckning.
      const lokalt = await lasLokaltForst(objektId).catch(() => null);
      if (avbruten) return;
      if (lokalt) laggIn(lokalt.markers as M[]);
      // 2) Skicka det som väntar, läs servern, lägg de lokala väntande ändringarna OVANPÅ. Misslyckas läsningen används serverns senast sparade bild.
      const h = await hamtaMarkeringarSammanfogade(objektId, async () => {
        const rader = await hamtaServer(objektId);
        // Ändringar som gjorts sedan sidan öppnades (under hämtningen) skrivs lokalt NU — så de kommer med i sammanfogningen (även vid läsfel).
        await lagraNuRef.current().catch(() => {});
        return rader;
      });
      if (avbruten) return;    // objektet byttes under hämtningen
      laggIn(h.markers as M[]);
      senasteFel.current = h.fel;
      onHamtad?.({ markers: h.markers as M[], farsk: h.farsk, efterRefetch: false });
      // Läsningen lyckades: logga EN rad per trakt-öppning (antal) — så syns det i prod att varje maskinstart fick sina markeringar.
      let forsok = 0;
      let felNu = h.fel;
      if (h.farsk) { farskLast = true; setLaddarInte(false); loggaHamtning('markeringar:ok', Date.now() - oppnad, { antal: h.markers.length, forsok: 0 }); return; }
      // Gick inte att läsa (abort, nät, timeout): symbolerna får ALDRIG bli kvar tomma. Försök igen med växande väntetid tills det lyckas
      // (1, 2, 4, 8, 15, 30, 60 s; väcks av `online`), och logga varje misslyckat försök.
      for (;;) {
        forsok++;
        loggaHamtning('markeringar:fel', Date.now() - oppnad, { fel: felNu, forsok, lokala: h.markers.length });
        await sovTillNatEllerTid(hamtningBackoffMs(forsok));
        if (avbruten) return;
        const ok = await refetchRef.current(true);
        if (avbruten) return;
        if (ok) break;
        felNu = senasteFel.current;
      }
      farskLast = true;
      setLaddarInte(false);
      loggaHamtning('markeringar:ok-efter-retry', Date.now() - oppnad, { antal: senasteAntal.current, forsok });
    })();
    return () => { avbruten = true; clearTimeout(larmTimer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [i.objektId]);

  // ── Hämta om (fokus, manuellt tryck, realtime-radering) ─────────────────────────────────────────────────────────────
  /** true = serverns rader lästes och lades in (eller det fanns inget att hämta); false = lästes inte (felet i `senasteFel`) — den som försöker igen ska vänta och ta om. */
  const refetch = useCallback(async function refetchInner(force: boolean): Promise<boolean> {
    const { objektId, refs, setMarkers, setUppdaterar, hamtaServer, onHamtad } = inRef.current;
    if (!objektId) return true;
    if (!force && Date.now() - senasteRefetch.current < 5000) return true; // throttla auto-refetch

    // SKJUT UPP bara om handen RITAR/placerar just nu eller en merge skriver. Osparade ÄNDRINGAR behöver inte vänta: de skrivs lokalt först och
    // sammanfogas med serverns rader — en hämtning kan aldrig ta bort dem.
    const vanta = () => {
      if (refetchTimer.current) clearTimeout(refetchTimer.current);
      if (refetchForsok.current < RETRY_MAX) {          // ~13 s max väntan, sen ge upp tyst
        refetchForsok.current++;
        setUppdaterar?.(true);
        refetchTimer.current = setTimeout(() => { void refetchInner(force); }, 900);
      } else { refetchForsok.current = 0; setUppdaterar?.(false); }
    };
    if (refs.sparPagar.current || refs.upptagen.current) { vanta(); senasteFel.current = 'upptagen'; return false; }

    refetchForsok.current = 0;
    senasteRefetch.current = Date.now();
    setUppdaterar?.(true);
    try {
      const h = await hamtaMarkeringarSammanfogade(objektId, async () => {
        const rader = await hamtaServer(objektId);
        await lagraNuRef.current().catch(() => {});   // allt som ändrats i minnet — också under hämtningen — skrivs lokalt FÖRE sammanfogningen
        return rader;
      });
      if (!h.farsk) { senasteFel.current = h.fel; return false; }   // läsfel: behåll nuvarande, ingen ny stämpel
      if (refs.objekt.current !== objektId) return true;          // objekt bytt under hämtning
      // En ritning/merge som hann börja under hämtningen får inte avbrytas av att minnet byts: försök igen strax.
      if (refs.sparPagar.current || refs.upptagen.current) { vanta(); senasteFel.current = 'upptagen'; return false; }
      const laddade = h.markers as M[];
      refs.persistedIds.current = new Set(laddade.map((m) => String(m.id)));
      refs.persistedSnapshot.current = new Map(laddade.map((m) => [String(m.id), JSON.stringify(m)]));
      refs.mergeChecked.current = new Set(laddade.map((m) => String(m.id)));
      setMarkers(laddade);
      onHamtad?.({ markers: laddade, farsk: true, efterRefetch: true });
      senasteFel.current = null;
      senasteAntal.current = laddade.length;
      return true;
    } finally {
      setUppdaterar?.(false);
    }
  }, []);
  refetchRef.current = refetch;

  // ── Lokal sparning vid ändringar ────────────────────────────────────────────────────────────────────────────────────
  // NYA markeringar skrivs till det lokala lagret direkt; ändringar av befintliga efter en kort stillhet (kommentarer skrivs tecken för tecken).
  useEffect(() => {
    const { objektId, markers, markersLoaded, refs } = i;
    if (!objektId || !markersLoaded || refs.objekt.current !== objektId) return;
    const oid = String(objektId);
    for (const m of markers) {
      const id = String(m.id);
      if (!refs.persistedIds.current.has(id) && !lokaltPagar.current.has(id)) void lagraLokalt(oid, m);   // NY: direkt
    }
    if (syncTimeout.current) clearTimeout(syncTimeout.current);
    syncTimeout.current = setTimeout(() => { syncTimeout.current = null; void lagraNuRef.current(); }, 400);
    return () => { if (syncTimeout.current) clearTimeout(syncTimeout.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [i.markers, i.objektId, i.markersLoaded]);

  // ── Skriv lokalt NU när appen bakgrundas/stängs; kön får ett första varv ──────────────────────────────────────────────
  useEffect(() => {
    const flush = () => {
      if (document.visibilityState !== 'hidden') return;
      void lagraNuRef.current().then(() => korMarkeringSynk(true));
    };
    document.addEventListener('visibilitychange', flush);
    window.addEventListener('pagehide', flush);
    return () => {
      document.removeEventListener('visibilitychange', flush);
      window.removeEventListener('pagehide', flush);
    };
  }, []);

  return { saveMarker, deleteMarker, refetch, lagraNu: () => lagraNuRef.current(), laddarInte };
}
