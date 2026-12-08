// Scenarier för ritverktygens golden (steg 2B-5). Samma scenarier körs mot ORIGINALKODEN (när golden spelades in) och mot lib/karta/ritning (efter flytten).
import { nyLinje, nyZon, nyPil, nyGransOmrade, skapaRitAvslut, tomRitForhandsvisning, uppdateraRitForhandsvisning, frihandsForhandsvisning, arPolygonRitning } from './ritning';

export const TID = 1_700_000_000_000;
export const latLonToSvg = (lat: number, lon: number) => ({ x: +(lon * 1000).toFixed(3), y: +(lat * 1000).toFixed(3) });

/** Inspelande karta: varje källa har setData som loggas; `saknas` tar bort källor så "ingen källa än" också prövas. */
export function inspelandeKarta(logg: any[], saknas: string[] = [], kastar = false) {
  const kalla = (namn: string) => (saknas.includes(namn) ? null : { setData: (d: any) => { if (kastar) throw new Error('källa ej klar'); logg.push([namn, JSON.parse(JSON.stringify(d))]); } });
  return { getSource: (n: string) => kalla(n) };
}

const KOORD: [number, number][] = [[15.1, 56.1], [15.2, 56.15], [15.3, 56.1], [15.25, 56.05], [15.15, 56.04]];
const LAGEN: { namn: string; zon: boolean; rit: boolean; typ: string | null }[] = [
  { namn: 'zon', zon: true, rit: false, typ: null }, { namn: 'boundary', zon: false, rit: true, typ: 'boundary' }, { namn: 'nature', zon: false, rit: true, typ: 'nature' },
  { namn: 'mainRoad', zon: false, rit: true, typ: 'mainRoad' }, { namn: 'ingen', zon: false, rit: false, typ: null }, { namn: 'ritUtanTyp', zon: false, rit: true, typ: null },
];

export interface Impl {
  forhandsvisning(map: any, coords: [number, number][], zon: boolean, rit: boolean, typ: string | null): void;
  frihand(map: any, coords: [number, number][], zon: boolean, rit: boolean, typ: string | null): void;
  tom(map: any): void;
  avslut(S: any): { finishLineFromCoords: any; finishZoneFromCoords: any; finishLine: any; finishZone: any };
  gpsLinje(S: any): void;
  gpsYta(S: any): any;
  omrade(S: any): any;
  pil(S: any): void;
}

/** Adaptrar för den NYA koden — samma anrop som sidan gör. */
export const nyImpl: Impl = {
  forhandsvisning: (map, coords, zon, rit, typ) => uppdateraRitForhandsvisning(map, coords, arPolygonRitning(zon, rit, typ)),
  frihand: (map, coords, zon, rit, typ) => frihandsForhandsvisning(map, coords, arPolygonRitning(zon, rit, typ)),
  tom: (map) => tomRitForhandsvisning(map),
  avslut: (S) => skapaRitAvslut(S),
  gpsLinje: (S) => {
    const { gpsLineType, gpsPathRef, gpsFargRef, currentLineType, ut } = S;
    const setMarkers = (fn: any) => { ut.push(...fn([])); };
    { const newLine = nyLinje(Date.now(), gpsLineType, [...gpsPathRef.current], { gpsRecorded: true, farg: gpsFargRef.current }); setMarkers((prev: any[]) => [...prev, newLine]); }
    { const newLine = nyLinje(Date.now(), currentLineType, [...gpsPathRef.current], { gpsRecorded: true, farg: gpsFargRef.current }); setMarkers((prev: any[]) => [...prev, newLine]); }
  },
  gpsYta: (S) => {
    const { r, zt, numreringRef, ut } = S; const setMarkers = (fn: any) => { ut.push(...fn([])); };
    let nyttOmrade: any = null;
    setMarkers((prev: any[]) => [...prev, nyZon(Date.now(), zt, r.ring, { gpsRecorded: true })]);
    nyttOmrade = nyGransOmrade(Date.now(), numreringRef.current.nastaGransNr, r.ring, { gpsRecorded: true });
    setMarkers((prev: any[]) => [...prev, nyttOmrade]);
    return nyttOmrade;
  },
  omrade: (S) => nyGransOmrade(Date.now(), S.nummer, S.path),
  pil: (S) => { const { arrowType, svgPos, arrowLL, ut } = S; const newArrow = nyPil(Date.now(), arrowType, svgPos, arrowLL); ut.push(newArrow); },
};

/** Stubbar som loggar varje anrop i ordning — samma för båda implementationerna. */
export function stubbar(logg: any[]) {
  return {
    saveToHistory: (m: any[]) => logg.push(['saveToHistory', m.length]),
    setMarkers: (fn: any) => logg.push(['setMarkers', JSON.parse(JSON.stringify(fn([{ id: 'fanns-redan' }])))]),
    clearDrawingPreview: () => logg.push(['clearDrawingPreview']),
    setCurrentDrawCoords: (c: any) => logg.push(['setCurrentDrawCoords', c]),
    setCurrentPath: (p: any) => logg.push(['setCurrentPath', p]),
    setIsDrawMode: (b: any) => logg.push(['setIsDrawMode', b]),
    setDrawType: (t: any) => logg.push(['setDrawType', t]),
    setIsDrawing: (b: any) => logg.push(['setIsDrawing', b]),
    setDrawPaused: (b: any) => logg.push(['setDrawPaused', b]),
    setIsZoneMode: (b: any) => logg.push(['setIsZoneMode', b]),
    setZoneType: (t: any) => logg.push(['setZoneType', t]),
    setGallringTradslag: (t: any) => logg.push(['setGallringTradslag', t]),
  };
}

export function korScenarier(impl: Impl): Record<string, any> {
  const ut: Record<string, any> = {};

  // ── förhandsvisning och frihand ──
  ut.forhandsvisning = {};
  for (const l of LAGEN) for (const n of [0, 1, 2, 3, 5]) for (const saknas of [[], ['drawing-close-source'], ['drawing-source']]) {
    const logg: any[] = []; impl.forhandsvisning(inspelandeKarta(logg, saknas), KOORD.slice(0, n), l.zon, l.rit, l.typ);
    ut.forhandsvisning[`${l.namn}|${n}|${saknas.join('+') || 'alla'}`] = logg;
  }
  ut.frihand = {};
  for (const l of LAGEN) for (const n of [0, 1, 2, 3, 4]) for (const saknas of [[], ['drawing-source']]) {
    const logg: any[] = []; impl.frihand(inspelandeKarta(logg, saknas), KOORD.slice(0, n), l.zon, l.rit, l.typ);
    ut.frihand[`${l.namn}|${n}|${saknas.join('+') || 'alla'}`] = logg;
  }
  { const logg: any[] = []; impl.tom(inspelandeKarta(logg)); ut.tom = logg; }
  { const logg: any[] = []; impl.tom(inspelandeKarta(logg, ['drawing-points-source'])); ut.tomUtanPunkter = logg; }
  { const logg: any[] = []; impl.forhandsvisning(inspelandeKarta(logg, [], true), KOORD, true, false, null); ut.kastar = logg; }

  // ── avsluta ritning: det som sparas + varje tillståndsanrop i ordning ──
  const pathSvg = KOORD.map(([lng, lat]) => latLonToSvg(lat, lng));
  const bas = { latLonToSvg, markers: [{ id: 1 }, { id: 2 }], drawType: null as any, drawFarg: null as any, zoneType: null as any, gallringTradslag: null as any, currentDrawCoords: [] as any[], currentPath: [] as any[] };
  const fall: [string, any, (f: any) => void][] = [
    ['linje mainRoad röd (koordinater)', { drawType: 'mainRoad', drawFarg: 'red', currentDrawCoords: KOORD.slice(0, 3) }, (f) => f.finishLine()],
    ['linje mainRoad utan färg', { drawType: 'mainRoad', currentDrawCoords: KOORD.slice(0, 2) }, (f) => f.finishLine()],
    ['linje stickväg med färg (färg ska ignoreras)', { drawType: 'sideRoad', drawFarg: 'red', currentDrawCoords: KOORD }, (f) => f.finishLine()],
    ['linje boundary stängs', { drawType: 'boundary', currentDrawCoords: KOORD }, (f) => f.finishLine()],
    ['linje nature med 2 punkter stängs inte', { drawType: 'nature', currentDrawCoords: KOORD.slice(0, 2) }, (f) => f.finishLine()],
    ['linje 1 punkt sparas inte', { drawType: 'mainRoad', currentDrawCoords: KOORD.slice(0, 1) }, (f) => f.finishLine()],
    ['linje utan typ sparas inte', { drawType: null, currentDrawCoords: KOORD }, (f) => f.finishLine()],
    ['linje från SVG-bana', { drawType: 'ditch', drawFarg: 'blue', currentPath: pathSvg }, (f) => f.finishLine()],
    ['linje mainRoad från SVG-bana med färg', { drawType: 'mainRoad', drawFarg: 'yellow', currentPath: pathSvg }, (f) => f.finishLine()],
    ['linje SVG-bana 1 punkt', { drawType: 'ditch', currentPath: pathSvg.slice(0, 1) }, (f) => f.finishLine()],
    ['zon blött (koordinater)', { zoneType: 'wet', currentDrawCoords: KOORD }, (f) => f.finishZone()],
    ['zon gallring med trädslag', { zoneType: 'gallring', gallringTradslag: 'gran', currentDrawCoords: KOORD.slice(0, 4) }, (f) => f.finishZone()],
    ['zon gallring utan trädslag', { zoneType: 'gallring', currentDrawCoords: KOORD.slice(0, 3) }, (f) => f.finishZone()],
    ['zon blött med trädslag (ska ignoreras)', { zoneType: 'wet', gallringTradslag: 'tall', currentDrawCoords: KOORD }, (f) => f.finishZone()],
    ['zon 2 punkter sparas inte', { zoneType: 'wet', currentDrawCoords: KOORD.slice(0, 2) }, (f) => f.finishZone()],
    ['zon utan typ sparas inte', { zoneType: null, currentDrawCoords: KOORD }, (f) => f.finishZone()],
    ['zon från SVG-bana', { zoneType: 'steep', currentPath: pathSvg }, (f) => f.finishZone()],
    ['zon gallring från SVG-bana med trädslag', { zoneType: 'gallring', gallringTradslag: 'bjork', currentPath: pathSvg }, (f) => f.finishZone()],
    ['zon SVG-bana 2 punkter', { zoneType: 'steep', currentPath: pathSvg.slice(0, 2) }, (f) => f.finishZone()],
    ['finishLineFromCoords direkt (dubbelklick)', { drawType: 'mainRoad', drawFarg: 'blue' }, (f) => f.finishLineFromCoords([...KOORD.slice(0, 3)])],
    ['finishZoneFromCoords direkt (snap)', { zoneType: 'gallring', gallringTradslag: 'tall' }, (f) => f.finishZoneFromCoords([...KOORD, KOORD[0]])],
  ];
  ut.avslut = {};
  for (const [namn, dellaget, kor] of fall) {
    const logg: any[] = [];
    const S = { ...bas, ...dellaget, ...stubbar(logg) };
    kor(impl.avslut(S));
    ut.avslut[namn] = logg;
  }

  // ── GPS-inspelning, område, pil ──
  ut.gpsLinje = [];
  for (const [lt, farg] of [['mainRoad', 'red'], ['mainRoad', null], ['sideRoad', 'red'], ['ditch', null]] as [string, string | null][]) {
    const u: any[] = []; impl.gpsLinje({ gpsLineType: lt, currentLineType: lt, gpsPathRef: { current: pathSvg }, gpsFargRef: { current: farg }, ut: u }); ut.gpsLinje.push([lt, farg, u]);
  }
  { const u: any[] = []; const o = impl.gpsYta({ r: { ring: pathSvg }, zt: 'wet', numreringRef: { current: { nastaGransNr: 7 } }, ut: u }); ut.gpsYta = [u, o]; }
  ut.omrade = [impl.omrade({ nummer: 3, path: pathSvg }), impl.omrade({ nummer: undefined, path: [] })];
  ut.pil = [];
  for (const t of ['drivedirection', 'fellingdirection', 'ovrig']) { const u: any[] = []; impl.pil({ arrowType: t, svgPos: { x: 12.5, y: 99 }, arrowLL: { lat: 56.2, lon: 15.3 }, ut: u }); ut.pil.push(u); }
  return ut;
}
