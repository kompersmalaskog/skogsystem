// @vitest-environment jsdom
// Markerings-, linje- och zonsynken (steg 4F-4, flyttade ordagrant ur components/planering/PlannerKarna.tsx): alla sex hooks mot en fake-karta med källor,
// så att det golden i Chromium inte når (tomma källor utan origo, numreringens regler, GPS-fixar som skriver om markers-/trädkällan) ändå är bevisat.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { useLinjeSynk, useBasvagNumrering, useZonGransSynk, useMarkorSynk, usePilSynk, useTradKorUppSynk } from './useKartSynk';
import { skapaGpsLive } from '../gpsLive';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const KALLOR = ['lines-source', 'backvag-source', 'zones-source', 'zones-etikett-source', 'grans-source', 'yta-nr-source', 'markers-source', 'arrows-source', 'trad-source', 'korupp-source'];
function fakeKarta(saknas: string[] = []) {
  const kallor = new Map<string, { setData: ReturnType<typeof vi.fn> }>();
  for (const id of KALLOR) if (!saknas.includes(id)) kallor.set(id, { setData: vi.fn() });
  return { kallor, getSource: (id: string) => kallor.get(id), data: (id: string) => kallor.get(id)!.setData.mock.calls.at(-1)?.[0], antal: (id: string) => kallor.get(id)!.setData.mock.calls.length };
}
type Karta = ReturnType<typeof fakeKarta>;
const ref = (k: Karta | null) => ({ current: k });

let roots: Root[] = [];
function montera<P>(hook: (p: P) => unknown, p0: P) {
  const root = createRoot(document.createElement('div')); roots.push(root);
  const h = { p: p0 };
  function Harness() { hook(h.p); return null; }
  const rita = () => act(() => { root.render(<Harness />); });
  rita();
  return { byt: (d: Partial<P>) => { h.p = { ...h.p, ...d }; rita(); }, avmontera: () => act(() => root.unmount()) };
}
afterEach(() => { for (const r of roots) act(() => r.unmount()); roots = []; });

// svg-koordinat x/y → lat/lon: 1 enhet = 0,00001 grad, så förväntade koordinater går att läsa av.
const svgToLatLon = (x: number, y: number) => ({ lat: 56 + y * 1e-5, lon: 14 + x * 1e-5 });
const mitt = { lat: 56, lng: 14 };
const linje = (id: number, extra: any = {}) => ({ id, isLine: true, lineType: 'mainRoad', path: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 20, y: 10 }], ...extra });
const zon = (id: number, extra: any = {}) => ({ id, isZone: true, zoneType: 'wet', path: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }], ...extra });

describe('useLinjeSynk — lines-source och backvag-source', () => {
  const bas = (karta: Karta | null, d: any = {}) => ({
    mapInstanceRef: ref(karta), mapLibreReady: true, markers: [] as any[], mapCenter: mitt, visibleLines: {}, korvyActive: false, korVagar: [], vagSpokeFarg: new Map(),
    objektSaknarPosition: false, redigeraGransIdn: [] as string[], svgToLatLon, gps: skapaGpsLive(), ...d,
  });

  it('en feature per linje med lineType, id och koordinater [lon, lat]; färgen följer markeringen och riktar sig inte mot andra vägar', () => {
    const karta = fakeKarta();
    montera(useLinjeSynk, bas(karta, { markers: [linje(1, { farg: 'red' }), linje(2, { lineType: 'ditch' })] }));
    const d = karta.data('lines-source');
    expect(d.features).toHaveLength(2);
    expect(d.features[0].properties).toMatchObject({ lineType: 'mainRoad', id: 1, nearby: false, farg: 'red' });
    expect(d.features[0].geometry.coordinates[1]).toEqual([14 + 10e-5, 56]);
    expect(d.features[1].properties.lineType).toBe('ditch');
    expect(d.features[1].properties.farg).toBeUndefined();
  });

  it('en förslagsfärg (vägsymbol → färg) går före markeringens egen på en basväg, men aldrig på andra linjer', () => {
    const karta = fakeKarta();
    montera(useLinjeSynk, bas(karta, { markers: [linje(1, { farg: 'red' }), linje(2, { lineType: 'ditch' })], vagSpokeFarg: new Map([['1', 'yellow'], ['2', 'blue']]) }));
    const f = karta.data('lines-source').features;
    expect(f[0].properties.farg).toBe('yellow');
    expect(f[1].properties.farg).toBeUndefined();
  });

  it('färgen gäller bara basvägar: ett dike med färg i datan får ingen farg i källan', () => {
    const karta = fakeKarta();
    montera(useLinjeSynk, bas(karta, { markers: [linje(1, { lineType: 'ditch', farg: 'red' }), linje(2, { lineType: 'sideRoadRed', farg: 'blue' })] }));
    const f = karta.data('lines-source').features;
    expect(f[0].properties.farg).toBeUndefined();
    expect(f[1].properties.farg).toBeUndefined();
  });

  it('risa-sträckan på en basväg blir en egen feature (isRisa) ovanpå vägen', () => {
    const karta = fakeKarta();
    montera(useLinjeSynk, bas(karta, { markers: [linje(1, { risaPath: [{ x: 0, y: 0 }, { x: 5, y: 0 }] })] }));
    const f = karta.data('lines-source').features;
    expect(f).toHaveLength(2);
    expect(f[1].properties).toEqual({ isRisa: true, id: 1 });
  });

  it('linjer under redigering ritas inte, och linjer med en enda punkt ignoreras', () => {
    const karta = fakeKarta();
    montera(useLinjeSynk, bas(karta, { markers: [linje(1), linje(2), { id: 3, isLine: true, lineType: 'mainRoad', path: [{ x: 0, y: 0 }] }], redigeraGransIdn: ['2'] }));
    expect(karta.data('lines-source').features.map((f: any) => f.properties.id)).toEqual([1]);
  });

  it('inget origo: båda källorna töms (aldrig ritat på fel plats)', () => {
    const karta = fakeKarta();
    montera(useLinjeSynk, bas(karta, { markers: [linje(1)], objektSaknarPosition: true }));
    expect(karta.data('lines-source').features).toEqual([]);
    expect(karta.data('backvag-source').features).toEqual([]);
  });

  it('utanför körvyn räknas inget som nearby, även med position (det är körvyns urval)', () => {
    const karta = fakeKarta();
    const gps = skapaGpsLive(); gps.satt({ pos: { lat: 56.0001, lon: 14.0001 } });
    montera(useLinjeSynk, bas(karta, { markers: [linje(1)], korvyActive: false, gps }));
    expect(karta.data('lines-source').features[0].properties.nearby).toBe(false);
  });

  it('en backväg får sina dubbla tvärstreck i egen källa, och linjens egen feature rörs inte', () => {
    const karta = fakeKarta();
    montera(useLinjeSynk, bas(karta, { markers: [linje(1, { backvag: { ande: 'slut' } }), linje(2)] }));
    expect(karta.data('backvag-source').features).toHaveLength(1);
    expect(karta.data('lines-source').features).toHaveLength(2);
  });

  it('kartan inte redo, kartan saknas eller källan saknas: tyst, inget kastas', () => {
    const karta = fakeKarta(['lines-source']);
    expect(() => montera(useLinjeSynk, bas(karta, { markers: [linje(1)] }))).not.toThrow();
    expect(karta.antal('backvag-source')).toBe(0);
    const k2 = fakeKarta();
    montera(useLinjeSynk, bas(k2, { mapLibreReady: false, markers: [linje(1)] }));
    expect(k2.antal('lines-source')).toBe(0);
    expect(() => montera(useLinjeSynk, bas(null, { markers: [linje(1)] }))).not.toThrow();
  });

  it('skrivs om när markeringarna ändras men inte när ingenting ändrats', () => {
    const karta = fakeKarta();
    const markers = [linje(1)];
    const { byt } = montera(useLinjeSynk, bas(karta, { markers }));
    expect(karta.antal('lines-source')).toBe(1);
    byt({ markers });
    expect(karta.antal('lines-source')).toBe(1);
    byt({ markers: [...markers, linje(2)] });
    expect(karta.antal('lines-source')).toBe(2);
    expect(karta.data('lines-source').features).toHaveLength(2);
  });

  it('körvyn: bara linjer inom 200 m från maskinen får nearby (avståndet räknas live ur gps-butiken, källan skrivs om först när svaret ändras)', () => {
    const karta = fakeKarta();
    const gps = skapaGpsLive();
    montera(useLinjeSynk, bas(karta, { markers: [linje(1), linje(2, { path: [{ x: 5000, y: 5000 }, { x: 5010, y: 5000 }] })], korvyActive: true, gps }));
    expect(karta.data('lines-source').features.map((f: any) => f.properties.nearby)).toEqual([false, false]);   // ingen position än
    act(() => gps.satt({ pos: { lat: 56.0001, lon: 14.0001 } }));
    expect(karta.data('lines-source').features.map((f: any) => f.properties.nearby)).toEqual([true, false]);
  });
});

describe('useBasvagNumrering — stabila löpnummer', () => {
  const bas = (d: any = {}) => ({ markers: [] as any[], markersLoaded: true, valtObjekt: { id: 'o1' }, setMarkers: vi.fn(), saveMarkerToDb: vi.fn(), ...d });

  it('onumrerade basvägar får nummer efter det högsta befintliga, i id-ordning, och sparas en och en', () => {
    const p = bas({ markers: [linje(30, { nummer: 4 }), linje(20), linje(10), { id: 99, isLine: true, lineType: 'ditch', path: [] }] });
    montera(useBasvagNumrering, p);
    expect(p.saveMarkerToDb.mock.calls.map((c: any[]) => [c[0].id, c[0].nummer])).toEqual([[10, 5], [20, 6]]);
    const uppdaterad = p.setMarkers.mock.calls[0][0](p.markers);
    expect(uppdaterad.map((m: any) => m.nummer)).toEqual([4, 6, 5, undefined]);
  });

  it('redan numrerade rörs aldrig, och inget händer innan markeringarna är laddade eller utan objekt', () => {
    const a = bas({ markers: [linje(1, { nummer: 1 })] });
    montera(useBasvagNumrering, a);
    expect(a.setMarkers).not.toHaveBeenCalled();
    const b = bas({ markers: [linje(1)], markersLoaded: false });
    montera(useBasvagNumrering, b);
    expect(b.setMarkers).not.toHaveBeenCalled();
    const c = bas({ markers: [linje(1)], valtObjekt: null });
    montera(useBasvagNumrering, c);
    expect(c.saveMarkerToDb).not.toHaveBeenCalled();
  });

  it('en markering som redan fått nummer i minnet skrivs inte över av en sen setMarkers-uppdatering', () => {
    const p = bas({ markers: [linje(1)] });
    montera(useBasvagNumrering, p);
    const nu = [{ ...linje(1), nummer: 7 }];
    expect(p.setMarkers.mock.calls[0][0](nu)[0].nummer).toBe(7);
  });
});

describe('useZonGransSynk — zones-, grans- och yta-nr-source', () => {
  const numrering = (d: any = {}) => ({ visaZonNummer: true, visaBitNummer: true, visaGransNummer: true, zonNr: new Map<string, number>(), bitNr: new Map<string, number>(), gransNr: new Map<string, number>(), ...d });
  const bas = (karta: Karta | null, d: any = {}) => ({
    mapInstanceRef: ref(karta), mapLibreReady: true, markers: [] as any[], mapCenter: mitt, visibleZones: {}, objektSaknarPosition: false, objektNumrering: numrering(), redigeraGransIdn: [] as string[],
    svgToLatLon, zoneTypes: [{ id: 'wet', color: '#0a84ff' }], gallringFarg: () => '#grans', gallringKantFarg: () => '#kant', traktdelDelar: [] as any[], justeradeTraktdelar: new Set<string>(), ...d,
  });

  it('zon: stängd polygon, färg ur zoneType, nummer bara när numreringen visar det; okänd zoneType blir blå; gallring får trädslagets färger', () => {
    const karta = fakeKarta();
    montera(useZonGransSynk, bas(karta, {
      markers: [zon(1), zon(2, { zoneType: 'okand' }), zon(3, { zoneType: 'gallring', tradslag: 'gran' })],
      objektNumrering: numrering({ zonNr: new Map([['1', 8]]) }),
    }));
    const f = karta.data('zones-source').features;
    expect(f).toHaveLength(3);
    expect(f[0].geometry.coordinates[0]).toHaveLength(4);
    expect(f[0].geometry.coordinates[0][0]).toEqual(f[0].geometry.coordinates[0][3]);
    expect(f[0].properties).toMatchObject({ zoneType: 'wet', color: '#0a84ff', nr: 8 });
    expect(f[1].properties).toMatchObject({ color: '#3b82f6', nr: '' });
    expect(f[2].properties).toMatchObject({ color: '#grans', edgeColor: '#kant', tradslag: 'gran' });
    expect(karta.data('zones-etikett-source').type).toBe('FeatureCollection');
  });

  it('en zon utan nummerserie (ensam yta) får ingen siffra, och zoner med färre än tre punkter hoppas över', () => {
    const karta = fakeKarta();
    montera(useZonGransSynk, bas(karta, { markers: [zon(1), zon(2, { path: [{ x: 0, y: 0 }, { x: 1, y: 1 }] })], objektNumrering: numrering({ visaZonNummer: false, zonNr: new Map([['1', 3]]) }) }));
    const f = karta.data('zones-source').features;
    expect(f).toHaveLength(1);
    expect(f[0].properties.nr).toBe('');
  });

  it('grans-source: bara boundary-linjer med minst tre punkter, slutna, och inte de som redigeras', () => {
    const karta = fakeKarta();
    const g = (id: number, extra: any = {}) => linje(id, { lineType: 'boundary', ...extra });
    montera(useZonGransSynk, bas(karta, { markers: [g(1), g(2), linje(3), g(4, { path: [{ x: 0, y: 0 }, { x: 1, y: 1 }] })], redigeraGransIdn: ['2'] }));
    const f = karta.data('grans-source').features;
    expect(f.map((x: any) => x.properties.id)).toEqual([1]);
    const ring = f[0].geometry.coordinates[0];
    expect(ring[0]).toEqual(ring[ring.length - 1]);
  });

  it('yta-nr-source: en siffra per traktdel (ej justerade) och per boundary (ej redigerade), på delens respektive punktens mitt', () => {
    const karta = fakeKarta();
    const delar = [
      { partKey: 'a:0', ringLngLat: [[14, 56], [14.001, 56], [14.001, 56.001], [14, 56.001], [14, 56]] },
      { partKey: 'b:0', ringLngLat: [[14, 56], [14.001, 56], [14.001, 56.001], [14, 56.001], [14, 56]] },
    ];
    montera(useZonGransSynk, bas(karta, {
      traktdelDelar: delar, justeradeTraktdelar: new Set(['b:0']),
      markers: [linje(7, { lineType: 'boundary', path: [{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 20 }] }), linje(8, { lineType: 'boundary' })],
      redigeraGransIdn: ['8'],
      objektNumrering: numrering({ bitNr: new Map([['a:0', 1], ['b:0', 2]]), gransNr: new Map([['7', 3], ['8', 4]]) }),
    }));
    const f = karta.data('yta-nr-source').features;
    expect(f.map((x: any) => [x.properties.slag, x.properties.nr])).toEqual([['traktdel', '1'], ['boundary', '3']]);
    expect(f[0].properties.partKey).toBe('a:0');
    expect(f[1].properties.mid).toBe('7');
    expect(f[1].geometry.coordinates[0]).toBeCloseTo(14 + 13.333e-5, 6);
  });

  it('inga siffror när serien säger att ytan är ensam', () => {
    const karta = fakeKarta();
    montera(useZonGransSynk, bas(karta, { traktdelDelar: [{ partKey: 'a:0', ringLngLat: [[14, 56], [14.001, 56], [14, 56.001]] }], objektNumrering: numrering({ visaBitNummer: false, visaGransNummer: false, bitNr: new Map([['a:0', 1]]) }) }));
    expect(karta.data('yta-nr-source').features).toEqual([]);
  });

  it('en boundary får ingen siffra när serien säger nej, men en annan serie (traktdelar) påverkas inte', () => {
    const karta = fakeKarta();
    montera(useZonGransSynk, bas(karta, {
      traktdelDelar: [{ partKey: 'a:0', ringLngLat: [[14, 56], [14.001, 56], [14, 56.001]] }],
      markers: [linje(7, { lineType: 'boundary', path: [{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 20 }] })],
      objektNumrering: numrering({ visaGransNummer: false, bitNr: new Map([['a:0', 1]]), gransNr: new Map([['7', 3]]) }),
    }));
    expect(karta.data('yta-nr-source').features.map((x: any) => x.properties.slag)).toEqual(['traktdel']);
  });

  it('inget origo: alla fem källorna töms', () => {
    const karta = fakeKarta();
    montera(useZonGransSynk, bas(karta, { markers: [zon(1), linje(2, { lineType: 'boundary' })], objektSaknarPosition: true }));
    for (const id of ['zones-source', 'zones-etikett-source', 'grans-source', 'yta-nr-source']) expect(karta.data(id).features, id).toEqual([]);
  });
});

describe('useMarkorSynk — markers-source följer varje GPS-fix', () => {
  const sym = (id: number) => ({ id, isMarker: true, type: 'warning', x: 0, y: 0 });
  const bas = (karta: Karta | null, d: any = {}) => ({
    mapInstanceRef: ref(karta), mapLibreReady: true, markers: [sym(1), sym(2)] as any[], mapCenter: mitt, korvyActive: false, overlays: {}, objektSaknarPosition: false, svgToLatLon, gps: skapaGpsLive(),
    vagSpokeSymboler: new Set<string>(), viktigtNycklar: new Set<string>(), kommentarNycklar: new Set<string>(), kommentarNycklarText: '', viktigtNycklarText: '', klaraSymboler: new Set<string>(), dampaPa: false, ...d,
  });

  it('en feature per symbol; inget origo tömmer källan', () => {
    const karta = fakeKarta();
    montera(useMarkorSynk, bas(karta));
    expect(karta.data('markers-source').features).toHaveLength(2);
    const k2 = fakeKarta();
    montera(useMarkorSynk, bas(k2, { objektSaknarPosition: true }));
    expect(k2.data('markers-source').features).toEqual([]);
  });

  it('utanför körvyn skickas ingen position till symbolbygget: ingen distans och full opacitet även med en position', () => {
    const gps = skapaGpsLive(); gps.satt({ pos: { lat: 56.0001, lon: 14.0001 } });
    const karta = fakeKarta();
    montera(useMarkorSynk, bas(karta, { korvyActive: false, gps }));
    for (const f of karta.data('markers-source').features) { expect(f.properties.dist).toBeNull(); expect(f.properties.opacity).toBe(1); }
    const kv = fakeKarta();
    montera(useMarkorSynk, bas(kv, { korvyActive: true, gps }));
    expect(kv.data('markers-source').features[0].properties.dist).not.toBeNull();
  });

  it('varje GPS-fix skriver om källan (opacitet efter avstånd i körvyn)', () => {
    const gps = skapaGpsLive();
    const karta = fakeKarta();
    montera(useMarkorSynk, bas(karta, { korvyActive: true, gps }));
    const fore = karta.antal('markers-source');
    act(() => gps.satt({ pos: { lat: 56, lon: 14 } }));
    expect(karta.antal('markers-source')).toBe(fore + 1);
    act(() => gps.satt({ pos: { lat: 56.0001, lon: 14.0001 } }));
    expect(karta.antal('markers-source')).toBe(fore + 2);
  });

  it('kartan inte redo eller källan saknas: inget skrivs och inget kastas; ny markeringslista skriver om', () => {
    const k = fakeKarta();
    montera(useMarkorSynk, bas(k, { mapLibreReady: false }));
    expect(k.antal('markers-source')).toBe(0);
    expect(() => montera(useMarkorSynk, bas(fakeKarta(['markers-source'])))).not.toThrow();
    const k3 = fakeKarta();
    const { byt } = montera(useMarkorSynk, bas(k3));
    byt({ markers: [sym(1), sym(2), sym(3)] });
    expect(k3.data('markers-source').features).toHaveLength(3);
  });
});

describe('usePilSynk — arrows-source', () => {
  const pil = (id: number, extra: any = {}) => ({ id, isArrow: true, arrowType: 'drivedirection', x: 10, y: 20, rotation: 90, ...extra });
  const bas = (karta: Karta | null, d: any = {}) => ({ mapInstanceRef: ref(karta), mapLibreReady: true, markers: [] as any[], mapCenter: mitt, visibleLayers: { arrows: true }, objektSaknarPosition: false, svgToLatLon, ...d });

  it('gammal pil (x/y + rotation) och ny geo-pil (lng/lat + angle) hamnar rätt; fällträd och kör upp-pilar har egna källor och ritas inte här', () => {
    const karta = fakeKarta();
    montera(usePilSynk, bas(karta, { markers: [pil(1), pil(2, { x: undefined, y: undefined, lng: 15, lat: 57, angle: 45 }), pil(3, { arrowType: 'fellingtree' }), pil(4, { arrowType: 'koruppbacka' })] }));
    const f = karta.data('arrows-source').features;
    expect(f.map((x: any) => x.properties.id)).toEqual([1, 2]);
    expect(f[0].properties).toMatchObject({ arrowType: 'drivedirection', rotation: 90, opacity: 1 });
    expect(f[0].geometry.coordinates).toEqual([14 + 10e-5, 56 + 20e-5]);
    expect(f[1].properties.rotation).toBe(45);
    expect(f[1].geometry.coordinates).toEqual([15, 57]);
  });

  it('lagret Pilar av: tom källa; inget origo: tom källa', () => {
    const karta = fakeKarta();
    montera(usePilSynk, bas(karta, { markers: [pil(1)], visibleLayers: { arrows: false } }));
    expect(karta.data('arrows-source').features).toEqual([]);
    const k2 = fakeKarta();
    montera(usePilSynk, bas(k2, { markers: [pil(1)], objektSaknarPosition: true }));
    expect(k2.data('arrows-source').features).toEqual([]);
  });
});

describe('useTradKorUppSynk — trad-source och korupp-source (bara skördaren nära, aldrig skotaren)', () => {
  const trad = (id: number, lat: number, lon: number) => ({ id, isArrow: true, arrowType: 'fellingtree', lat, lng: lon, angle: 0 });
  const korupp = (id: number) => ({ id, isArrow: true, arrowType: 'koruppbacka', lng: 14, lat: 56, lng2: 14.0005, lat2: 56, skal: 'inget' });
  const bas = (karta: Karta | null, d: any = {}) => ({
    mapInstanceRef: ref(karta), mapLibreReady: true, markers: [] as any[], mapCenter: mitt, visibleLayers: { arrows: true }, objektSaknarPosition: false, korvyActive: false, skotarKorvy: false, svgToLatLon,
    gps: skapaGpsLive(), tradForslag: null as any, markerMenuOpen: null as any, korUppPilarRef: { current: [] as any[] }, tradRitadeRef: { current: [] as any[] }, ...d,
  });

  it('planeringen ser alla träd och kör upp-pilar; refarna fylls (kör upp: pilarna, träd: de ritade featuresen)', () => {
    const karta = fakeKarta(); const p = bas(karta, { markers: [trad(1, 56, 14), trad(2, 56.5, 14.5), korupp(3)] });
    montera(useTradKorUppSynk, p);
    expect(karta.data('trad-source').features).toHaveLength(2);
    expect(p.tradRitadeRef.current).toHaveLength(2);
    expect(p.korUppPilarRef.current).toHaveLength(1);
    expect(karta.data('korupp-source').features.length).toBeGreaterThan(0);
  });

  it('skördarens körvy: bara träd inom fällningscirkeln, och först när en position finns; skotaren ser inga träd men alla kör upp-pilar', () => {
    const gps = skapaGpsLive();
    const skordare = fakeKarta();
    montera(useTradKorUppSynk, bas(skordare, { markers: [trad(1, 56, 14), trad(2, 56.5, 14.5)], korvyActive: true, gps }));
    expect(skordare.data('trad-source').features).toHaveLength(0);                          // ingen position än
    act(() => gps.satt({ pos: { lat: 56.0001, lon: 14.0001 } }));
    expect(skordare.data('trad-source').features).toHaveLength(1);                          // bara det nära trädet
    const skotare = fakeKarta(); const g2 = skapaGpsLive(); g2.satt({ pos: { lat: 56.0001, lon: 14.0001 } });
    const p = bas(skotare, { markers: [trad(1, 56, 14), korupp(3)], korvyActive: true, skotarKorvy: true, gps: g2 });
    montera(useTradKorUppSynk, p);
    expect(skotare.data('trad-source').features).toHaveLength(0);
    expect(p.korUppPilarRef.current).toHaveLength(1);
  });

  it('trädet vars kort är öppet får den vita ringen (vald) i planeringen, men aldrig i körvyn', () => {
    const karta = fakeKarta();
    montera(useTradKorUppSynk, bas(karta, { markers: [trad(1, 56, 14), trad(2, 56, 14.0001)], markerMenuOpen: 2 }));
    expect(karta.data('trad-source').features.map((f: any) => f.properties.vald)).toEqual([false, true]);
  });

  it('i körvyn (skördaren) får inget träd ringen även när ett kort är öppet', () => {
    const gps = skapaGpsLive(); gps.satt({ pos: { lat: 56.0001, lon: 14.0001 } });
    const karta = fakeKarta();
    montera(useTradKorUppSynk, bas(karta, { markers: [trad(1, 56, 14), trad(2, 56, 14.0001)], markerMenuOpen: 2, korvyActive: true, gps }));
    const f = karta.data('trad-source').features;
    expect(f.length).toBeGreaterThan(0);
    expect(f.every((x: any) => x.properties.vald === false)).toBe(true);
  });

  it('kör upp-pilarnas närhet (nar) räknas bara i körvyn: planeringen ser dem alltid i full styrka, körvyn tonar bort de långt borta', () => {
    const gps = skapaGpsLive(); gps.satt({ pos: { lat: 56.5, lon: 14.5 } });
    const plan = fakeKarta();
    montera(useTradKorUppSynk, bas(plan, { markers: [korupp(3)], gps }));
    expect(plan.data('korupp-source').features.every((f: any) => f.properties.nar === 1)).toBe(true);
    const kv = fakeKarta();
    montera(useTradKorUppSynk, bas(kv, { markers: [korupp(3)], korvyActive: true, skotarKorvy: true, gps }));
    expect(kv.data('korupp-source').features.every((f: any) => f.properties.nar < 1)).toBe(true);
  });

  it('förslaget (gamla gröna pilar → träd) läggs till som spöken efter de riktiga', () => {
    const karta = fakeKarta();
    montera(useTradKorUppSynk, bas(karta, { markers: [trad(1, 56, 14)], tradForslag: { trad: [{ id: 5, lat: 56.1, lng: 14.1, angle: 10 }], pilIdn: [] } }));
    const f = karta.data('trad-source').features;
    expect(f).toHaveLength(2);
    expect(f[1].properties).toMatchObject({ id: 'forslag:5', forslag: true });
  });

  it('pilar av eller inget origo: båda källorna töms och kör upp-listan nollas', () => {
    for (const d of [{ visibleLayers: { arrows: false } }, { objektSaknarPosition: true }]) {
      const karta = fakeKarta(); const p = bas(karta, { markers: [trad(1, 56, 14), korupp(2)], korUppPilarRef: { current: [{ id: 'x' }] }, ...d });
      montera(useTradKorUppSynk, p);
      expect(karta.data('trad-source').features).toEqual([]);
      expect(karta.data('korupp-source').features).toEqual([]);
      expect(p.korUppPilarRef.current).toEqual([]);
    }
  });

  it('en GPS-fix skriver om källorna, och en saknad källa kastar inget', () => {
    const gps = skapaGpsLive(); const karta = fakeKarta();
    montera(useTradKorUppSynk, bas(karta, { markers: [trad(1, 56, 14)], korvyActive: true, gps }));
    const fore = karta.antal('trad-source');
    act(() => gps.satt({ pos: { lat: 56, lon: 14 } }));
    expect(karta.antal('trad-source')).toBe(fore + 1);
    expect(() => montera(useTradKorUppSynk, bas(fakeKarta(['korupp-source'])))).not.toThrow();
  });
});
