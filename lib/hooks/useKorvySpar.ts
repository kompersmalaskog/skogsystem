'use client';
// KÖRSPÅRENS RITNING (steg 4D, flyttat ordagrant ur components/planering/PlannerKarna.tsx — bara flytt, ingen beteendeändring).
// Tre hooks som anropas där blocken stod i sidan (effektordningen är oförändrad):
//  • useKorvySparRitning — ritaKorvySpar (körvyns tre källor: egen, historik, andras, ritas av EN funktion) + uppdateraHyttsparLager (högst var 3:e s).
//  • useKorvySparBas     — redo-effekten (rita när kartan är redo / dagens inladdade punkter kom) och laddningen av tidigare dagars eget spår.
//  • useAndrasSpar       — den andra maskinens spår (laddas när körvyn öppnas, "Uppdatera"-raden i Lager) + töm/nollställ när körvyn stängs.
// Refarna ägs av sidan (de läses av hyttspårets loggning, minikartans mätning, skotarlägets lass-logik och Lager-menyn) och skickas in; de tre tidsrefarna
// (senaste ritning, historikens delning, väntande timer) hör bara till ritningen och bor i useKorvySparRitning.
// Rådata (hyttsparPointsRef) är det som sparas och räknas på — här ritas bara (lib/korspar, lib/korsparKlart).
import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { delaKlart, delaUtanfor } from '../korsparKlart';
import { korsparLinjer, cachadeKorspar } from '../korspar';
import { lokaltDatumStockholm } from '../hyttspar';
import { serverNu } from '../serverKlocka';
import { rakna, tid, tidKlar } from '../fart/matt';

type Ref<T = any> = { current: T };

export interface KorvySparRitningIn {
  mapInstanceRef: Ref;
  hyttsparPointsRef: Ref<{ lat: number; lng: number; tid: string }[]>;
  egetHistLinjerRef: Ref<[number, number][][]>;
  andrasLinjerRef: Ref<[number, number][][]>;
  hyttRollRef: Ref<'skordare' | 'skotare' | null>;
}

export function useKorvySparRitning(p: KorvySparRitningIn): { ritaKorvySpar: () => void; uppdateraHyttsparLager: () => void } {
  const { mapInstanceRef, hyttsparPointsRef, egetHistLinjerRef, andrasLinjerRef, hyttRollRef } = p;
  const korvySparSenastRef = useRef(0);
  const korvyHistKlartRef = useRef<{ a: unknown; b: unknown; ut: any[] } | null>(null);
  const korvySparTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const ritaKorvySpar = useCallback(() => {
    korvySparSenastRef.current = Date.now();
    const map = mapInstanceRef.current; if (!map) return;
    const mattT0 = performance.now();   // H8-mätningen: hela ritningen + bara spårkedjan, och hur många punkter den fick (växer det över dagen växer kostnaden)
    rakna('sparRitn');
    try {
      // KÖRSPÅREN (lib/korspar, Martin 2026-11-21): varje dags punkter rensas (GPS-hopp bort), delas BARA vid steg > 200 m och jämnas lätt — hela vägen, ändarna kvar.
      // hyttsparPointsRef är RÅDATA och det som sparas/räknas på. Tre lägen: skördarens band (lila), skotarens vita mittlinje där den kört i skördarens band (`klar`),
      // och skotarens eget ljusa band där skördaren inte kört (`ute`). Den andra maskinens linjer har stabil identitet (andrasLinjerRef) → indexet byggs inte om varje gång.
      const liveLinjer = tid('sparKedja', () => korsparLinjer(hyttsparPointsRef.current as any));
      const hist = egetHistLinjerRef.current, andrasL = andrasLinjerRef.current;
      const feat = (ls: [number, number][][], props: Record<string, unknown> = {}): any[] => ls.map((c) => ({ type: 'Feature', geometry: { type: 'LineString', coordinates: c }, properties: { ...props } }));
      // Tidigare dagar ändras inte under körning: deras delning mot den andra maskinen räknas EN gång per (historik, andras) — inte vid varje GPS-punkt.
      const memo = <T,>(ref: { current: { a: unknown; b: unknown; ut: T } | null }, a: unknown, b: unknown, fn: () => T): T => {
        if (ref.current && ref.current.a === a && ref.current.b === b) return ref.current.ut;
        const ut = fn(); ref.current = { a, b, ut }; return ut;
      };
      let egen: any[] = [], histF: any[] = [], andras: any[] = [];
      const roll = hyttRollRef.current;
      if (roll === 'skordare') {
        egen = delaKlart(feat(liveLinjer, { band: 'skordare' }), andrasL);
        histF = memo(korvyHistKlartRef, hist, andrasL, () => delaKlart(feat(hist, { band: 'skordare' }), andrasL));
        andras = delaUtanfor(feat(andrasL), [...liveLinjer, ...hist]);
      } else if (roll === 'skotare') {
        andras = delaKlart(feat(andrasL, { band: 'skordare' }), [...liveLinjer, ...hist]);
        egen = delaUtanfor(feat(liveLinjer), andrasL);
        histF = memo(korvyHistKlartRef, hist, andrasL, () => delaUtanfor(feat(hist), andrasL));
      }
      const satt = (id: string, features: any[]) => { const src = map.getSource(id) as any; if (src) src.setData({ type: 'FeatureCollection', features }); };
      satt('hyttspar-egen-source', egen); satt('hyttspar-hist-source', histF); satt('hyttspar-andras-source', andras);
    } catch (e) { console.error('[Hyttspår] ritning:', e); }
    tidKlar('sparRitning', performance.now() - mattT0);
  }, []);
  // Live-ritningen (varje GPS-fix) räknas om högst var 3:e sekund — delningen går över alla stråk på trakten.
  const uppdateraHyttsparLager = useCallback(() => {
    if (korvySparTimerRef.current) return;
    const vanta = 3000 - (Date.now() - korvySparSenastRef.current);
    if (vanta <= 0) { ritaKorvySpar(); return; }
    korvySparTimerRef.current = setTimeout(() => { korvySparTimerRef.current = null; ritaKorvySpar(); }, vanta);
  }, [ritaKorvySpar]);
  return { ritaKorvySpar, uppdateraHyttsparLager };
}

export interface KorvySparBasIn {
  korvyActive: boolean; mapLibreReady: boolean; valtObjekt: any; hyttRoll: any; hyttsparBasVersion: number;
  ritaKorvySpar: () => void; egetHistLinjerRef: Ref<[number, number][][]>; setHyttsparBasVersion: (f: (v: number) => number) => void;
}

export function useKorvySparBas(p: KorvySparBasIn): void {
  const { korvyActive, mapLibreReady, valtObjekt, hyttRoll, hyttsparBasVersion, ritaKorvySpar, egetHistLinjerRef, setHyttsparBasVersion } = p;
  // Rita det INLADDADE eget-spåret (dagens redan loggade punkter) så fort kartlagret är redo. Behövs
  // för att livscykel-effektens första ritning kan köra INNAN hyttspar-egen-source finns (körvy byter
  // baskarta → style-reset → källor återskapas) → basen syntes annars inte förrän man rörde sig. Fångar
  // båda ordningarna: mapLibreReady blir true efter inladdning, ELLER inladdning (bas-version) efter att
  // kartan blev redo. uppdateraHyttsparLager segmenterar (delad hjälpare) → inga fantomlinjer i basen.
  useEffect(() => {
    if (!(korvyActive && mapLibreReady)) return;
    // Dagens spår, tidigare dagar och den andres spår ritas tillsammans (stråken grå där skotaren kört) — ordning-oberoende ur refarna.
    ritaKorvySpar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [korvyActive, mapLibreReady, valtObjekt?.id, hyttsparBasVersion]);

  // Ladda ALLA tidigare dagars eget-spår för (objekt, roll) vid körvy-öppning → dämpad historik, så
  // "när jag kört ska spåren ALLTID synas" oavsett vilken dag man öppnar körvyn. Dagens session ritas
  // fullfärgat av eget-lagret (byggs live); historiken rörs inte under körning. Varje dags rad
  // segmenteras via samma delade hjälpare (inga fantomlinjer inom/mellan dagar). Gäller BÅDA rollerna.
  useEffect(() => {
    if (!(korvyActive && valtObjekt?.id && hyttRoll)) { egetHistLinjerRef.current = []; return; }
    let avbruten = false;
    const objektId = valtObjekt.id, roll = hyttRoll, idag = lokaltDatumStockholm(serverNu());   // lokalt datum → matchar radernas datum
    (async () => {
      try {
        // GROT-/energijobb i skördarrollen som hör till ett virkesobjekt: virkesobjektets skördarspår visas också (dämpat, som tidigare dagar).
        const horTillId: string | undefined = (valtObjekt as any)?.hor_till_objekt_id || undefined;
        const { data } = await supabase.from('hyttspar').select('objekt_id, datum, points').in('objekt_id', horTillId && roll === 'skordare' ? [objektId, horTillId] : [objektId]).eq('roll', roll);
        if (avbruten) return;
        // Varje tidigare dag för sig, rensad och lätt utjämnad (lib/korspar) — räknas EN gång per dag och objekt (cachadeKorspar), inte vid varje kartrörelse.
        egetHistLinjerRef.current = (data || [])
          .filter((r: any) => r.objekt_id !== objektId || r.datum !== idag)   // dagens EGNA = live-lagret, ej dubbelritning
          .flatMap((r: any) => cachadeKorspar(`${r.objekt_id}|${roll}|${r.datum}`, Array.isArray(r.points) ? r.points : []));
        setHyttsparBasVersion(v => v + 1);   // → redo-effekten ovan ritar historiken
      } catch (e) { console.error('[Hyttspår] eget-historik:', e); }
    })();
    return () => { avbruten = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [korvyActive, valtObjekt?.id, (valtObjekt as any)?.hor_till_objekt_id, hyttRoll]);
}

export interface AndrasSparIn {
  korvyActive: boolean; valtObjekt: any; hyttRoll: any; mapInstanceRef: Ref;
  andrasLinjerRef: Ref<[number, number][][]>; andrasFeaturesRef: Ref<any[]>; ritaKorvySpar: () => void;
}

export function useAndrasSpar(p: AndrasSparIn): { andrasRoll: 'skotare' | 'skordare' | null; hamtaAndrasSpar: () => Promise<void> } {
  const { korvyActive, valtObjekt, hyttRoll, mapInstanceRef, andrasLinjerRef, andrasFeaturesRef, ritaKorvySpar } = p;
  // HYTTSPÅR steg 2: ANDRAS spår (den andra maskinens/rollens körspår på objektet) — via UPPDATERA-
  // TRYCK, inte poll/realtime. Skotaren behöver inte skördarens spår sekundfärskt; vyn ska vara lätt.
  // Laddas en gång när körvyn öppnas (direkt värde) + knappen refetchar. Varje hyttspar-rad (per datum)
  // renderas som EGEN LineString → inga falska hopp mellan dagars slut/start.
  const [andrasSparTid, setAndrasSparTid] = useState<number | null>(null);
  const [andrasSparLaddar, setAndrasSparLaddar] = useState(false);
  const andrasRoll = hyttRoll === 'skordare' ? 'skotare' : hyttRoll === 'skotare' ? 'skordare' : null;
  const hamtaAndrasSpar = useCallback(async () => {
    // Kartan KAN SAKNAS här (maskinläge: körvyn öppnas innan kartan monterats). Förut avbröts hämtningen då → andras spår
    // laddades aldrig. Nu hämtas det ändå, läggs i ref:en och ritas av redo-effekten när källan skapats.
    const objektId = valtObjekt?.id;
    const roll = hyttRoll === 'skordare' ? 'skotare' : hyttRoll === 'skotare' ? 'skordare' : null;
    if (!objektId || !roll) return;
    setAndrasSparLaddar(true);
    try {
      const { data, error } = await supabase.from('hyttspar')
        .select('datum, points').eq('objekt_id', objektId).eq('roll', roll);
      if (error) { console.error('[Hyttspår] andras-hämtning:', error.message); return; }
      // FANTOMLINJE-FIX (samma delade hjälpare som eget-spåret): varje rad delas dessutom i SEGMENT
      // vid interna tidsglapp (app stängd mitt i passet) → en LineString per segment, ingen rak brygga
      // över glappet. Förr: en LineString per rad (bryggade interna glapp — Martins fältfynd).
      // Linjerna som RITAS (lib/korspar): en rensad linje per dag, cachade per dag och objekt. Stabil identitet → närhetsindexet återanvänds (lib/korsparKlart).
      const ritLinjer: [number, number][][] = (data || []).flatMap((r: any) => cachadeKorspar(`${objektId}|${roll}|${r.datum}`, Array.isArray(r.points) ? r.points : []));
      // GROT-jobb (skotare) som hör till ett virkesobjekt: SKÖRDARENS spår på virkesobjektet visas också (som "den andres" spår).
      const horTillId: string | undefined = (valtObjekt as any)?.hor_till_objekt_id || undefined;
      if (horTillId && roll === 'skordare') {
        const { data: pd, error: pe } = await supabase.from('hyttspar').select('datum, points').eq('objekt_id', horTillId).eq('roll', 'skordare');
        if (pe) console.error('[Hyttspår] virkesobjektets skördarspår:', pe.message);
        else {
          ritLinjer.push(...(pd || []).flatMap((r: any) => cachadeKorspar(`${horTillId}|${roll}|${r.datum}`, Array.isArray(r.points) ? r.points : [])));
        }
      }
      andrasLinjerRef.current = ritLinjer;
      // Skotarlägets lass-logik (skotarHamtaVagar: tid per väg) väger mot SAMMA körspår som ritas (en rensad linje per dag och körning, lib/korspar).
      andrasFeaturesRef.current = roll === 'skordare' ? ritLinjer.map((c) => ({ type: 'Feature', geometry: { type: 'LineString', coordinates: c }, properties: {} })) : [];
      ritaKorvySpar();
      setAndrasSparTid(Date.now());
    } catch (e) { console.error('[Hyttspår] andras-undantag:', e); }
    finally { setAndrasSparLaddar(false); }
  }, [valtObjekt?.id, (valtObjekt as any)?.hor_till_objekt_id, hyttRoll, ritaKorvySpar]);   // eslint-disable-line react-hooks/exhaustive-deps

  // Ladda andras spår en gång när körvyn öppnas; töm + nollställ när den stängs/objekt byts.
  useEffect(() => {
    if (korvyActive && valtObjekt?.id && andrasRoll) { hamtaAndrasSpar(); return; }
    const map = mapInstanceRef.current;
    andrasFeaturesRef.current = []; andrasLinjerRef.current = [];
    try { const src = map?.getSource('hyttspar-andras-source') as any; if (src) src.setData({ type: 'FeatureCollection', features: [] }); } catch { /* */ }
    setAndrasSparTid(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [korvyActive, valtObjekt?.id, (valtObjekt as any)?.hor_till_objekt_id, hyttRoll]);
  return { andrasRoll, hamtaAndrasSpar };
}
