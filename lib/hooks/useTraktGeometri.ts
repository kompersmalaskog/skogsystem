'use client';

// Trakt-geometri: Vidas objekt_geometri (hämtning, sparad kopia, ritning), hänsynsytor, fastighetsgräns (rågång), lagerknapparnas synlighet, reglagen
// (bakgrundens styrka, överläggens opacitet), traktdelarnas delytor + nummerserien, nedtoningen utanför trakten, justerade delar och "Kör & fara" (flyttat ordagrant ur
// components/planering/PlannerKarna.tsx, steg 4F-2 — bara flytt). Effekterna och minnena ligger i samma ordning som i sidan. Tillstånden `traktGeo`, `traktGeoHamtadFor`, `geoTyper`,
// `geoKategorier` och refen `traktTonatForRef` ägs fortfarande av sidan (andra delar läser dem) och skickas in.
import { useEffect, useMemo, useRef, useState } from 'react';
import { FOKUS_HATCH_OPACITET, fokusOpacitet, medFokus } from '@/lib/fokusTrakt';
import { INGEN_TON, UTANFOR_TON_KALLA, UTANFOR_TON_LAGER, UTANFOR_TON_PA, byggTonYta, tonPaint, tonPolygonerMedEgna, traktPolygoner } from '../../lib/traktTon';
import { KARTLAGER_LAGER_ID } from '../../lib/kartlager';
import { KORVY_HANSYN_FYLLNING, KORVY_HANSYN_KANT, KORVY_HANSYN_STRECK, PLAN_HANSYN_FYLLNING, PLAN_HANSYN_KANT } from '../../lib/karta/korvyKonstanter';
import { RAA_LAGER_ALLTID } from '../../lib/raaStil';
import { RAGANG_KALLOR, fastighetsSynlighet, tillampaFastighetsSynlighet } from '../../lib/fastighetsgransKarta';
import { TRAKTGRANS_LAGER, tonaInLager } from '../../lib/kartTona';
import { arOvrigYta } from '@/lib/vidaYtaTyp';
import { kartBasPaint } from '../../lib/kartBas';
import { klassaTraktFeature, numreraObjekt, ringCentroid, traktdelDelytor, type TraktKategori } from '../../lib/traktGeometri';
import { lasGeometriMedCache, lasSparadGeometri } from '../../lib/geometriCache';
import { medAreal } from '../../lib/traktAreal';
import { medVidaNycklar } from '../../lib/vidaNycklar';
import { nyttSkalaMinne, tillampaLagerOpacitet } from '../../lib/lagerOpacitet';
import { styrkaFor } from '../../lib/kartReglage';
import { supabase } from '@/lib/supabase';
import { taForladdadTraktGeo } from '../../lib/maskinPositionDb';
import { traktGrans } from '../../lib/objektFlyg';
import { arVidaVo, lasVidaLager, skapaFornyare } from '../../lib/larm/vidaLager';

type Ref = { current: any };

// Förnyar sessionen före nytt försök att hämta Vidas lager (en utgången session ger tomma rader utan fel). Spärrad: högst en förnyelse per minut. EN gång per modul, som i sidan.
const fornyaSessionVida = skapaFornyare(() => supabase.auth.refreshSession());

export function useTraktGeometri(p: {
  mapInstanceRef: Ref; mapLibreReady: boolean; mapType: string; valtObjekt: any; markers: any[]; overlays: Record<string, any>; setOverlays: (f: (prev: any) => any) => void;
  geoTyper: Set<string>; setGeoTyper: (v: Set<string>) => void; setGeoKategorier: (v: Set<TraktKategori>) => void;
  traktGeo: any; setTraktGeo: (v: any) => void; traktGeoHamtadFor: string | null; setTraktGeoHamtadFor: (v: string | null) => void;
  vidaFel: { rapportera: (s: any) => void; forsok: number }; startKameraLasRef: Ref; korvyOppenRef: Ref; objektListaVal: boolean;
  korvyActive: boolean; korvyBasKarta: any; maskinlage: boolean; kartReglage: { styrkor: any; lagerOp: any };
  mapCenter: { lat: number; lng: number }; scale: number; ragang: any; vidaEtiketter: any; traktTonatForRef: Ref;
}) {
  const {
    mapInstanceRef, mapLibreReady, mapType, valtObjekt, markers, overlays, setOverlays, geoTyper, setGeoTyper, setGeoKategorier, traktGeo, setTraktGeo,
    traktGeoHamtadFor, setTraktGeoHamtadFor, vidaFel, startKameraLasRef, korvyOppenRef, objektListaVal, korvyActive, korvyBasKarta, maskinlage, kartReglage,
    mapCenter, scale, ragang, vidaEtiketter, traktTonatForRef,
  } = p;
  // === Trakt-geometri: hämta objekt_geometri, pumpa in + zooma till geometrins utsträckning ===
  const [geoOmTick, setGeoOmTick] = useState(0);   // det sparade gällde utan att servern svarat: fråga igen (lib/geometriCache)
  const geoRitadRef = useRef<{ id: string; version: string | null } | null>(null);   // vilken version av geometrin som ligger ritad för vilket objekt
  const traktGeoVisadForRef = useRef<string | null>(null);   // objektet vars geometri ligger i källan (eller laddas): ett NYTT objekt tömmer källan direkt
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    const src = map.getSource('trakt-geo-source') as any;
    if (!src) return;
    if (!valtObjekt?.id) { src.setData({ type: 'FeatureCollection', features: [] }); setGeoTyper(new Set()); setGeoKategorier(new Set()); setTraktGeo(null); setTraktGeoHamtadFor(null); vidaFel.rapportera('finns'); traktGeoVisadForRef.current = null; geoRitadRef.current = null; return; }
    // Byte av trakt: den gamla traktens gräns och ytor tas bort DIREKT — annars ligger de kvar på den nya traktens plats tills svaret kommit.
    if (traktGeoVisadForRef.current !== valtObjekt.id) {
      traktGeoVisadForRef.current = valtObjekt.id;
      geoRitadRef.current = null;
      src.setData({ type: 'FeatureCollection', features: [] });
      setGeoTyper(new Set()); setGeoKategorier(new Set()); setTraktGeo(null); setTraktGeoHamtadFor(null);
    }
    let avbruten = false;
    const stada: (() => void)[] = [];
    (async () => {
      // Startflödet och /maskin-sidan kan ha förladdat just det här objektets geometri (parallellt med kartans laddning). EN gång.
      // GROT-jobb som hör till ett virkesobjekt visar VIRKESOBJEKTETS traktgräns (och därmed dess ytor): objekt.hor_till_objekt_id (Starta jobb).
      const geoObjektId: string = (valtObjekt as any).hor_till_objekt_id || valtObjekt.id;
      const forladdad = geoObjektId === valtObjekt.id ? taForladdadTraktGeo(valtObjekt.id) : null;
      // Tre svar, aldrig två (lib/larm/vidaLager): finns / saknas (svaret kom, ingen geometri) / fel (hämtningen misslyckades — då visas raden
      // "Vidas lager saknas …" och sidan försöker igen, `vidaFel.forsok`). Ett hämtfel får aldrig se ut som "trakten har ingen geometri".
      // En Vida-trakt (numeriskt vo_nummer) har alltid traktgräns: tomt svar = fel (utgången session ger tomma rader UTAN fel), och sessionen förnyas före nytt försök.
      // Ett P-VO-jobb (privat / väntar på Vida): tomt = saknas på riktigt, ingen rad.
      // Rita en geometri: källan, tillstånden och (första gången) kameran. Anropas högst två gånger per trakt — först med det sparade, sedan bara om servern har en nyare.
      const visa = (fcIn: any, zooma: boolean) => {
        let fc: any = fcIn;
        // Varje feature får sin stabila nyckel (`_nyckel`, lib/vidaNycklar): vår kommentar och våra foton på Vidas objekt sparas hos oss under den nyckeln.
        fc = medVidaNycklar(fc);
        // Fokus på trakten: det som ligger helt utanför trakten (> 50 m från traktgränsen) ritas svagt och utan etikett (lib/fokusTrakt). Bara utseendet — larm och kort läser samma geometri.
        fc = medAreal(fc);   // fornlämnings- och nyckelbiotopsytor saknar Vidas areal: räkna den ur geometrin så att den MINSTA ytan vinner (lib/traktAreal)
        fc = medFokus(fc);
        src.setData(fc);
        setTraktGeo(fc);
        setTraktGeoHamtadFor(valtObjekt.id);     // svaret kom: geometri FINNS (batchas med setTraktGeo ovan)
        // Vilka _typ finns faktiskt (driver knapparna — iterera över det som kom, aldrig anta).
        const typer = new Set<string>();
        // Referenskategorier klassade på _lager (nyckelbiotop/lämning syns inte i _typ='okänt').
        const kategorier = new Set<TraktKategori>();
        for (const f of fc.features) {
          const t = f?.properties?._typ; if (t) typer.add(arOvrigYta(f?.properties) ? 'ovrigtyta' : t);   // Övrigt (TYP 71) är ingen hänsynsyta: knappen "Hänsynsytor" visas inte för den
          const { kategori } = klassaTraktFeature(f?.properties);
          if (kategori !== 'ignorera') kategorier.add(kategori);
        }
        setGeoTyper(typer);
        setGeoKategorier(kategorier);
        // Zooma till geometrins utsträckning (inte till pinen) — bbox över alla features.
        let minLng = Infinity, minLat = Infinity, maxLng = -Infinity, maxLat = -Infinity;
        const scan = (c: any): void => {
          if (typeof c[0] === 'number') {
            if (c[0] < minLng) minLng = c[0]; if (c[0] > maxLng) maxLng = c[0];
            if (c[1] < minLat) minLat = c[1]; if (c[1] > maxLat) maxLat = c[1];
          } else { for (const x of c) scan(x); }
        };
        for (const f of fc.features) if (f?.geometry?.coordinates) scan(f.geometry.coordinates);
        // Maskindatorns startsekvens äger kameran (svart → översikt över TRAKTGRÄNSEN → EN flyTo). Den här
        // fitBounds landar asynkront efter DB-svaret och zoomar dessutom över ALLA features (fastighet, bestånd);
        // den skulle avbryta flygningen → tyst medan sekvensen äger kameran. Vanliga appen: oförändrat.
        // Körvyn äger kameran (följer maskinen på körvyns zoom) → ingen zoom-ut över ALLA features (fastighet, bestånd):
        // med en stillastående position (testfliken) kommer ingen GPS-tick som rättar kameran efteråt.
        // Planeringsvyn (objektListaVal): kameran sveps av useObjektFlyg till TRAKTGRÄNSEN — inte över alla features (en stor fastighetsyta gav en regional fläck).
        // Finns Vidas traktgräns zoomar kartan till den, aldrig över alla features (Martin 2026-11-12, Lidhem i maskinläge:
        // fastighet och bestånd långt bort gav en karta över halva socknen).
        const granTrakt = traktGrans(fc);
        if (zooma && (granTrakt || Number.isFinite(minLng)) && !startKameraLasRef.current && !korvyOppenRef.current && !objektListaVal) {
          try { map.fitBounds(granTrakt ?? [[minLng, minLat], [maxLng, maxLat]], { padding: 60, duration: 600, maxZoom: 16 }); } catch {}
        }
      };
      // VISA DET SPARADE FÖRST (lib/geometriCache, Martin 2026-11-16): geometrin som ligger på enheten ritas direkt, utan nät. Servern får sedan säga om den gäller.
      const sparad = await lasSparadGeometri(geoObjektId);
      if (avbruten) return;
      // Ett nytt varv för SAMMA trakt (omfrågan, nytt försök): det som redan ligger ritat ritas inte om och kameran rörs inte.
      const ritad = geoRitadRef.current;
      let visadVersion: string | null = ritad && ritad.id === valtObjekt.id ? ritad.version : null;
      if (!visadVersion && sparad?.geometri && Array.isArray(sparad.geometri.features) && sparad.geometri.features.length > 0) {
        visa(sparad.geometri, true);
        visadVersion = sparad.version;
        geoRitadRef.current = { id: valtObjekt.id, version: sparad.version };
        vidaFel.rapportera('finns');
      }
      // Fråga igen senare när det sparade fick gälla utan att servern svarat (ingen täckning): när nätet kommer, annars om en minut.
      const fragaSenare = () => {
        const om = () => setGeoOmTick((n) => n + 1);
        const t = setTimeout(om, 60_000);
        window.addEventListener('online', om, { once: true });
        stada.push(() => { clearTimeout(t); window.removeEventListener('online', om); });
      };
      let gammal = false;
      let version: string | null = null;
      const svar = await lasVidaLager(
        async () => { const r: any = await (forladdad ?? lasGeometriMedCache(supabase, geoObjektId)); gammal = r?.gammal === true; version = r?.version ?? null; return r; },
        { forvantas: arVidaVo((valtObjekt as any).vo_nummer), forny: fornyaSessionVida },
      );
      if (avbruten) return;
      // Hämtningen föll men det sparade är redan ritat: det får ligga kvar (larmen fungerar), och vi frågar igen. Aldrig en tom karta för att nätet saknas.
      if (svar.status === 'fel' && visadVersion) { console.warn('[Vidas lager] servern svarade inte, det sparade gäller:', svar.orsak); fragaSenare(); return; }
      vidaFel.rapportera(svar.status);
      if (svar.status === 'fel') console.error('[Vidas lager] hämtning misslyckades:', svar.orsak);
      if (svar.status !== 'finns') {
        geoRitadRef.current = null;
        src.setData({ type: 'FeatureCollection', features: [] });
        setGeoTyper(new Set());
        setGeoKategorier(new Set());
        setTraktGeo(null);
        setTraktGeoHamtadFor(valtObjekt.id);   // svaret kom (eller hämtningen föll): startsekvensen väntar annars i onödan. Felet syns i vidaFel, inte här.
        return;
      }
      if (gammal) fragaSenare();
      // Samma version som redan ritats: ingenting att göra (ingen omritning, ingen ny zoom).
      if (visadVersion && version === visadVersion) return;
      visa(svar.fc, !visadVersion);
      geoRitadRef.current = { id: valtObjekt.id, version };
    })();
    return () => { avbruten = true; stada.forEach((f) => f()); };
  }, [valtObjekt?.id, (valtObjekt as any)?.hor_till_objekt_id, mapLibreReady, vidaFel.forsok, geoOmTick]); // eslint-disable-line react-hooks/exhaustive-deps

  // === Hänsynsytor: i KÖRVYN lätt fyllning (≤ 0,15) och kanten bär färgen; planeringsvyn oförändrad ===
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    try {
      if (map.getLayer('trakt-hansyn-fill')) map.setPaintProperty('trakt-hansyn-fill', 'fill-opacity', fokusOpacitet(korvyActive ? KORVY_HANSYN_FYLLNING : PLAN_HANSYN_FYLLNING) as any);
      if (map.getLayer('trakt-hansyn-line')) map.setPaintProperty('trakt-hansyn-line', 'line-width', korvyActive ? KORVY_HANSYN_KANT : PLAN_HANSYN_KANT);
      if (map.getLayer('trakt-hansyn-hatch')) map.setPaintProperty('trakt-hansyn-hatch', 'fill-opacity', (korvyActive ? ['*', KORVY_HANSYN_STRECK, FOKUS_HATCH_OPACITET] : FOKUS_HATCH_OPACITET) as any);
    } catch { /* */ }
  }, [korvyActive, mapLibreReady, korvyBasKarta]);

  // === Fastighetsgräns (rågång): pumpa modellen till de tre källorna (lib/fastighetsgrans → lib/fastighetsgransKarta) ===
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    const tom = { type: 'FeatureCollection', features: [] };
    const put = (id: string, d: any) => { try { (map.getSource(id) as any)?.setData(d ?? tom); } catch { /* källan inte klar */ } };
    put(RAGANG_KALLOR.yta, ragang?.ytor);
    put(RAGANG_KALLOR.linje, ragang?.linjer);
    put(RAGANG_KALLOR.etikett, ragang?.etiketter);
  }, [ragang, mapLibreReady]);
  // En etikettpunkt per Vida-yta (hänsyn, nyckelbiotop, fornlämning): aldrig dubbel eller avklippt (lib/ytaEtikett).
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    try { (map.getSource('trakt-etikett-source') as any)?.setData(vidaEtiketter); } catch { /* källan inte klar */ }
  }, [vidaEtiketter, mapLibreReady]);
  // Synlighet: ALLT hör till lagret "Fastighetsgränser" och avgörs av EN ren funktion (lib/fastighetsgransKarta fastighetsSynlighet): tänt + Vida har levererat fastighetsytor → Vidas rågång
  // (vektor); tänt utan Vidas fastighetsdata → Lantmäteriets gräns i samma stil; släckt → ingenting (vanlig karta). Fällningsvarningen i skördaren gäller alltid (fgFall, ingen koppling hit).
  // Medan objektets geometri ännu läses visas inte Lantmäteri-gränsen (annars blinkar den till innan Vidas data kommer). overlays.fastighetsgranser = briefingens egen tändning, oförändrad.
  const fastighetsSyn = fastighetsSynlighet({ lagerPa: !!overlays.fastighetsgrans, harVidaData: !!ragang, geometriLast: !valtObjekt?.id || traktGeoHamtadFor === valtObjekt.id, briefingLM: !!overlays.fastighetsgranser });
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    tillampaFastighetsSynlighet(map as any, { vida: fastighetsSyn.vida, lm: fastighetsSyn.lm });
  }, [fastighetsSyn.vida, fastighetsSyn.lm, mapLibreReady]);

  // === Trakt-geometri: toggle synlighet per lagerknapp ===
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    const set = (id: string, on: boolean) => { if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none'); };
    // Traktdelar ALLTID tända (Martin) — ingen toggle. Ritas som traktgräns-snitsel (casing+bas+streck).
    set('trakt-gr-fill', true);
    set('trakt-gr-casing', true);
    set('trakt-gr-line', true);
    set('trakt-gr-stripe', true);
    set('trakt-hansyn-fill', !!overlays.hansyn);
    set('trakt-hansyn-line', !!overlays.hansyn);
    set('trakt-hansyn-hatch', !!overlays.hansyn);
    set('trakt-hansyn-label', !!overlays.hansyn);
    // Övrigt (TYP 71) följer samma knapp (Vidas tilläggsytor) men är ingen hänsyn: egna lager, neutral kant.
    set('trakt-ovrigt-fill', !!overlays.hansyn);
    set('trakt-ovrigt-line', !!overlays.hansyn);
    set('trakt-ovrigt-label', !!overlays.hansyn);
    // Nyckelbiotoper (Skogsstyrelsen) + RAÄ-lämningar — egna toggles, default PÅ.
    set('trakt-nb-fill', !!overlays.traktNyckelbiotop);
    set('trakt-nb-line', !!overlays.traktNyckelbiotop);
    set('trakt-nb-hatch', !!overlays.traktNyckelbiotop);
    set('trakt-nb-label', !!overlays.traktNyckelbiotop);
    // RAÄ-lämningar är lagskyddade: ALLTID tända (lib/raaStil RAA_LAGER_ALLTID) — ingen lagerknapp, inget reglage, inget skyddslager-av.
    for (const id of RAA_LAGER_ALLTID) set(id, true);
    // Kör & fara: basväg + kraftledning + punkter (avlägg/larm) i samma lager.
    set('trakt-basvag-line', !!overlays.korFara);
    for (const l of ['casing', 'line', 'stolpar', 'symbol']) set(`trakt-kraftledning-${l}`, !!overlays.korFara);
    set('trakt-linje-hit', !!overlays.korFara);
    set('trakt-punkt-circle', !!overlays.korFara);
    set('trakt-punkt-label', !!overlays.korFara);
  }, [overlays.hansyn, overlays.korFara, overlays.traktNyckelbiotop, mapLibreReady, geoTyper]);

  // === Reglagen: bakgrundens styrka och överläggens opacitet (Kartan tydligare) ===
  // Bakgrunden: styrkan ger paint ur lib/kartBas (EN källa). Alla fyra baslager får sitt värde så ett byte av bakgrund visar rätt direkt.
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    for (const l of ['satellite', 'lantmateriet', 'terrain', 'osm'] as const) {
      const id = KARTLAGER_LAGER_ID[l];
      if (!map.getLayer(id)) continue;
      const paint = kartBasPaint(l, styrkaFor(kartReglage.styrkor, l));
      for (const [k, v] of Object.entries(paint)) { try { map.setPaintProperty(id, k, v); } catch { /* lagret inte klart */ } }
    }
  }, [kartReglage.styrkor, mapLibreReady]);
  // Överläggen: bara de som fått ett eget värde rörs (utan val gäller lagrets eget). Gäller också när lagret är släckt — värdet följer lagret, inte om det är på.
  // Efter trakt-effekten ovan så att ett ritat lager (hänsyn, rågång) har sitt egna värde innan faktorn läggs på.
  const skalaMinneRef = useRef(nyttSkalaMinne());
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    tillampaLagerOpacitet(map, kartReglage.lagerOp, skalaMinneRef.current);
  }, [kartReglage.lagerOp, overlays, mapLibreReady, valtObjekt?.id, korvyActive, traktGeoHamtadFor]);

  // === Traktdelarnas ENSKILDA delytor (per MultiPolygon-del) ===
  // Varje del = { partKey '<TRDEL_ID>:<idx>', tdKey, props, ring }. ALLA delar med ≥3 hörn tas med (Martin:
  // analysera alla bitar, ingen area-tröskel). Enda källan för rendering, analys, kort och Justera gräns.
  const traktdelDelar = useMemo(
    () => traktdelDelytor(traktGeo?.features || []).map(d => ({
      ...d,
      ringLatLon: d.ringLngLat.map(([lng, lat]) => ({ lat, lon: lng })),
    })),
    [traktGeo],
  );
  const traktdelDelarRef = useRef(traktdelDelar);
  useEffect(() => { traktdelDelarRef.current = traktdelDelar; }, [traktdelDelar]);

  // EN nummerserie per objekt: Vidas hänsyn-LOPNR = facit; traktdel-delar numreras efter dem (centroid
  // N→S, V→Ö); egna områden fortsätter efter delarna. numreringRef → stale-fri läsning i klick/rit-handlers.
  const objektNumrering = useMemo(() => {
    const hansynLopnr = (traktGeo?.features || [])
      .filter((f: any) => { const k = klassaTraktFeature(f?.properties).kategori; return k === 'hansyn' || k === 'ovrigt'; })   // Vidas löpnummer är facit även för Övrigt (TYP 71): numren flyttar inte
      .map((f: any) => f?.properties?.LOPNR);
    const bitar = traktdelDelar.map(d => ({ partKey: d.partKey, centroid: ringCentroid(d.ringLngLat) }));
    // Egna områden + egenritade traktgränser = boundary-markörer. fromVidaTd-kopior ärver bitens nummer.
    const granser = markers.filter((m: any) => m.isLine && m.lineType === 'boundary').map((m: any) => ({ id: m.id, nummer: m.nummer, fromVidaTd: m.fromVidaTd }));
    // Egna ritade ytor med etikett (gallringszonen har ingen) fortsätter serien: "HÄNSYN 9", aldrig ett namn utan nummer bredvid Vidas.
    const zoner = markers.filter((m: any) => m.isZone && m.zoneType && m.zoneType !== 'gallring').map((m: any) => ({ id: m.id }));
    return numreraObjekt({ hansynLopnr, bitar, granser, zoner });
  }, [traktGeo, traktdelDelar, markers]);
  const numreringRef = useRef(objektNumrering);
  useEffect(() => { numreringRef.current = objektNumrering; }, [objektNumrering]);

  // Pumpa delytorna till traktdel-parts-source (varje del = egen Polygon-feature med _partKey).
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    const src = map.getSource('traktdel-parts-source') as any;
    if (!src || !src.setData) return;
    src.setData({
      type: 'FeatureCollection',
      features: traktdelDelar.map(d => ({
        type: 'Feature',
        properties: { ...d.props, _lager: 'L_TRAKTDEL', _partKey: d.partKey },
        geometry: { type: 'Polygon', coordinates: [d.ringLngLat] },
      })),
    });
    // Maskinläge: objektets lager laddas efter att kartan redan syns → de TONAR IN i stället för att poppa upp. En gång per objekt.
    const oid = valtObjekt?.id ? String(valtObjekt.id) : null;
    if (maskinlage && oid && traktdelDelar.length > 0 && traktTonatForRef.current !== oid) {
      traktTonatForRef.current = oid;
      tonaInLager(map, TRAKTGRANS_LAGER);
    }
  }, [traktdelDelar, objektNumrering, mapLibreReady]); // eslint-disable-line react-hooks/exhaustive-deps

  // NEDTONING UTANFÖR TRAKTEN: ytan räknas ur Vidas traktgräns (samma L_TRAKTDEL som Fokus på trakten) när objektets geometri är läst. Saknas gräns göms lagret. När Vidas egen
  // fastighetsnedtoning är påslagen (lagret Fastighetsgränser + Vida-data) tonar den redan ned det som ligger utanför, och de två läggs inte ovanpå varandra.
  // Saknar objektet Vidas gräns används planerarens egna traktgränser (samma omräkning som svgToLatLon, som deklareras längre ned).
  const tonYta = useMemo(() => {
    if (!UTANFOR_TON_PA) return INGEN_TON;
    if (!(traktGeoHamtadFor && valtObjekt?.id && traktGeoHamtadFor === valtObjekt.id)) return INGEN_TON;
    const mLon = 111320 * Math.cos(mapCenter.lat * Math.PI / 180);
    const egna = markers.filter((m: any) => m.isLine && m.lineType === 'boundary' && Array.isArray(m.path) && m.path.length > 2)
      .map((m: any) => m.path.map((p: any) => [mapCenter.lng + (p.x * scale) / mLon, mapCenter.lat + (-p.y * scale) / 111320]));
    return byggTonYta(tonPolygonerMedEgna(traktPolygoner(traktGeo), egna));
  }, [traktGeo, traktGeoHamtadFor, valtObjekt?.id, markers, mapCenter, scale]);
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    const src = map.getSource(UTANFOR_TON_KALLA) as any;
    if (!src?.setData || !map.getLayer(UTANFOR_TON_LAGER)) return;
    try { src.setData(tonYta as any); } catch { /* */ }
    try { map.setLayoutProperty(UTANFOR_TON_LAGER, 'visibility', UTANFOR_TON_PA && tonYta.features.length > 0 && !fastighetsSyn.vida ? 'visible' : 'none'); } catch { /* */ }
    try { for (const [k, v] of Object.entries(tonPaint(mapType))) map.setPaintProperty(UTANFOR_TON_LAGER, k, v); } catch { /* */ }
  }, [tonYta, fastighetsSyn.vida, mapLibreReady, mapType]);

  // Justerade delar (en boundary-markör med fromVidaTd=<partKey> finns) döljs PER del.
  const justeradeTraktdelar = useMemo(
    () => new Set(markers.filter((m: any) => m.fromVidaTd).map((m: any) => String(m.fromVidaTd))),
    [markers],
  );
  // Dölj de delytor som justerats (per _partKey) — annars dubbel snitsel mot den nya markören.
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    const hidden = Array.from(justeradeTraktdelar);
    const filter = ['!', ['in', ['get', '_partKey'], ['literal', hidden]]] as any;
    for (const id of ['trakt-gr-fill', 'trakt-gr-casing', 'trakt-gr-line', 'trakt-gr-stripe']) {
      if (map.getLayer(id)) { try { map.setFilter(id, filter); } catch { /* */ } }
    }
  }, [justeradeTraktdelar, mapLibreReady]);

  // === Kör & fara får aldrig vara sparad släckt ===
  // Lagret bär kraftledningen (fara, inte hänsyn — släcker man Hänsyn ska den inte försvinna).
  // Den kan släckas i stunden men forcas PÅ när ett objekt öppnas, så den överlever aldrig
  // släckt mellan objekt/sessioner via localStorage.
  useEffect(() => {
    if (!valtObjekt?.id) return;
    setOverlays(prev => prev.korFara ? prev : ({ ...prev, korFara: true }));
  }, [valtObjekt?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  return { traktdelDelar, traktdelDelarRef, objektNumrering, numreringRef, justeradeTraktdelar };
}
