// MINIKARTAN: kopplingen mellan sidan och fönstret (lib/minikarta/pipKarta). Hooken äger fönstret, varningarna och "Öppna igen"; sidan äger kartan, larmet och räknarna
// och skickar dem hit. Allt det som avgör VAD som varnar ligger i lib/minikarta/varning (ren, testad).
'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Logg, LOGG_NYCKEL } from '../minikarta/logg';
import { MiniFonster, type PipHandtag, type StangOrsak } from '../minikarta/pipKarta';
import { arMiniMojlig, lasMiniLage, sparaMiniLage, stodjerMinikarta, varOppen, type MiniLage } from '../minikarta/pa';
import { stegaVarning, type VarnKalla, type VarnHandelse, type VarnState } from '../minikarta/varning';
import { arInnePolygon, avstandPunktM, avstandTillLinjeM, avstandTillYtaM, type LatLon } from '../larm/geo';
import type { LarmObjekt } from '../larm/larm';
import { vidaNycklar } from '../vidaNycklar';
import { markerNyckel } from '../kartkommentar';
import { laggTill, vyNamn } from '../fart/fartLogg';
import { mt } from '../fart/matt';
import type { GpsLive } from '../gpsLive';
import { useGpsEffekt } from './useGpsLive';

type Geom = { type: string; coordinates: any };
const ll = (c: [number, number]): LatLon => ({ lat: c[1], lon: c[0] });

/** Avstånd i meter från positionen till en geometri (0 = inne i ytan). */
export function avstandTillGeom(pos: LatLon, g: Geom | null | undefined): number {
  if (!g) return Infinity;
  try {
    switch (g.type) {
      case 'Point': return avstandPunktM(pos, ll(g.coordinates));
      case 'MultiPoint': return Math.min(...g.coordinates.map((c: [number, number]) => avstandPunktM(pos, ll(c))));
      case 'LineString': return avstandTillLinjeM(pos, g.coordinates.map(ll));
      case 'MultiLineString': return Math.min(...g.coordinates.map((l: [number, number][]) => avstandTillLinjeM(pos, l.map(ll))));
      case 'Polygon': return avstandTillYtaM(pos, g.coordinates.map((r: [number, number][]) => r.map(ll)));
      case 'MultiPolygon': return Math.min(...g.coordinates.map((p: [number, number][][]) => avstandTillYtaM(pos, p.map((r) => r.map(ll)))));
    }
  } catch { /* */ }
  return Infinity;
}

/** Avstånd i meter från positionen till närmaste traktgräns (kanten på en traktdel), oavsett om man står inne eller ute. Infinity = ingen gräns. */
export function avstandTillGrans(pos: LatLon, ringar: ReadonlyArray<readonly LatLon[]>): number {
  let min = Infinity;
  for (const r of ringar) {
    if (r.length < 2) continue;
    const sluten = r[0].lat === r[r.length - 1].lat && r[0].lon === r[r.length - 1].lon ? r : [...r, r[0]];
    min = Math.min(min, avstandTillLinjeM(pos, sluten));
  }
  return min;
}

export interface LarmNu { objekt: ReadonlyMap<string, LarmObjekt>; geom: ReadonlyMap<string, Geom> }

/** Källorna till varningarna ur larmets objektlista: fara, kultur/RAÄ, hänsynsytor man kört in i, och traktgränsen. */
export function varnKallor(pos: LatLon, nu: LarmNu | null, granser: ReadonlyArray<readonly LatLon[]>): VarnKalla[] {
  const ut: VarnKalla[] = [];
  for (const o of Array.from(nu?.objekt.values() ?? [])) {
    if (o.undantagen) continue;
    const d = o.kalla === 'yta' && o.inne ? 0 : o.avstandM ?? avstandTillGeom(pos, nu?.geom.get(o.id));
    if (o.grupp === 'fara') ut.push({ id: o.id, typ: 'fara', avstandM: d });
    else if (o.grupp === 'kultur') ut.push({ id: o.id, typ: 'kultur', avstandM: d });
    else if (o.kalla === 'yta' && o.forbjuden) ut.push({ id: o.id, typ: 'hansyn', avstandM: o.inne ? 0 : Infinity });
  }
  if (granser.length) ut.push({ id: 'grans', typ: 'grans', avstandM: avstandTillGrans(pos, granser) });
  return ut;
}

/** Orange Viktigt-kommentarer med avstånd: bara de som larmets objektlista känner (egna markeringar och Vidas objekt). */
export function viktigtKallor(pos: LatLon, nu: LarmNu | null, viktigt: ReadonlyMap<string, string>, vidaFeatures: readonly any[] | undefined): VarnKalla[] {
  if (!nu || !viktigt.size) return [];
  const nycklar = vidaFeatures ? vidaNycklar(vidaFeatures as any[]) : [];
  const ut: VarnKalla[] = [];
  for (const o of Array.from(nu.objekt.values())) {
    const nyckel = o.id.startsWith('vida:') ? nycklar[Number(o.id.split(':').pop())] : markerNyckel(o.id);
    const text = nyckel ? viktigt.get(nyckel) : undefined;
    if (!text) continue;
    const d = o.kalla === 'yta' && o.inne ? 0 : o.avstandM ?? avstandTillGeom(pos, nu.geom.get(o.id));
    ut.push({ id: `viktigt:${o.id}`, typ: 'viktigt', avstandM: d, text });
  }
  return ut;
}

export interface UseMinikartaIn {
  /** Maskinläge eller testläget, och webbläsaren kan. */
  tillatet: boolean;
  /** Testläget (/maskin?som=<id>, bara admin): minikartan går att prova som VILKEN maskin som helst, inte bara de som står i MINIKARTA_MASKINER. */
  testlage?: boolean;
  maskinId: string | null;
  karta: () => any | null;
  mapLibreReady: boolean;
  korvyActive: boolean;
  /** GPS-butiken (lib/gpsLive): rörelsen och varningarna räknas vid varje fix utan att sidan renderas om. */
  gps: GpsLive;
  larmNu: () => LarmNu | null;
  granser: ReadonlyArray<readonly LatLon[]>;
  viktigt: ReadonlyMap<string, string>;
  vidaFeatures: readonly any[] | undefined;
  aterFolj: () => void;
  /** Maskinen började köra: kortet i minifönstret stängs (sidan äger kortet). */
  borjadeKora?: () => void;
  /** Kartan flyttades till stora fönstret (knappen i raden): sidan stänger menyn och centrerar kartan på maskinen. */
  tillStora: () => void;
  /** Maskinens padding/pitch i minikartan: sidans följ-effekter läser flaggan. Sann bara medan KARTAN ligger i minifönstret. */
  flagga: { current: boolean };
  /** Sann så länge minifönstret är öppet (också när kartan ligger i stora fönstret): ingen automatisk omladdning medan det är öppet. */
  fonsterOppet?: { current: boolean };
  /** Förarens spårtjocklek per roll (lib/korsparTjocklek); null = standard. Minikartan följer valet i sin tunnare skala. */
  tjocklek?: import('../korsparTjocklek').SparTjocklek | null;
}

export function useMinikarta(inp: UseMinikartaIn) {
  const inpRef = useRef(inp); inpRef.current = inp;
  const loggRef = useRef<Logg | null>(null);
  if (!loggRef.current && typeof window !== 'undefined') {
    // Loggen ligger bara i minnet (fönstret läser den medan det är öppet). Den som sparades i localStorage växte hela dagen och skrevs synkront vid varje rad; den gamla rensas.
    try { Logg.stada(localStorage); } catch { /* */ }
    const l = new Logg(null);
    l.start([{ t: Date.now(), text: '── appen startad ──' }]);   // nyckelraderna går också till fart_logg (minikarta:*)
    loggRef.current = l;
  }
  const fartLogg = useCallback((h: string, ms: number, d?: Record<string, number | string | null>) => {
    try { laggTill({ slag: 'anrop', namn: `minikarta:${h}`, ms: Math.round(ms), vy: typeof window !== 'undefined' ? vyNamn(window.location?.pathname ?? '/') : '/', detalj: d }); } catch { /* */ }
  }, []);

  const [handtag, setHandtag] = useState<PipHandtag | null>(null);
  const [lage, setLageState] = useState<MiniLage>('alltid');
  const [oppnaIgen, setOppnaIgen] = useState(false);
  const [kartaStora, setKartaStora] = useState(false);   // kartan ligger i stora fönstret, minifönstret är bara raden
  const [varning, setVarning] = useState<{ h: VarnHandelse; nyckel: number } | null>(null);
  const [faraPagar, setFaraPagar] = useState(false);
  const [viktigtRad, setViktigtRad] = useState<{ text: string; nyckel: number } | null>(null);
  const fonsterRef = useRef<MiniFonster | null>(null);
  const varnStateRef = useRef<VarnState>({});
  const viktigtStateRef = useRef<VarnState>({});
  const nyckelRef = useRef(0);
  const sistaFixRef = useRef<{ lat: number; lon: number; t: number } | null>(null);

  const stod = typeof window !== 'undefined' && stodjerMinikarta();
  const mojlig = inp.tillatet && stod && arMiniMojlig(inp.maskinId, !!inp.testlage);

  // Lagret är förarens val per maskin.
  useEffect(() => { if (inp.maskinId) setLageState(lasMiniLage(inp.maskinId)); }, [inp.maskinId]);
  // "Öppna minikartan igen": fönstret stängdes av en omladdning (eller krysset) utan att någon valt att stänga det.
  useEffect(() => { if (mojlig && varOppen()) setOppnaIgen(true); }, [mojlig]);

  const fonster = useCallback((): MiniFonster | null => {
    if (!fonsterRef.current) {
      fonsterRef.current = new MiniFonster({
        karta: () => inpRef.current.karta(),
        maskinId: inpRef.current.maskinId,
        logg: loggRef.current!,
        fartLogg,
        paOppnad: (h) => { if (inpRef.current.fonsterOppet) inpRef.current.fonsterOppet.current = true; setKartaStora(false); setHandtag(h); setOppnaIgen(false); h.win.setTimeout(() => inpRef.current.aterFolj(), 350); },   // maskinen i mitten, minikartans egen zoom
        paStangd: (orsak: StangOrsak) => {
          if (inpRef.current.fonsterOppet) inpRef.current.fonsterOppet.current = false;
          setKartaStora(false); setHandtag(null); setVarning(null); setFaraPagar(false); setViktigtRad(null);
          if (orsak !== 'omladdning') setTimeout(() => inpRef.current.aterFolj(), 350);   // stora kartan tillbaka på maskinen med sin egen zoom
          varnStateRef.current = {}; viktigtStateRef.current = {};
          if (orsak === 'krysset' || orsak === 'omladdning' || orsak === 'kartan-borta') setOppnaIgen(true);
        },
        paKartaByte: (stora) => {
          setKartaStora(stora); setVarning(null); setFaraPagar(false); setViktigtRad(null); varnStateRef.current = {}; viktigtStateRef.current = {};
          // Kartan har bytt fönster: den följer maskinen med det fönstrets egen zoom (flaggan är redan satt, kartan omräknad).
          setTimeout(() => { if (stora) inpRef.current.tillStora(); else inpRef.current.aterFolj(); }, 350);
        },
        borjadeKora: () => inpRef.current.borjadeKora?.(),
        tjocklek: () => inpRef.current.tjocklek ?? null,
        flaggor: (oppen) => { inpRef.current.flagga.current = oppen; },
      });
    }
    return fonsterRef.current;
  }, [fartLogg]);

  /** Anropas direkt ur ett tryck (menyn eller "Öppna minikartan igen"). */
  const oppna = useCallback(() => { if (!mojlig) return Promise.resolve(false); return fonster()!.oppna(lasMiniLage(inpRef.current.maskinId)); }, [mojlig, fonster]);
  const stang = useCallback(() => { fonsterRef.current?.stang('menyn'); }, []);
  const sattLage = useCallback((l: MiniLage) => { setLageState(l); sparaMiniLage(inpRef.current.maskinId, l); fonsterRef.current?.sattLage(l); }, []);
  const nollaVarning = useCallback(() => setVarning(null), []);
  /** Knappen i minifönstrets rad: kartan till stora fönstret, och tillbaka. */
  const vaxlaKarta = useCallback(() => { fonsterRef.current?.vaxlaKarta(); }, []);
  /** "Ta tillbaka kartan" i stora vyn medan kartan ligger i minifönstret: flyttar kartan hit (samma som knappen Stora kartan). */
  const taTillbaka = useCallback(() => { fonsterRef.current?.taTillbaka(); }, []);

  // Kartan försvinner (objektbyte, körvyn avslutas): fönstret följer med.
  useEffect(() => { if (handtag && (!inp.mapLibreReady || !inp.korvyActive)) fonsterRef.current?.stang('kartan-borta'); }, [handtag, inp.mapLibreReady, inp.korvyActive]);
  useEffect(() => () => { fonsterRef.current?.stang('kartan-borta'); }, []);

  // GPS-fixarna: rörelsen (Följer maskinen) och varningarna. Event-drivet — ingen timer, ingen bildruta.
  useGpsEffekt(inp.gps, mt('minikartaFix', () => {
    const f = fonsterRef.current;
    const pos = inp.gps.pos();
    if (!f || !f.oppen() || !pos) return;
    const nu = Date.now();
    const fore = sistaFixRef.current;
    let fart: number | null = null;
    if (fore && nu - fore.t >= 300) fart = (avstandPunktM({ lat: fore.lat, lon: fore.lon }, pos) / ((nu - fore.t) / 1000)) * 3.6;
    if (!fore || nu - fore.t >= 300) sistaFixRef.current = { lat: pos.lat, lon: pos.lon, t: nu };
    f.paFix(fart);
    const larm = inpRef.current.larmNu();
    const v = stegaVarning(varnStateRef.current, varnKallor(pos, larm, inpRef.current.granser));
    varnStateRef.current = v.state;
    // Faran inom 20 m pulserar tills den är passerad (egen, fortsatt puls); engångshändelsen för just den nivån behövs då inte.
    setFaraPagar((f) => (f === v.faraPagar ? f : v.faraPagar));
    const engang = v.handelser.filter((x) => !(x.typ === 'fara' && x.niva === 2));
    if (engang.length) { const h = engang[0]; nyckelRef.current++; setVarning({ h, nyckel: nyckelRef.current }); loggaVarning(loggRef.current!, h); }
    const vv = stegaVarning(viktigtStateRef.current, viktigtKallor(pos, larm, inpRef.current.viktigt, inpRef.current.vidaFeatures));
    viktigtStateRef.current = vv.state;
    if (vv.handelser.length && vv.handelser[0].text) { nyckelRef.current++; setViktigtRad({ text: vv.handelser[0].text, nyckel: nyckelRef.current }); }
  }), []); // eslint-disable-line react-hooks/exhaustive-deps

  // Ingen automatisk återgång (Martin 2026-11-30): nyp, drag och hjul pausar följet precis som i stora kartan, och Centrera-knappen (i minifönstret)
  // tar tillbaka det. Förarens zoom skrivs aldrig över av något som händer av sig själv.

  return useMemo(() => ({
    mojlig, oppen: !!handtag, handtag, kartaStora, kartaIMini: !!handtag && !kartaStora, lage, oppna, stang, taTillbaka, vaxlaKarta, sattLage, oppnaIgen, varning, faraPagar, viktigtRad, nollaVarning, logg: loggRef.current,
  }), [mojlig, handtag, kartaStora, lage, oppna, stang, taTillbaka, vaxlaKarta, sattLage, oppnaIgen, varning, faraPagar, viktigtRad, nollaVarning]);
}

function loggaVarning(logg: Logg, h: VarnHandelse): void {
  try { logg.add(`Varning ${h.niva === 2 ? 'tydlig' : 'diskret'}: ${h.typ}`); } catch { /* */ }
}
export { LOGG_NYCKEL };
