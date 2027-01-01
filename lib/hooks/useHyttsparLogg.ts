// HYTTSPÅRETS LOGGNING (steg 3E-4, ur components/planering/PlannerKarna.tsx — bara flytt, ingen beteendeändring).
// Två hooks som anropas där blocken stod i sidan (effektordningen är oförändrad):
//  • useHyttsparLogg      — sparning (hyttspar_append), dagsbyte, första punkten och livscykeln (resume, 20 s-intervall, pagehide).
//  • useHyttsparAckumulering — varje GPS-fix körs genom GPS-vakten och läggs till i spåret.
// Refarna ägs av sidan (de delas med auto-uppdateringen, ritningen och arealen) och skickas in; inuti hookarna har de samma namn som förut.
import { useCallback, useEffect, useRef } from 'react'
import { supabase } from '@/lib/supabase'
import { gpsGuardAccepts, haversineMeters } from '@/lib/gps-guard'
import { sparaHyttsparSession, type HyttsparRefs } from '@/lib/hyttsparSpara'
import { lokaltDatumStockholm } from '@/lib/hyttspar'
import { serverNu } from '@/lib/serverKlocka'
import { hamtaEnhetMaskin, hyttsparMaskinId } from '@/lib/enhetMaskin'
import { filtreraHyttsparRad, hyttsparInsertRad, kanLoggaHyttspar, type HyttsparCtx } from '@/lib/hyttsparNyckel'
import { HYTTSPAR_MAX_GAP_MS, HYTTSPAR_MAX_RESUME_M, rdpThin } from '@/lib/karta/hyttsparGallring'
import { mt } from '@/lib/fart/matt'
import type { GpsLive } from '@/lib/gpsLive'
import { useGpsEffekt } from '@/lib/hooks/useGpsLive'
import type { MutableRefObject } from 'react'

export interface HyttsparLoggRefs {
  /** De åtta refarna som lib/hyttsparSpara läser (sidans `hyttsparRefs`). */
  refs: HyttsparRefs
  saveTimer: MutableRefObject<ReturnType<typeof setInterval> | null>
  sealing: MutableRefObject<boolean>
  skapar: MutableRefObject<boolean>
}

export interface UseHyttsparLoggIn extends HyttsparLoggRefs {
  korvyActive: boolean
  valtObjekt: any
  hyttRoll: 'skordare' | 'skotare' | null | undefined
  utanObjektLogg: { roll: 'skordare' | 'skotare' } | null
  testlageAktivRef: MutableRefObject<boolean>
  uppdateraHyttsparLager: () => void
  setHyttsparBasVersion: (f: (v: number) => number) => void
}

export function useHyttsparLogg(inp: UseHyttsparLoggIn) {
  const { refs: hyttsparRefs, saveTimer: hyttsparSaveTimerRef, sealing: hyttsparSealingRef, skapar: hyttsparSkaparRef, korvyActive, valtObjekt, hyttRoll, utanObjektLogg, testlageAktivRef, uppdateraHyttsparLager, setHyttsparBasVersion } = inp
  void hyttsparSealingRef; void hyttsparSkaparRef
  const hyttsparRowIdRef = hyttsparRefs.rowId, hyttsparPointsRef = hyttsparRefs.points, hyttsparLastFixRef = hyttsparRefs.lastFix, hyttsparDatumRef = hyttsparRefs.datum
  const hyttsparCtxRef = hyttsparRefs.ctx, hyttsparInitKlarRef = hyttsparRefs.initKlar, hyttsparSyncedRef = hyttsparRefs.synced, hyttsparDirtyRef = hyttsparRefs.dirty
  void hyttsparDirtyRef

  // Sparar hyttspår som APPEND: bara punkter sedan senaste LYCKADE skrivning skickas till RPC:n
  // hyttspar_append (server-side `points || nya` → ingen full omskrivning, O(N) i st.f. O(N²)). En
  // misslyckad batch avancerar INTE synced → punkterna ligger kvar i minnet och skickas igen nästa tick
  // (implicit kö). Två klienter som skriver till samma rad appendar var för sig → inga punkter skrivs över.
  // final=true → status completed (rör INTE points → ingen tung skrivning). Läser bara refs (stabil).
  const sparaHyttspar = useCallback(async (final: boolean) => {
    if (testlageAktivRef.current) return;   // TESTLÄGE: logga aldrig hyttspår
    // lib/hyttsparSpara: ett avslut nollställer SYNKRONT, före anropen mot servern — annars nollställde avslutet av det gamla spåret det nya (objektbyte).
    await sparaHyttsparSession(hyttsparRefs, supabase as any, final, rdpThin);
  }, []);

  // DAGSBYTE: en punkt hamnar på ett NYTT lokalt datum (Europe/Stockholm) → försegla gamla raden
  // (completed, avslutad_at = SISTA giltiga punktens tid, ej now()) och öppna en ny rad för det nya
  // datumet, som börjar med punkten. Körs ur ackumuleringen; hyttsparSealingRef gejtar async-fönstret.
  // Utan detta appendar en iPad som står på över natten i DAGAR till samma rad (fältfynd: 310 pkt/4 dygn).
  const rullaTillNyDag = useCallback(async (nyttDatum: string, avslutadAt: string, forstaPunkt: { lat: number; lng: number; tid: string }) => {
    const ctx = hyttsparCtxRef.current;
    const gamlaId = hyttsparRowIdRef.current;
    if (gamlaId) {
      // Försegla gamla raden: append ev. osynkade punkter (rör inte hela points) + sätt completed.
      const raw = hyttsparPointsRef.current;
      if (raw.length - hyttsparSyncedRef.current > 0) {
        const osynkade = raw.slice(hyttsparSyncedRef.current);
        const ankar = hyttsparSyncedRef.current > 0 ? raw[hyttsparSyncedRef.current - 1] : null;
        const tunnad = ankar ? rdpThin([ankar, ...osynkade], 3).slice(1) : rdpThin(osynkade, 3);
        if (tunnad.length > 0) { try { await supabase.rpc('hyttspar_append', { p_id: gamlaId, p_punkter: tunnad }); } catch (e) { console.error('[Hyttspår] dagsbyte-append:', e); } }
      }
      try { await supabase.from('hyttspar').update({ status: 'completed', avslutad_at: avslutadAt, uppdaterad_at: new Date().toISOString() }).eq('id', gamlaId); }
      catch (e) { console.error('[Hyttspår] dagsbyte-försegling:', e); }
    }
    if (hyttsparCtxRef.current !== ctx) return;   // loggningen byttes medan gamla dagen förseglades
    if (!ctx) { hyttsparRowIdRef.current = null; hyttsparSyncedRef.current = 0; return; }
    hyttsparDatumRef.current = nyttDatum;
    try {
      const { data: befintlig } = await filtreraHyttsparRad(supabase.from('hyttspar').select('id, points') as any, ctx, nyttDatum).maybeSingle();
      if (hyttsparCtxRef.current !== ctx) return;
      if (befintlig) {
        const bas = Array.isArray(befintlig.points) ? befintlig.points : [];
        hyttsparRowIdRef.current = befintlig.id;
        hyttsparPointsRef.current = [...bas, forstaPunkt];
        hyttsparSyncedRef.current = bas.length;   // basen redan lagrad; forstaPunkt appendas
        try { await supabase.rpc('hyttspar_append', { p_id: befintlig.id, p_punkter: [forstaPunkt] }); hyttsparSyncedRef.current = hyttsparPointsRef.current.length; } catch (e) { console.error('[Hyttspår] dagsbyte-resume-append:', e); }
        await supabase.from('hyttspar').update({ status: 'recording', uppdaterad_at: new Date().toISOString() }).eq('id', befintlig.id);
      } else {
        hyttsparPointsRef.current = [forstaPunkt];
        const { data: ny, error } = await supabase.from('hyttspar')
          .insert(hyttsparInsertRad(ctx, nyttDatum, hyttsparPointsRef.current))
          .select('id').single();
        if (hyttsparCtxRef.current !== ctx) return;
        if (error || !ny) { console.error('[Hyttspår] dagsbyte-insert:', error?.message); hyttsparRowIdRef.current = null; hyttsparSyncedRef.current = 0; return; }
        hyttsparRowIdRef.current = ny.id;
        hyttsparSyncedRef.current = 1;   // forstaPunkt lagrad via insert
      }
      hyttsparDirtyRef.current = true;
      uppdateraHyttsparLager();
    } catch (e) { console.error('[Hyttspår] dagsbyte-undantag:', e); }
  }, [uppdateraHyttsparLager]);

  // FÖRSTA GPS-punkten: dagens rad saknades vid körvy-öppning → skapa den NU med punkten som första
  // koordinat (resume om den ändå råkar finnas, annars insert). Så lämnar öppna-och-stäng utan punkter
  // ingen tom rad. Körs ur ackumuleringen; hyttsparSkaparRef gejtar async-fönstret mot dubbel-insert.
  const skapaHyttsparRadVidForstaPunkt = useCallback(async (cand: { lat: number; lon: number; ts: number }) => {
    const ctx = hyttsparCtxRef.current;
    if (!ctx) return;
    const datum = lokaltDatumStockholm(cand.ts);
    const forstaPunkt = { lat: cand.lat, lng: cand.lon, tid: new Date(cand.ts).toISOString() };
    try {
      const { data: befintlig } = await filtreraHyttsparRad(supabase.from('hyttspar').select('id, points') as any, ctx, datum).maybeSingle();
      if (hyttsparCtxRef.current !== ctx) return;   // loggningen byttes medan vi frågade (objektbyte): den här punkten hör till det gamla spåret
      if (befintlig) {
        const bas = Array.isArray(befintlig.points) ? befintlig.points : [];
        hyttsparPointsRef.current = [...bas, forstaPunkt];
        hyttsparRowIdRef.current = befintlig.id;
        hyttsparSyncedRef.current = bas.length;   // basen redan lagrad; forstaPunkt appendas
        try { await supabase.rpc('hyttspar_append', { p_id: befintlig.id, p_punkter: [forstaPunkt] }); hyttsparSyncedRef.current = hyttsparPointsRef.current.length; } catch (e) { console.error('[Hyttspår] första-punkt-resume-append:', e); }
        await supabase.from('hyttspar').update({ status: 'recording', uppdaterad_at: new Date().toISOString() }).eq('id', befintlig.id);
      } else {
        hyttsparPointsRef.current = [forstaPunkt];
        const { data: ny, error } = await supabase.from('hyttspar')
          .insert(hyttsparInsertRad(ctx, datum, hyttsparPointsRef.current))
          .select('id').single();
        if (error || !ny) { console.error('[Hyttspår] första-punkt-insert:', error?.message); return; }
        if (hyttsparCtxRef.current !== ctx) return;   // bytt under tiden: raden finns på servern, men den nya loggningen får inte peka på den
        hyttsparRowIdRef.current = ny.id;
        hyttsparSyncedRef.current = 1;   // forstaPunkt lagrad via insert
      }
      hyttsparDatumRef.current = datum;
      hyttsparLastFixRef.current = { lat: cand.lat, lon: cand.lon, ts: cand.ts };
      hyttsparDirtyRef.current = true;
      uppdateraHyttsparLager();
    } catch (e) { console.error('[Hyttspår] första-punkt-undantag:', e); }
  }, [uppdateraHyttsparLager]);

  // Livscykel: starta loggning när körvyn är öppen på ett objekt med känd roll; stoppa på ALLA utvägar
  // (körvy stängs / objekt byts / unmount = cleanup → completed; telefon låses = pagehide/visibility → spar).
  // SKYDDSNÄTET: finns inget objekt (maskindatorn står där inget objekt finns och ingen har svarat på "Inget objekt här — Starta jobb?") loggas spåret
  // ÄNDÅ, med objekt_id = NULL på maskinen (lib/hyttsparNyckel). Det kopplas till ett objekt automatiskt när ett objekts traktgräns täcker det.
  useEffect(() => {
    const medObjekt = !!(korvyActive && valtObjekt?.id && hyttRoll);
    const utanObjekt = !medObjekt && !!utanObjektLogg;
    if (!medObjekt && !utanObjekt) return;
    if (testlageAktivRef.current) return;   // TESTLÄGE: ingen hyttspår-rad skapas/återupptas/skrivs
    let avbruten = false;
    const objektId: string | null = medObjekt ? (valtObjekt?.id as string) : null;
    const roll = (medObjekt ? hyttRoll : utanObjektLogg!.roll) as 'skordare' | 'skotare';
    const datum = lokaltDatumStockholm(serverNu());   // LOKALT datum (Europe/Stockholm), inte UTC-datum — på VERKLIG tid (datorns klocka kan gå fel)
    // Spåret märks med ENHETENS maskin (maskindatorns val) — auktoritativt. Fallback utan enhetsval
    // = gamla beteendet (skördarens objekt-maskin, skotare null). Läses direkt ur localStorage så
    // senaste valet gäller utan att väcka om loggnings-effekten. Tidigare: skotare skrevs alltid null.
    const maskinId = hyttsparMaskinId(hamtaEnhetMaskin(), roll, (valtObjekt as any)?.maskin_id ?? null);
    const ctx: HyttsparCtx = { objektId, roll, maskinId };
    if (!kanLoggaHyttspar(ctx)) return;   // utan objekt är maskinen nyckeln — okänd maskin → inget att logga mot
    hyttsparDatumRef.current = datum;
    hyttsparCtxRef.current = ctx;
    hyttsparInitKlarRef.current = false;   // resume-kollen inte klar än → ackumuleringen väntar med att skapa raden
    hyttsparSyncedRef.current = 0;          // ren start; sätts till basens längd vid resume
    (async () => {
      try {
        const { data: befintlig } = await filtreraHyttsparRad(supabase.from('hyttspar').select('id, points') as any, ctx, datum).maybeSingle();
        if (avbruten) return;
        if (befintlig) {
          // RESUME: dagens rad finns → återuppta den + ladda dess punkter som bas (annars ritades
          // eget-spåret bara live från noll). En ny, TOM rad skapas INTE här.
          hyttsparRowIdRef.current = befintlig.id;
          hyttsparPointsRef.current = Array.isArray(befintlig.points) ? befintlig.points : [];
          hyttsparSyncedRef.current = hyttsparPointsRef.current.length;   // hela basen redan lagrad server-side
          setHyttsparBasVersion(v => v + 1);   // → rit-effekten nedan ritar basen så fort kartlagret är redo
          await supabase.from('hyttspar').update({ status: 'recording', uppdaterad_at: new Date().toISOString() }).eq('id', befintlig.id);
        }
        // Saknas dagens rad skapas INGEN rad vid öppning — den skapas vid FÖRSTA GPS-punkten
        // (ackumuleringen nedan). Öppna-och-stäng utan punkter lämnar då ingen tom rad.
        // Stängd/bytt medan raden återupptogs: städningen har redan avslutat spåret. Ett avslut till här kunde nollställa NÄSTA spår (objektbyte).
        // Radens status sätts tillbaka om vår 'recording' hann skrivas efter städningens 'completed' — och bara om ingen ny loggning tagit över raden.
        if (avbruten) {
          if (befintlig && hyttsparRowIdRef.current !== befintlig.id) { try { await supabase.from('hyttspar').update({ status: 'completed', uppdaterad_at: new Date().toISOString() }).eq('id', befintlig.id); } catch { /* */ } }
          return;
        }
        hyttsparLastFixRef.current = null;
        hyttsparInitKlarRef.current = true;   // resume-kollen klar → ackumuleringen får skapa raden vid första punkten
        uppdateraHyttsparLager();
        hyttsparSaveTimerRef.current = setInterval(() => { sparaHyttspar(false); }, 20000);
      } catch (e) { console.error('[Hyttspår] start-undantag:', e); }
    })();
    const onHide = () => { if (document.visibilityState === 'hidden') sparaHyttspar(false); };
    const onPageHide = () => sparaHyttspar(false);
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      avbruten = true;
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onPageHide);
      if (hyttsparSaveTimerRef.current) { clearInterval(hyttsparSaveTimerRef.current); hyttsparSaveTimerRef.current = null; }
      sparaHyttspar(true);   // körvy stängd / objekt bytt → avsluta dagens spår (resume-bart samma dag)
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [korvyActive, valtObjekt?.id, hyttRoll, utanObjektLogg?.roll]);
  return { sparaHyttspar, rullaTillNyDag, skapaHyttsparRadVidForstaPunkt }
}

export interface UseHyttsparAckumuleringIn extends HyttsparLoggRefs {
  gps: GpsLive
  sparaHyttspar: (final: boolean) => Promise<void>
  rullaTillNyDag: (nyttDatum: string, avslutadAt: string, forstaPunkt: { lat: number; lng: number; tid: string }) => Promise<void>
  skapaHyttsparRadVidForstaPunkt: (cand: { lat: number; lon: number; ts: number }) => Promise<void>
  uppdateraHyttsparLager: () => void
}

export function useHyttsparAckumulering(inp: UseHyttsparAckumuleringIn) {
  const { refs: hyttsparRefs, sealing: hyttsparSealingRef, skapar: hyttsparSkaparRef, gps, sparaHyttspar, rullaTillNyDag, skapaHyttsparRadVidForstaPunkt, uppdateraHyttsparLager } = inp
  const hyttsparRowIdRef = hyttsparRefs.rowId, hyttsparPointsRef = hyttsparRefs.points, hyttsparLastFixRef = hyttsparRefs.lastFix, hyttsparDatumRef = hyttsparRefs.datum
  const hyttsparCtxRef = hyttsparRefs.ctx, hyttsparInitKlarRef = hyttsparRefs.initKlar, hyttsparDirtyRef = hyttsparRefs.dirty
  const hyttsparSistPosRef = useRef<{ lat: number; lon: number } | null>(null);
  // Ackumulering: varje GPS-fix (gps.pos()) körs genom vakten (#398) → accepterade punkter läggs
  // till + spåret ritas om. Gejtad på aktiv loggning (rowId satt) → no-op utanför körvy.
  useGpsEffekt(gps, mt('hyttspar', () => {
    // Gejt på LOGGNINGSKONTEXT (inte rowId) → första punkten får skapa raden. init-flaggan säkrar att
    // livscykelns resume-koll är klar först (ingen race mot dess ev. resume). skapar/sealing = async-lås.
    if (!hyttsparCtxRef.current || !hyttsparInitKlarRef.current || hyttsparSealingRef.current || hyttsparSkaparRef.current) return;
    const pos = gps.pos() as any;
    if (!pos || pos.lat == null || pos.lon == null) return;
    if (pos === hyttsparSistPosRef.current) return;   // samma fix igen (bara noggrannheten/kursen ändrades): ingen dubbelpunkt
    hyttsparSistPosRef.current = pos;
    // ts = VERKLIG tid (datorns klocka + uppmätt avvikelse mot servern, lib/serverKlocka): maskindatorns klocka kan gå fel (Giant 2026-10-08, ca 4 min före)
    // och punktens tid avgör vilken dag/timme spåret hör till. Allt nedströms (glappvakt, dagsbyte, punktens tid-sträng) går via cand.ts.
    const cand = { lat: pos.lat, lon: pos.lon, ts: serverNu(), accuracy: gps.noggrannhet() ?? 999 };
    if (!gpsGuardAccepts(cand, hyttsparLastFixRef.current)) return;
    // AVSLUTS-SKYDD: GPS-vakten släpper in en punkt efter ett långt glapp (stor Δt → låg hastighet,
    // gps-guard rad 48-49). Men glapp = loggningen tystnade (skärmlås/bakgrund). En punkt som dyker upp
    // LÅNGT bort efter ett sådant glapp (hemresan) får aldrig ritas in som kontinuerligt arbete →
    // försegla spåret vid sista giltiga punkten (= arbetsslutet) och kasta hopp-punkten.
    const last = hyttsparLastFixRef.current;
    if (last && (cand.ts - last.ts) > HYTTSPAR_MAX_GAP_MS
             && haversineMeters(last.lat, last.lon, cand.lat, cand.lon) > HYTTSPAR_MAX_RESUME_M) {
      console.warn('[Hyttspår] långt glapp + hopp → förseglar vid sista giltiga punkten, kastar sen punkt',
        { gapMin: Math.round((cand.ts - last.ts) / 60000), hoppKm: +(haversineMeters(last.lat, last.lon, cand.lat, cand.lon) / 1000).toFixed(1) });
      hyttsparSealingRef.current = true;
      hyttsparLastFixRef.current = null;
      sparaHyttspar(true).finally(() => { hyttsparSealingRef.current = false; });
      return;
    }
    // DAGSBYTE: punktens LOKALA datum (Europe/Stockholm) skiljer sig från radens → försegla gamla raden
    // vid sista giltiga punkten och öppna en ny rad för det nya datumet (denna punkt blir dess första).
    if (hyttsparDatumRef.current && lokaltDatumStockholm(cand.ts) !== hyttsparDatumRef.current) {
      hyttsparSealingRef.current = true;
      const avslutadAt = last ? new Date(last.ts).toISOString() : new Date(cand.ts).toISOString();
      hyttsparLastFixRef.current = { lat: cand.lat, lon: cand.lon, ts: cand.ts };
      rullaTillNyDag(lokaltDatumStockholm(cand.ts), avslutadAt, { lat: cand.lat, lng: cand.lon, tid: new Date(cand.ts).toISOString() })
        .finally(() => { hyttsparSealingRef.current = false; });
      return;
    }
    // FÖRSTA GPS-punkten: dagens rad saknades vid öppning → skapa den nu (med punkten), inte vid öppning.
    if (!hyttsparRowIdRef.current) {
      hyttsparSkaparRef.current = true;
      skapaHyttsparRadVidForstaPunkt(cand).finally(() => { hyttsparSkaparRef.current = false; });
      return;
    }
    hyttsparLastFixRef.current = { lat: cand.lat, lon: cand.lon, ts: cand.ts };
    hyttsparPointsRef.current = [...hyttsparPointsRef.current, { lat: cand.lat, lng: cand.lon, tid: new Date(cand.ts).toISOString() }];
    hyttsparDirtyRef.current = true;
    uppdateraHyttsparLager();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), []);
}
