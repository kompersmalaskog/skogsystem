// @vitest-environment jsdom
// Kartans bas och lagersynlighet (steg 4F-1, flyttade ordagrant ur components/planering/PlannerKarna.tsx): båda hooks mot en fake-karta, så att det
// som golden i Chromium inte når (aborterad signering, rAF-throttle, skyddslagren i körvyn) ändå är bevisat.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';

const signera = vi.fn(async (v: string | null | undefined) => (v ? 'https://signerad/' + v : null));
vi.mock('@/lib/kartfiler', () => ({ signeraKartfil: (v: any) => signera(v) }));

import { useKartBasSynk } from './useKartBasSynk';
import { useKartLagerVisning } from './useKartLagerVisning';
import { LAGER_UTAN_RAD } from '../mapLayers';
import { KORVY_SKYDDSLAGER } from '../korvySkyddslager';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

type Lager = { id: string; layout: Record<string, any> };

function fakeKarta(ids: string[]) {
  const lager = new Map<string, Lager>(ids.map((id) => [id, { id, layout: {} }]));
  const lyssnare = new Map<string, Set<() => void>>();
  const kallor = new Map<string, any>();
  const k = {
    lager, kallor, lyssnare, anrop: [] as string[],
    getLayer: (id: string) => lager.get(id),
    getStyle: () => ({ layers: [...lager.values()].map((l) => ({ id: l.id })) }),
    setLayoutProperty: (id: string, p: string, v: any) => { const l = lager.get(id); if (!l) throw new Error('inget lager ' + id); l.layout[p] = v; k.anrop.push(`${id}:${p}:${v}`); },
    getSource: (id: string) => kallor.get(id),
    addSource: (id: string, s: any) => { kallor.set(id, { ...s, updateImage: vi.fn() }); k.anrop.push('addSource:' + id); },
    addLayer: (l: any, fore?: string) => { lager.set(l.id, { id: l.id, layout: {} }); k.anrop.push(`addLayer:${l.id}:fore=${fore ?? '-'}`); },
    on: (n: string, f: () => void) => { if (!lyssnare.has(n)) lyssnare.set(n, new Set()); lyssnare.get(n)!.add(f); },
    off: (n: string, f: () => void) => { lyssnare.get(n)?.delete(f); },
    skjut: (n: string) => { for (const f of [...(lyssnare.get(n) ?? [])]) f(); },
    vis: (id: string) => lager.get(id)?.layout.visibility,
  };
  return k;
}
type Karta = ReturnType<typeof fakeKarta>;
const ref = (k: Karta | null) => ({ current: k });

let roots: Root[] = [];
function montera<P, R = void>(hook: (p: P) => R, p0: P) {
  const el = document.createElement('div');
  const root = createRoot(el); roots.push(root);
  const h = { p: p0, ut: undefined as any };
  function Harness() { h.ut = hook(h.p); return null; }
  const rita = () => act(() => { root.render(<Harness />); });
  rita();
  return { byt: (d: Partial<P>) => { h.p = { ...h.p, ...d }; rita(); }, ut: () => h.ut as R, avmontera: () => act(() => root.unmount()) };
}

let rafKo: Array<() => void> = [];
beforeEach(() => {
  rafKo = [];
  vi.stubGlobal('requestAnimationFrame', (f: () => void) => { rafKo.push(f); return rafKo.length; });
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  signera.mockClear();
});
afterEach(() => { for (const r of roots) act(() => r.unmount()); roots = []; vi.unstubAllGlobals(); });
const tomRaf = () => { const k = rafKo; rafKo = []; act(() => { k.forEach((f) => f()); }); };
const flush = async () => { await act(async () => { await Promise.resolve(); await Promise.resolve(); }); };

describe('useKartBasSynk — kamerasynk', () => {
  const bas = (karta: Karta | null, d: any = {}) => ({ mapInstanceRef: ref(karta), mapLibreReady: true, mapType: 'satellite', valtObjekt: null, overlays: {}, ...d });

  it('lyssnar på move, throttlar till EN omrendering per animationsbild och lämnar tillbaka kartMoveRenderRef (standard: true)', () => {
    const karta = fakeKarta([]);
    const { ut } = montera(useKartBasSynk, bas(karta));
    expect(ut().kartMoveRenderRef.current).toBe(true);
    expect(karta.lyssnare.get('move')?.size).toBe(1);
    karta.skjut('move'); karta.skjut('move'); karta.skjut('move');
    expect(rafKo.length).toBe(1);                 // en per bildruta, inte tre
    tomRaf();
    karta.skjut('move');
    expect(rafKo.length).toBe(1);                 // ny bildruta, ny omrendering
  });

  it('kartMoveRenderRef = false: kartans rörelse väcker inte sidan (körvyn utan synligt SVG-innehåll)', () => {
    const karta = fakeKarta([]);
    const { ut } = montera(useKartBasSynk, bas(karta));
    ut().kartMoveRenderRef.current = false;
    karta.skjut('move'); karta.skjut('move');
    expect(rafKo.length).toBe(0);
  });

  it('avmontering tar bort lyssnaren och avbryter en väntande bildruta', () => {
    const karta = fakeKarta([]);
    const { avmontera } = montera(useKartBasSynk, bas(karta));
    karta.skjut('move');
    avmontera();
    expect(karta.lyssnare.get('move')?.size).toBe(0);
    expect((globalThis as any).cancelAnimationFrame).toHaveBeenCalled();
  });

  it('ingen karta: ingen lyssnare', () => {
    montera(useKartBasSynk, bas(null));
    expect(rafKo.length).toBe(0);
  });
});

describe('useKartBasSynk — bakgrundskarta', () => {
  const ids = ['osm-layer', 'satellite-layer', 'terrain-layer', 'lm-layer'];
  const bas = (karta: Karta | null, d: any = {}) => ({ mapInstanceRef: ref(karta), mapLibreReady: true, mapType: 'satellite', valtObjekt: null, overlays: {}, ...d });

  it('bara det valda lagret är synligt — ett byte tänder det nya och släcker det gamla', () => {
    const karta = fakeKarta(ids);
    const { byt } = montera(useKartBasSynk, bas(karta));
    expect(ids.map((i) => karta.vis(i))).toEqual(['none', 'visible', 'none', 'none']);
    byt({ mapType: 'osm' });
    expect(ids.map((i) => karta.vis(i))).toEqual(['visible', 'none', 'none', 'none']);
    byt({ mapType: 'terrain' });
    expect(ids.map((i) => karta.vis(i))).toEqual(['none', 'none', 'visible', 'none']);
    byt({ mapType: 'lantmateriet' });
    expect(ids.map((i) => karta.vis(i))).toEqual(['none', 'none', 'none', 'visible']);
  });

  it('ritad och mörk är inga rasterlager här: alla fyra släcks (Ritad ritas av useRitadKarta)', () => {
    const karta = fakeKarta(ids);
    montera(useKartBasSynk, bas(karta, { mapType: 'ritad' }));
    expect(ids.map((i) => karta.vis(i))).toEqual(['none', 'none', 'none', 'none']);
  });

  it('ett lager som saknas i kartan kastar inte', () => {
    const karta = fakeKarta(['osm-layer']);
    expect(() => montera(useKartBasSynk, bas(karta, { mapType: 'osm' }))).not.toThrow();
    expect(karta.vis('osm-layer')).toBe('visible');
  });

  it('inget görs förrän kartan är klar', () => {
    const karta = fakeKarta(ids);
    const { byt } = montera(useKartBasSynk, bas(karta, { mapLibreReady: false }));
    // bakgrundseffekten kör även innan klar (kartan finns), men Vidas bild väntar på mapLibreReady
    expect(signera).not.toHaveBeenCalled();
    byt({ mapLibreReady: true });
    expect(ids.map((i) => karta.vis(i))).toEqual(['none', 'visible', 'none', 'none']);
  });
});

describe('useKartBasSynk — ny karta', () => {
  it('bakgrunden sätts om när kartan blir klar efter att den saknades (mapLibreReady i beroendena)', () => {
    const ids = ['osm-layer', 'satellite-layer', 'terrain-layer', 'lm-layer'];
    const karta = fakeKarta(ids);
    const r: { current: Karta | null } = { current: null };
    const { byt } = montera(useKartBasSynk, { mapInstanceRef: r, mapLibreReady: false, mapType: 'osm', valtObjekt: null, overlays: {} });
    r.current = karta;
    byt({ mapLibreReady: true });
    expect(ids.map((i) => karta.vis(i))).toEqual(['visible', 'none', 'none', 'none']);
  });
});

describe('useKartBasSynk — Vidas kartbild', () => {
  const objekt = { kartbild_url: 'karta.jpg', kartbild_bounds: [[56.1, 14.1], [56.2, 14.3]] };
  const bas = (karta: Karta | null, d: any = {}) => ({ mapInstanceRef: ref(karta), mapLibreReady: true, mapType: 'satellite', valtObjekt: objekt, overlays: { vidaKartbild: true }, ...d });

  it('på + kartbild: signerar, skapar bildkällan med rätt hörn, lägger lagret före första zon-/linjelagret och tänder det', async () => {
    const karta = fakeKarta(['satellite-layer', 'zone-fill', 'line-x']);
    montera(useKartBasSynk, bas(karta));
    await flush();
    expect(signera).toHaveBeenCalledWith('karta.jpg');
    const src = karta.kallor.get('vida-overlay');
    expect(src.url).toBe('https://signerad/karta.jpg');
    expect(src.coordinates).toEqual([[14.1, 56.2], [14.3, 56.2], [14.3, 56.1], [14.1, 56.1]]);   // [west,north] [east,north] [east,south] [west,south]
    expect(karta.anrop).toContain('addLayer:vida-layer:fore=zone-fill');
    expect(karta.vis('vida-layer')).toBe('visible');
  });

  it('andra gången (bildkällan finns): uppdaterar bilden i stället för att skapa en ny källa', async () => {
    const karta = fakeKarta(['zone-fill']);
    const { byt } = montera(useKartBasSynk, bas(karta));
    await flush();
    const src = karta.kallor.get('vida-overlay');
    byt({ valtObjekt: { kartbild_url: 'annan.jpg', kartbild_bounds: objekt.kartbild_bounds } });
    expect(karta.vis('vida-layer')).toBe('none');          // den gamla göms direkt
    await flush();
    expect(src.updateImage).toHaveBeenCalledWith({ url: 'https://signerad/annan.jpg', coordinates: expect.any(Array) });
    expect(karta.anrop.filter((a) => a === 'addSource:vida-overlay').length).toBe(1);
    expect(karta.vis('vida-layer')).toBe('visible');
  });

  it('av (overlays.vidaKartbild falsk) eller utan kartbild: lagret göms, ingen signering', async () => {
    const karta = fakeKarta(['vida-layer']);
    karta.lager.get('vida-layer')!.layout.visibility = 'visible';
    const { byt } = montera(useKartBasSynk, bas(karta, { overlays: { vidaKartbild: false } }));
    expect(karta.vis('vida-layer')).toBe('none');
    byt({ overlays: { vidaKartbild: true }, valtObjekt: { kartbild_url: null, kartbild_bounds: null } });
    expect(karta.vis('vida-layer')).toBe('none');
    await flush();
    expect(signera).not.toHaveBeenCalled();
  });

  it('kan inte signeras: ingen källa och inget lager', async () => {
    signera.mockResolvedValueOnce(null);
    const karta = fakeKarta(['zone-fill']);
    montera(useKartBasSynk, bas(karta));
    await flush();
    expect(karta.kallor.has('vida-overlay')).toBe(false);
    expect(karta.lager.has('vida-layer')).toBe(false);
  });

  it('avmontering innan signeringen svarat: inget skapas (avbruten)', async () => {
    let klar: (v: string) => void = () => {};
    signera.mockImplementationOnce(() => new Promise<string | null>((r) => { klar = r as any; }));
    const karta = fakeKarta(['zone-fill']);
    const { avmontera } = montera(useKartBasSynk, bas(karta));
    avmontera();
    klar('https://sent');
    await flush();
    expect(karta.kallor.has('vida-overlay')).toBe(false);
  });
});

describe('useKartLagerVisning', () => {
  const wms = ['nyckelbiotoper', 'vattenskydd', 'natura2000', 'sks_markfuktighet', 'fastighetsgranser', 'wetlands'].map((i) => 'wms-layer-' + i);
  const ids = [...wms, 'hogar-hit', 'hogar-circle', 'hogar-cluster', 'grot-circle', 'grot-shadow'];
  const bas = (karta: Karta | null, d: any = {}) => ({
    mapInstanceRef: ref(karta), mapLibreReady: true, overlays: {} as Record<string, any>, lagerTick: 0, korvyActive: false,
    skyddSlackta: new Set<string>(), hogarPa: false, skotarKorvy: false, ...d,
  });

  it('WMS-lager följer overlays; fastighetsgranser rörs aldrig här; ett lager utan rad är aldrig tänt', () => {
    const karta = fakeKarta(ids);
    karta.lager.get('wms-layer-fastighetsgranser')!.layout.visibility = 'visible';
    expect(LAGER_UTAN_RAD.has('wetlands')).toBe(true);
    montera(useKartLagerVisning, bas(karta, { overlays: { nyckelbiotoper: true, natura2000: false, wetlands: true, fastighetsgranser: false } }));
    expect(karta.vis('wms-layer-nyckelbiotoper')).toBe('visible');
    expect(karta.vis('wms-layer-natura2000')).toBe('none');
    expect(karta.vis('wms-layer-wetlands')).toBe('none');                 // på i overlays men utan rad i menyn
    expect(karta.vis('wms-layer-fastighetsgranser')).toBe('visible');     // orörd
  });

  it('skyddslagren i körvyn följer förarens val (släckta) — utanför körvyn rörs de inte av valet', () => {
    expect(KORVY_SKYDDSLAGER.has('vattenskydd')).toBe(true);
    const karta = fakeKarta(ids);
    const { byt } = montera(useKartLagerVisning, bas(karta, { overlays: { vattenskydd: true } }));
    expect(karta.vis('wms-layer-vattenskydd')).toBe('visible');            // overlays styr utanför körvyn
    byt({ korvyActive: true, skyddSlackta: new Set(['vattenskydd']) });
    expect(karta.vis('wms-layer-vattenskydd')).toBe('none');               // släckt i körvyn
    byt({ skyddSlackta: new Set<string>() });
    expect(karta.vis('wms-layer-vattenskydd')).toBe('visible');            // tillbaka
  });

  it('lagerTick kör om effekterna (körvyns whitelist har kört)', () => {
    const karta = fakeKarta(ids);
    const { byt } = montera(useKartLagerVisning, bas(karta, { overlays: { nyckelbiotoper: true } }));
    karta.lager.get('wms-layer-nyckelbiotoper')!.layout.visibility = 'none';   // whitelisten släckte det
    byt({ lagerTick: 1 });
    expect(karta.vis('wms-layer-nyckelbiotoper')).toBe('visible');
  });

  it('högarna: träffytan följer hogarPa, tårtorna och klustren är ALLTID släckta', () => {
    const karta = fakeKarta(ids);
    const { byt } = montera(useKartLagerVisning, bas(karta, { hogarPa: true }));
    expect(karta.vis('hogar-hit')).toBe('visible');
    expect(karta.vis('hogar-circle')).toBe('none');
    expect(karta.vis('hogar-cluster')).toBe('none');
    byt({ hogarPa: false });
    expect(karta.vis('hogar-hit')).toBe('none');
  });

  it('GROT-högar följer overlays.grothogar', () => {
    const karta = fakeKarta(ids);
    const { byt } = montera(useKartLagerVisning, bas(karta, { overlays: { grothogar: true } }));
    expect(karta.vis('grot-circle')).toBe('visible');
    expect(karta.vis('grot-shadow')).toBe('visible');
    byt({ overlays: { grothogar: false } });
    expect(karta.vis('grot-circle')).toBe('none');
    expect(karta.vis('grot-shadow')).toBe('none');
  });

  it('ingen karta eller inte klar: inget görs', () => {
    const karta = fakeKarta(ids);
    montera(useKartLagerVisning, bas(karta, { mapLibreReady: false, overlays: { grothogar: true, nyckelbiotoper: true }, hogarPa: true }));
    expect(karta.anrop.length).toBe(0);
    expect(() => montera(useKartLagerVisning, bas(null))).not.toThrow();
  });
});
