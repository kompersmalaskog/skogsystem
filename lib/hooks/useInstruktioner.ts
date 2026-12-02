'use client';

// Instruktioner till föraren (maskinläget): kopplar lib/instruktioner (reglerna) till sidan — samlar områdena med kommentarer, håller förarens "sett",
// ger kortet vid inkörning och listan till genomgången. Allt som avgör VAD som visas ligger i lib/instruktioner (rena funktioner med tester).

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  TOMT_INSTRUKTION, arOsedd, attKvittera, instruktionerPaTrakten, kortAttVisa, paminnelseAttVisa, samlaOmraden, stegaInstruktion,
  type InstruktionKortData, type InstruktionState, type InstruktionerPaTrakten, type Paminnelse,
} from '../instruktioner/instruktioner';
import { attSkicka, hamtaSett, lasLokaltSett, settKarta, skrivLokaltSett, slaIhopSett, sparaSett, type SettLager, type SparaSettPost } from '../instruktioner/sett';
import type { KommentarVy } from '../kartkommentar';
import type { GpsLive } from '../gpsLive';
import { useGpsEffekt } from './useGpsLive';

type LL = { lat: number; lon: number };

export interface InstruktionerIn {
  /** Maskinläge med körvy. Utanför det är hooken helt passiv: ingenting läses, ingenting visas. */
  aktiv: boolean;
  /** GPS-butiken (lib/gpsLive): närvaron i områdena räknas vid varje fix, utan att sidan renderas om — bara när kortet/påminnelsen ändras. */
  gps: GpsLive;
  markers: readonly any[];
  svgToLatLon: (x: number, y: number) => LL;
  typNamn: (typ?: string) => string;
  vida: { features?: any[] } | null;
  /** Vidas traktdirektiv för hela trakten (`objekt.anteckningar`) — instruktion nr 1. */
  direktiv?: string | null;
  /** Alla kommentarer på objektet (kartkommentar, med det som väntar i kön). */
  kommentarer: readonly KommentarVy[];
  objektId: string | null;
  /** Den RIKTIGA inloggade föraren — "sett" skrivs under hens id. */
  forare: { id: string } | null;
  db: { from: (tabell: string) => any };
  /** Ett annat kort har platsen (larmkort eller lossningskortet): instruktionen väntar tills det är borta. Se lib/instruktioner/ordning. */
  blockerad: boolean;
  /** Påminnelsen i ytan väntar bakom ALLA kort som visas (också ett larmkort som redan setts) — de går före. Saknas = samma som `blockerad`. */
  blockeradPaminnelse?: boolean;
  /** Testläget (/maskin?som=): "sett" gäller bara i minnet, ingenting skrivs. */
  torr?: boolean;
}

export interface InstruktionerUt {
  kort: InstruktionKortData | null;
  /** PÅMINNELSEN I YTAN: redan sedd instruktion i området maskinen är i — hela pillen en stund, sedan bara brickan. Null när inget område, eller när larm/lossning/instruktionskortet har platsen. */
  paminnelse: Paminnelse | null;
  /** En instruktion väntar på "Sett" (visas nu eller väntar på larm/lossning). Avläggsraden (målbilden) väntar tills den är kvitterad. */
  vantar: boolean;
  /** Kortet som väntar på "Sett", också medan ett larm-, besöks- eller lossningskort har platsen (null = inget väntar). Notisen i hytten läser det. */
  vantandeKort: InstruktionKortData | null;
  /** Alla instruktioner på trakten — raden "Instruktioner på trakten (N)" i genomgången. */
  paTrakten: InstruktionerPaTrakten;
  /** "✓ Sett" på kortet: kvitterar det kortet visar. */
  settKort: () => void;
  /** "✓ Sett" för de angivna områdena (genomgången, kartkortet, ⓘ). */
  settOmraden: (nycklar: readonly string[]) => void;
  /** Antal osedda instruktioner per områdesnyckel (saknas = 0). Ändras när en kommentar kommer, ändras eller kvitteras — sidan reagerar på den. */
  oseddaPer: Readonly<Record<string, number>>;
}

const samma = (a: InstruktionState, b: InstruktionState): boolean => {
  const ak = Object.keys(a.inne), bk = Object.keys(b.inne);
  const pa = Object.keys(a.paminn), pb = Object.keys(b.paminn);
  return ak.length === bk.length && ak.every((k) => b.inne[k]) && a.vantande.length === b.vantande.length && a.vantande.every((n, i) => n === b.vantande[i])
    && pa.length === pb.length && pa.every((k) => a.paminn[k] === b.paminn[k]);
};

const TOM_LISTA: InstruktionerPaTrakten = { antal: 0, nya: 0, omraden: [] };

export function useInstruktioner(inp: InstruktionerIn): InstruktionerUt {
  const { aktiv, objektId, torr } = inp;
  const forareId = inp.forare?.id ?? null;
  const [sett, setSett] = useState<SettLager>({});
  // Ladda först när både det lokala och serverns sett är lästa — annars visas en instruktion som redan setts för en stund.
  const [laddad, setLaddad] = useState(false);
  const [state, setState] = useState<InstruktionState>(TOMT_INSTRUKTION);
  const stateRef = useRef<InstruktionState>(TOMT_INSTRUKTION);
  const inpRef = useRef(inp);
  inpRef.current = inp;
  const settRef = useRef<SettLager>({});
  settRef.current = sett;

  // Förarens sett på objektet: enhetens kopia direkt, sedan servern (den nyaste per kommentar vinner). Det enheten har och servern saknar skickas.
  useEffect(() => {
    stateRef.current = TOMT_INSTRUKTION; setState(TOMT_INSTRUKTION);
    if (!aktiv || !objektId || !forareId) { setSett({}); setLaddad(false); return; }
    let avbruten = false;
    const lokal = torr ? {} : lasLokaltSett(objektId, forareId);
    setSett(lokal);
    setLaddad(false);
    void hamtaSett(inpRef.current.db, objektId, forareId).then(({ lager, fel }) => {
      if (avbruten) return;
      if (fel) { try { console.warn('[Instruktioner] sett, läsning:', fel); } catch { /* */ } }
      const nu = slaIhopSett(lager, { ...lokal, ...settRef.current });
      setSett(nu);
      setLaddad(true);
      if (!fel && !torr) {
        const skicka = attSkicka(lager, nu);
        if (skicka.length) void sparaSett(inpRef.current.db, objektId, forareId, skicka.map((ref) => ({ ref, nyckel: '', hash: nu[ref].hash })));
      }
    });
    return () => { avbruten = true; };
  }, [aktiv, objektId, forareId, torr]);

  // Områdena UTAN närvaro: det som visas (kommentarer, listan, antal osedda) beror inte på var maskinen står. Närvaron (inne/ute) räknas per fix i effekten nedan —
  // annars skulle en ny lista skapas vid varje GPS-fix och dra med sig allt som läser den.
  const omraden = useMemo(() => {
    if (!aktiv || !objektId) return [];
    return samlaOmraden({ objektId, vida: inp.vida, direktiv: inp.direktiv, markers: inp.markers, svgToLatLon: inp.svgToLatLon, typNamn: inp.typNamn, kommentarer: inp.kommentarer, pos: null });
    // typNamn/svgToLatLon byter identitet vid varje rendering; det som påverkar innehållet är markeringarna, geometrin och kommentarerna.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aktiv, objektId, inp.vida, inp.direktiv, inp.markers, inp.kommentarer]);

  const karta = useMemo(() => settKarta(sett), [sett]);

  // Varje fix (och varje ändring av områden/sett): räkna närvaron med positionen ur butiken och stega. setState bara när något ändrats (inkörning/utkörning, ny väntande, påminnelsen).
  useGpsEffekt(inp.gps, () => {
    if (!aktiv || !laddad || !objektId) return;
    const i = inpRef.current;
    const medNarvaro = samlaOmraden({ objektId, vida: i.vida, direktiv: i.direktiv, markers: i.markers, svgToLatLon: i.svgToLatLon, typNamn: i.typNamn, kommentarer: i.kommentarer, pos: i.gps.pos() });
    // Refen först: ett setState med samma värde kan ändå få sidan att anropas en gång (React bailar ut efter renderingen), och det är precis vad en fix inte ska göra.
    const prev = stateRef.current;
    const n = stegaInstruktion(prev, medNarvaro, karta);
    if (samma(prev, n)) return;
    stateRef.current = n;
    setState(n);
  }, [aktiv, laddad, objektId, omraden, karta]);

  // Kön fylls bara när sett är läst (effekten ovan), så kortet behöver ingen egen spärr: det finns inget att visa innan dess.
  const kort = useMemo(() => (aktiv ? kortAttVisa(state, omraden, karta, inp.blockerad) : null), [aktiv, state, omraden, karta, inp.blockerad]);
  // Kortet som VÄNTAR (oavsett om något annat kort har platsen): notisen i hytten (lib/hytt/notiser) behöver veta vad som väntar även medan ett larm- eller besökskort visas.
  const vantandeKort = useMemo(() => (aktiv ? kortAttVisa(state, omraden, karta, false) : null), [aktiv, state, omraden, karta]);
  const vantar = vantandeKort != null;
  // Påminnelsen räknas om när hela pillen blivit bricka: en timer till exakt dess slut (inget polling). Tiden läses färsk vid varje beräkning.
  const [tick, setTick] = useState(0);
  const paminnelse = useMemo(
    () => (aktiv && laddad ? paminnelseAttVisa(state, omraden, karta, Date.now(), inp.blockeradPaminnelse ?? inp.blockerad, kort != null) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [aktiv, laddad, state, omraden, karta, inp.blockerad, inp.blockeradPaminnelse, kort, tick],
  );
  const paFull = paminnelse?.fas === 'full';
  const paKvarMs = paminnelse?.kvarMs ?? 0;
  const paKvarRef = useRef(paKvarMs);
  paKvarRef.current = paKvarMs;
  useEffect(() => {
    if (!paFull) return;
    const t = setTimeout(() => setTick((n) => n + 1), paKvarRef.current + 20);
    return () => clearTimeout(t);
  }, [paFull, paminnelse?.nyckel, state]);
  const paTrakten = useMemo(() => (aktiv && laddad ? instruktionerPaTrakten(omraden, karta) : TOM_LISTA), [aktiv, laddad, omraden, karta]);

  const kvittera = useCallback((poster: readonly SparaSettPost[]) => {
    const i = inpRef.current;
    if (!poster.length || !i.objektId || !i.forare) return;
    const tid = new Date().toISOString();
    const nytt: SettLager = { ...settRef.current };
    for (const p of poster) nytt[p.ref] = { hash: p.hash, tid };
    settRef.current = nytt;
    setSett(nytt);
    if (i.torr) return;   // testläget skriver varken i databasen eller på enheten
    skrivLokaltSett(i.objektId, i.forare.id, nytt);
    void sparaSett(i.db, i.objektId, i.forare.id, poster).then((fel) => { if (fel) { try { console.warn('[Instruktioner] sett, sparning:', fel); } catch { /* */ } } });
  }, []);

  const settOmraden = useCallback((nycklar: readonly string[]) => {
    if (!nycklar.length) return;
    const k = settKarta(settRef.current);
    kvittera(attKvittera(omradenRef.current, nycklar, k).map((x) => ({ ref: x.i.ref, nyckel: x.nyckel, hash: x.i.hash })));
  }, [kvittera]);
  const omradenRef = useRef(omraden);
  omradenRef.current = omraden;

  const settKort = useCallback(() => {
    if (!kort) return;
    // Bara det kortet visade (osedda just nu) kvitteras — en kommentar som kom in medan kortet stod uppe är osedd och får ett eget kort.
    kvittera(kort.instruktioner.map((x) => ({ ref: x.ref, nyckel: kort.nyckel, hash: x.hash })));
  }, [kort, kvittera]);

  const oseddaPer = useMemo(() => {
    const ut: Record<string, number> = {};
    if (!aktiv || !laddad) return ut;
    for (const o of omraden) { const n = o.instruktioner.filter((x) => arOsedd(x, karta)).length; if (n) ut[o.nyckel] = n; }
    return ut;
  }, [aktiv, laddad, omraden, karta]);

  return { kort, paminnelse, vantar, vantandeKort, paTrakten, settKort, settOmraden, oseddaPer };
}
