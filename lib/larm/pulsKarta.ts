// PULSEN på kartan: det STORA larmkortets objekt pulserar (mjukt sken i gruppens färg) så föraren ser vilket det är.
//   Symbol  en pulserande ring runt symbolen.
//   Linje   bara sträckan närmast maskinen (~40 m åt varje håll) pulserar, inte hela linjen (Kraftledning, El-ledning, Stenmur).
//   Yta     ytans kontur och fyllning.
// Objektet i den lilla "+"-raden lyser i sin färg som vanligt (larm-ring/larm-linje) men pulserar inte.
// Reglerna (geometrin, fasen, paint) är rena funktioner; sidan lägger bara in källan och lagren och uppdaterar paint med en timer.

import { klippLinjeNara, type LatLon } from './geo';

export const PULS_KALLA = 'larm-puls-source';
/** Linjens pulserande sträcka: så här långt åt varje håll från närmaste punkt. */
export const PULS_HALV_M = 40;
export const PULS_PERIOD_MS = 1600;
/**
 * Kartans puls andas i NÅGRA SEKUNDER och står sedan still på mitten (Martin 2026-12-15; samma princip som fara-pulsen i minifönstret). Skälet: kartans paint-övergångar får MapLibre att rita
 * om varje bildruta så länge de pågår — en puls som aldrig slutar håller kartan i ständig omritning. På H8 (N Rimshult gallring, 11–12 dec) hoppade låsningen från 7–9 till 29–36 s/min när en
 * Varning började larma. Ramen och larmraden står kvar och gör jobbet att synas; pulsen är bara en blinkning som visar VILKET objekt det gäller. Fyra perioder = 6,4 s.
 */
export const PULS_MAX_MS = PULS_PERIOD_MS * 4;
/** Samma objekt får inte börja andas igen inom så här lång tid efter att det senast började (stort kort som växlar A → B → A ska inte ge en ny blinkning varje gång). */
export const PULS_OM_MS = 60_000;

/** En andning räknas som sedd först efter så här lång tid — en omstart direkt efter start (Reacts dubbelkörning av effekter i utvecklingsläge) ska inte stänga av nästa. */
export const PULS_SEDD_MS = 1500;

/** Ska ett objekt som just blivit det stora larmets objekt andas? Ja första gången och när det gått `omMs` sedan det senast andades; annars står det stilla. Bara läsning — `markeraAndats` skriver minnet. */
export function andasNu(minne: Map<string, number>, id: string, nuMs: number, omMs = PULS_OM_MS): boolean {
  const senast = minne.get(id);
  return senast == null || nuMs - senast >= omMs;
}
/** Skriv ner att objektet andats `aktivMs` och slutade vid `nuMs`; en andning kortare än PULS_SEDD_MS räknas inte (inget minne = nästa gång andas den igen). */
export function markeraAndats(minne: Map<string, number>, id: string, nuMs: number, aktivMs: number): void {
  if (aktivMs >= PULS_SEDD_MS) minne.set(id, nuMs);
}

export type PulsGeometri = { type: 'Point' | 'LineString' | 'MultiLineString' | 'Polygon' | 'MultiPolygon' | 'MultiPoint'; coordinates: any };
export interface Puls { id: string; farg: string; geometri: PulsGeometri }

type Pos = [number, number];
const tillLL = (c: Pos): LatLon => ({ lat: c[1], lon: c[0] });
const tillPos = (p: LatLon): Pos => [p.lon, p.lat];

/** Geometrin som pulserar: linjer klipps till sträckan närmast `pos`, allt annat (punkt, yta) pulserar helt. */
export function pulsGeometri(g: PulsGeometri | null | undefined, pos: LatLon, halvM = PULS_HALV_M): PulsGeometri | null {
  if (!g) return null;
  if (g.type === 'LineString') return { type: 'LineString', coordinates: klippLinjeNara(pos, (g.coordinates as Pos[]).map(tillLL), halvM).map(tillPos) };
  if (g.type === 'MultiLineString') {
    // Pulsa på den del som ligger närmast.
    let bast: LatLon[] | null = null, bastD = Infinity;
    for (const l of g.coordinates as Pos[][]) {
      const ll = l.map(tillLL);
      const klippt = klippLinjeNara(pos, ll, halvM);
      const d = Math.min(...klippt.map((p) => Math.hypot((p.lon - pos.lon) * 111320 * Math.cos(pos.lat * Math.PI / 180), (p.lat - pos.lat) * 111320)));
      if (d < bastD) { bastD = d; bast = klippt; }
    }
    return bast ? { type: 'LineString', coordinates: bast.map(tillPos) } : null;
  }
  return g;
}

export function pulsData(puls: Puls | null | undefined, pos: LatLon | null) {
  // En linje klipps till sträckan närmast maskinen och behöver positionen; en yta eller punkt pulserar helt och behöver den inte (ⓘ-listans "flyg till ytan" utan GPS).
  const rak = !!puls && (puls.geometri.type === 'Polygon' || puls.geometri.type === 'MultiPolygon' || puls.geometri.type === 'Point' || puls.geometri.type === 'MultiPoint');
  const g = puls ? (pos ? pulsGeometri(puls.geometri, pos) : rak ? puls.geometri : null) : null;
  return {
    type: 'FeatureCollection' as const,
    features: puls && g ? [{ type: 'Feature' as const, properties: { id: puls.id, farg: puls.farg }, geometry: g as any }] : [],
  };
}

/** 0..1, mjuk fram och tillbaka (cosinus), en period = PULS_PERIOD_MS. Minskad rörelse: stilla på mitten. */
export function pulsFas(nuMs: number, minskadRorelse = false): number {
  if (minskadRorelse) return 0.5;
  return 0.5 - 0.5 * Math.cos((2 * Math.PI * (nuMs % PULS_PERIOD_MS)) / PULS_PERIOD_MS);
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Lagren (under ringlagren inte nödvändigt — ligger överst bland larmlagren). Prefixet `larm-` ligger i körvyns lager-whitelist. */
export function pulsLagerSpecar(): any[] {
  return [
    { id: 'larm-puls-fill', type: 'fill', source: PULS_KALLA, filter: ['any', ['==', ['geometry-type'], 'Polygon'], ['==', ['geometry-type'], 'MultiPolygon']],
      paint: { 'fill-color': ['get', 'farg'], 'fill-opacity': 0.1 } },
    { id: 'larm-puls-glod', type: 'line', source: PULS_KALLA, filter: ['!=', ['geometry-type'], 'Point'],
      paint: { 'line-color': ['get', 'farg'], 'line-width': 14, 'line-opacity': 0.3, 'line-blur': 6 }, layout: { 'line-cap': 'round', 'line-join': 'round' } },
    { id: 'larm-puls-punkt', type: 'circle', source: PULS_KALLA, filter: ['==', ['geometry-type'], 'Point'],
      paint: { 'circle-radius': 30, 'circle-color': ['get', 'farg'], 'circle-opacity': 0.2, 'circle-blur': 0.8, 'circle-pitch-alignment': 'viewport' } },
  ];
}

/** Ytterlägena per lager: [vid fas 0, vid fas 1]. EN tabell för `pulsPaint` (en fas) och `pulsMal` (ett ytterläge) så de aldrig kan skilja sig. */
export const PULS_YTTERLAGEN: Record<string, Record<string, [number, number]>> = {
  'larm-puls-fill': { 'fill-opacity': [0.06, 0.28] },
  'larm-puls-glod': { 'line-width': [10, 22], 'line-opacity': [0.2, 0.6] },
  'larm-puls-punkt': { 'circle-radius': [26, 44], 'circle-opacity': [0.12, 0.4] },
};

/** Paint per lager vid fas 0..1 (mjukt sken: opacitet och storlek andas). */
export function pulsPaint(fas: number): Record<string, Record<string, number>> {
  const ut: Record<string, Record<string, number>> = {};
  for (const [lager, egenskaper] of Object.entries(PULS_YTTERLAGEN)) {
    ut[lager] = {};
    for (const [k, [lo, hi]] of Object.entries(egenskaper)) ut[lager][k] = lerp(lo, hi, fas);
  }
  return ut;
}

/**
 * ANDNINGEN UTAN KLOCKA SOM SKRIVER TILL KARTAN VAR 100 ms. Kartans egna övergångar (`<egenskap>-transition`) gör jobbet: vid varje ytterläge sätts nästa ytterläge som mål med en
 * övergång som varar tills dess — två skrivningar per period (PULS_PERIOD_MS) i stället för tio per sekund, och inget som kan strypas när fönstret är dolt. Förloppet följer
 * samma period som `pulsFas` (0 → 1 → 0 på PULS_PERIOD_MS, mjukt i ändarna).
 *
 * Vid tiden `nuMs` är fasen på väg UPP (mot 1) under periodens första hälft och NER (mot 0) under den andra. `mot` är ytterläget och `ms` tiden dit.
 */
export interface PulsLeg { mot: 0 | 1; ms: number }
export function pulsLeg(nuMs: number): PulsLeg {
  const halv = PULS_PERIOD_MS / 2;
  const t = nuMs % PULS_PERIOD_MS;
  return t < halv ? { mot: 1, ms: Math.max(1, halv - t) } : { mot: 0, ms: Math.max(1, PULS_PERIOD_MS - t) };
}
