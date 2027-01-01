// @vitest-environment jsdom
// Körvyns kartlager och synlighet (steg 3E-1, flyttade ordagrant ur components/planering/PlannerKarna.tsx): varje hook mot en fake-karta med lager, så att det
// som golden i Chromium inte når (körvyn kan inte stängas i samma karta via UI i maskinläget) ändå är bevisat: synlighet in/ut + restore, whitelist,
// skyddsdefer 500 ms, planspår, rollfärger, labels, terräng och maxPitch.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import {
  useKorvyIkonerOchWhitelist, useKorvySkyddDefer, usePlanSparLager, useKorvyLagerSynlighet, useKorvyEtiketter,
} from './useKorvyKartlager';
import { PLANSPAR_NYCKEL } from '../planSparLager';
import { BASVAG_SKEN_ID } from '../kartstil';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

type Lager = { id: string; layout: Record<string, any>; paint: Record<string, any> };

/** Minimal MapLibre-lik: lager med layout/paint, getStyle, terräng och maxPitch. */
function fakeKarta(ids: string[], extra: { demKalla?: boolean } = {}) {
  const lager = new Map<string, Lager>(ids.map((id) => [id, { id, layout: {}, paint: {} }]));
  const anrop: string[] = [];
  const k = {
    lager, anrop, terrain: null as any, maxPitch: null as number | null,
    getLayer: (id: string) => lager.get(id),
    getStyle: () => ({ layers: [...lager.values()].map((l) => ({ id: l.id })) }),
    getLayoutProperty: (id: string, p: string) => lager.get(id)?.layout[p],
    setLayoutProperty: (id: string, p: string, v: any) => { const l = lager.get(id); if (!l) throw new Error('inget lager ' + id); l.layout[p] = v; anrop.push(`layout:${id}:${p}`); },
    setPaintProperty: (id: string, p: string, v: any) => { const l = lager.get(id); if (!l) throw new Error('inget lager ' + id); l.paint[p] = v; anrop.push(`paint:${id}:${p}`); },
    moveLayer: vi.fn(),
    getSource: (id: string) => (extra.demKalla && id === 'terrain-dem' ? {} : undefined),
    setTerrain: (t: any) => { k.terrain = t; },
    setMaxPitch: (p: number) => { k.maxPitch = p; },
    vis: (id: string) => lager.get(id)?.layout.visibility,
  };
  return k;
}
type Karta = ReturnType<typeof fakeKarta>;

let roots: Root[] = [];
function montera<P>(hook: (p: P) => void, p0: P) {
  const el = document.createElement('div');
  const root = createRoot(el); roots.push(root);
  const h = { p: p0 };
  function Harness() { hook(h.p); return null; }
  const rita = () => act(() => { root.render(<Harness />); });
  rita();
  return { byt: (d: Partial<P>) => { h.p = { ...h.p, ...d }; rita(); } };
}
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { for (const r of roots) act(() => r.unmount()); roots = []; vi.useRealTimers(); });

const ref = (karta: Karta | null) => ({ current: karta });

describe('useKorvyIkonerOchWhitelist', () => {
  const ids = ['markers-layer', 'satellite-layer', 'lm-layer', 'osm-layer', 'terrain-layer', 'line-mainRoad-line', 'zone-fill', 'zone-outline-gallring', 'wms-layer-vattenskydd', 'wms-layer-kommun', 'wms-layer-fastighetsgranser', 'trakt-ragang-linje', 'hyttspar-egen-line', 'planspar-skordare-line', 'okand-lager'];
  const bas = (karta: Karta, d: any = {}) => ({ mapInstanceRef: ref(karta), mapLibreReady: true, korvyActive: false, skotarKorvy: false, korvyBasKarta: 'lantmateriet' as const, setLagerTick: vi.fn(), ...d });

  it('icon-size: körvy ger boosted uttryck, ur körvy tillbaka till bas — och inget görs utan karta/utan klar karta', () => {
    const karta = fakeKarta(ids);
    const { byt } = montera(useKorvyIkonerOchWhitelist, bas(karta));
    const baseSize = karta.lager.get('markers-layer')!.layout['icon-size'];
    expect(JSON.stringify(baseSize)).not.toContain('withinRadius');
    byt({ korvyActive: true });
    expect(JSON.stringify(karta.lager.get('markers-layer')!.layout['icon-size'])).toContain('withinRadius');
    byt({ korvyActive: false });
    expect(JSON.stringify(karta.lager.get('markers-layer')!.layout['icon-size'])).toBe(JSON.stringify(baseSize));
    const tom = fakeKarta([]); montera(useKorvyIkonerOchWhitelist, bas(tom, { mapLibreReady: false, korvyActive: true }));
    expect(tom.anrop).toEqual([]);
  });

  it('whitelist in: bara vald bas + prefix syns, WMS-skydd rörs inte, övriga WMS av, fastighetsgräns orörd; restore ut: exakt som förut', () => {
    const karta = fakeKarta(ids);
    for (const id of ids) karta.lager.get(id)!.layout.visibility = 'visible';
    const tick = vi.fn();
    const { byt } = montera(useKorvyIkonerOchWhitelist, bas(karta, { setLagerTick: tick }));
    expect(karta.vis('osm-layer')).toBe('visible');   // inte körvy än
    byt({ korvyActive: true });
    expect(karta.vis('lm-layer')).toBe('visible');           // vald bas
    expect(karta.vis('satellite-layer')).toBe('none');       // annan bas
    expect(karta.vis('osm-layer')).toBe('none');
    expect(karta.vis('line-mainRoad-line')).toBe('visible'); // prefix
    expect(karta.vis('hyttspar-egen-line')).toBe('visible');
    expect(karta.vis('okand-lager')).toBe('none');
    expect(karta.vis('wms-layer-vattenskydd')).toBe('visible');  // kurerat skydd: defer sköter det
    expect(karta.vis('wms-layer-kommun')).toBe('none');           // övrig WMS av
    expect(karta.vis('wms-layer-fastighetsgranser')).toBe('visible'); // lagret Fastighetsgränser äger sin synlighet
    expect(karta.vis('trakt-ragang-linje')).toBe('visible');
    expect(tick).toHaveBeenCalled();
    byt({ korvyActive: false });
    // allt tillbaka som det var — utom baslagren, där det valda kartlagret gäller (lantmateriet på, övriga baslager av)
    for (const id of ids) expect(karta.vis(id), id).toBe(['satellite-layer', 'osm-layer', 'terrain-layer'].includes(id) ? 'none' : 'visible');
  });

  it('en baskarte-växling i körvy re-sparar inte körvy-läget (guarden): utträde återställer till det som gällde före körvyn', () => {
    const karta = fakeKarta(ids);
    for (const id of ids) karta.lager.get(id)!.layout.visibility = 'visible';
    const { byt } = montera(useKorvyIkonerOchWhitelist, bas(karta, { korvyActive: true }));
    byt({ korvyBasKarta: 'osm' as const });
    expect(karta.vis('osm-layer')).toBe('visible'); expect(karta.vis('lm-layer')).toBe('none');
    byt({ korvyActive: false });
    // utträdet sätter det valda baslagret synligt och övriga baslager av (valet gäller), allt annat som före körvyn
    expect(karta.vis('osm-layer')).toBe('visible');
    expect(karta.vis('okand-lager')).toBe('visible');
    expect(karta.vis('line-mainRoad-line')).toBe('visible');
  });

  it('skotarkörvy: gallringszonens omkrets göms och fyllningen nollas för gallring; ut ur körvy återställs fyllningen', () => {
    const karta = fakeKarta(ids);
    const { byt } = montera(useKorvyIkonerOchWhitelist, bas(karta, { korvyActive: true, skotarKorvy: true }));
    expect(karta.vis('zone-outline-gallring')).toBe('none');
    expect(JSON.stringify(karta.lager.get('zone-fill')!.paint['fill-opacity'])).toContain('0,0.2');
    byt({ korvyActive: false });
    expect(JSON.stringify(karta.lager.get('zone-fill')!.paint['fill-opacity'])).toContain('0.75');
  });
});

describe('useKorvySkyddDefer', () => {
  const ids = ['wms-layer-vattenskydd', 'wms-layer-naturreservat', 'lm-skuggning-layer', 'sks-markfuktighet-layer'];
  it('tänder skyddslagren först efter 500 ms, bara de föraren inte släckt (refen läses då)', () => {
    const karta = fakeKarta(ids);
    const slackta = { current: new Set<string>(['naturreservat']) };
    montera(useKorvySkyddDefer, { mapInstanceRef: ref(karta), mapLibreReady: true, korvyActive: true, skyddSlacktaRef: slackta });
    expect(karta.vis('wms-layer-vattenskydd')).toBeUndefined();
    act(() => { vi.advanceTimersByTime(499); });
    expect(karta.vis('wms-layer-vattenskydd')).toBeUndefined();
    slackta.current = new Set(['naturreservat', 'vattenskydd']);   // valet ändrades under de 500 ms
    act(() => { vi.advanceTimersByTime(1); });
    expect(karta.vis('wms-layer-vattenskydd')).toBe('none');
    expect(karta.vis('wms-layer-naturreservat')).toBe('none');
  });
  it('stängd körvy innan 500 ms: timern städas, inget tänds', () => {
    const karta = fakeKarta(ids);
    const { byt } = montera(useKorvySkyddDefer, { mapInstanceRef: ref(karta), mapLibreReady: true, korvyActive: true, skyddSlacktaRef: { current: new Set<string>() } });
    byt({ korvyActive: false });
    act(() => { vi.advanceTimersByTime(1000); });
    expect(karta.vis('wms-layer-vattenskydd')).toBeUndefined();
  });
  it('utanför körvy tvingas körvy-WMS (lm-skuggning, sks-markfuktighet) av — också vid första monteringen', () => {
    const karta = fakeKarta(ids);
    karta.lager.get('lm-skuggning-layer')!.layout.visibility = 'visible';
    karta.lager.get('sks-markfuktighet-layer')!.layout.visibility = 'visible';
    montera(useKorvySkyddDefer, { mapInstanceRef: ref(karta), mapLibreReady: true, korvyActive: false, skyddSlacktaRef: { current: new Set<string>() } });
    expect(karta.vis('lm-skuggning-layer')).toBe('none'); expect(karta.vis('sks-markfuktighet-layer')).toBe('none');
  });
  it('i körvy lämnas körvy-WMS orörd', () => {
    const karta = fakeKarta(ids);
    karta.lager.get('lm-skuggning-layer')!.layout.visibility = 'visible';
    montera(useKorvySkyddDefer, { mapInstanceRef: ref(karta), mapLibreReady: true, korvyActive: true, skyddSlacktaRef: { current: new Set<string>() } });
    expect(karta.vis('lm-skuggning-layer')).toBe('visible');
  });
});

describe('usePlanSparLager', () => {
  const ids = ['planspar-skordare-casing', 'planspar-skordare-line', 'planspar-skotare-casing', 'planspar-skotare-line', 'planspar-skordare-mitt', 'hyttspar-egen-line', 'hyttspar-egen-casing', 'hyttspar-egen-mitt', 'hyttspar-andras-line', 'hyttspar-hist-line'];
  const bas = (karta: Karta, d: any = {}) => ({ mapInstanceRef: ref(karta), mapLibreReady: true, korvyActive: false, skotarKorvy: false, valtObjekt: { id: 'o1' }, overlays: {}, hyttRoll: 'skordare', andrasRoll: 'skotare', korspTjEff: null, ...d });

  it('planspår syns med valt objekt utanför körvy, släcks i körvy, utan objekt, och av uttryckligt false per roll', () => {
    const karta = fakeKarta(ids);
    const { byt } = montera(usePlanSparLager, bas(karta));
    expect(karta.vis('planspar-skordare-line')).toBe('visible'); expect(karta.vis('planspar-skotare-casing')).toBe('visible');
    expect(karta.vis('planspar-skordare-mitt')).toBe('visible');
    byt({ overlays: { [PLANSPAR_NYCKEL.skotare]: false } });
    expect(karta.vis('planspar-skotare-line')).toBe('none'); expect(karta.vis('planspar-skordare-line')).toBe('visible');
    expect(karta.vis('planspar-skordare-mitt')).toBe('none');   // mittlinjen kräver båda
    byt({ overlays: {}, korvyActive: true });
    expect(karta.vis('planspar-skordare-line')).toBe('none');
    byt({ korvyActive: false, valtObjekt: null });
    expect(karta.vis('planspar-skordare-line')).toBe('none');
  });

  it('rollfärgerna sätts på egen/hist/andras (färg, bredd, opacitet, kant) och mittlinjens bredd — inte utan roll', () => {
    const karta = fakeKarta(ids);
    montera(usePlanSparLager, bas(karta));
    for (const namn of ['hyttspar-egen', 'hyttspar-hist']) {
      const l = karta.lager.get(`${namn}-line`)!.paint;
      expect(l['line-color']).toBeTruthy(); expect(l['line-width']).toBeTruthy(); expect(l['line-opacity']).toBeDefined();
    }
    expect(karta.lager.get('hyttspar-andras-line')!.paint['line-color']).toBeTruthy();
    expect(karta.lager.get('hyttspar-egen-casing')!.paint['line-color']).toBeTruthy();
    expect(karta.lager.get('hyttspar-egen-mitt')!.paint['line-width']).toBeTruthy();
    const tomKarta = fakeKarta(ids);
    montera(usePlanSparLager, bas(tomKarta, { hyttRoll: null, andrasRoll: null }));
    expect(tomKarta.lager.get('hyttspar-egen-line')!.paint['line-color']).toBeUndefined();
    expect(tomKarta.lager.get('hyttspar-egen-mitt')!.paint['line-width']).toBeTruthy();   // mittlinjen sätts alltid
  });
});

describe('useKorvyLagerSynlighet', () => {
  const ids = ['hyttspar-egen-casing', 'hyttspar-egen-line', 'hyttspar-hist-casing', 'hyttspar-hist-line', 'hyttspar-andras-casing', 'hyttspar-andras-line', 'hyttspar-egen-mitt', 'hyttspar-hist-mitt', 'hyttspar-andras-mitt', 'maskin-symbol', 'bg-korvy', 'hillshade-korvy', 'gps-cone-fill', 'maskin-halo', 'maskin-ring', 'markers-layer', 'line-mainRoad-line', BASVAG_SKEN_ID];
  const bas = (karta: Karta, d: any = {}) => ({ mapInstanceRef: ref(karta), mapLibreReady: true, korvyActive: true, skotarKorvy: false, korvyBasKarta: 'lantmateriet' as const, overlays: { mittSpar: true, andrasSpar: true }, ...d });

  it('spårtoggles: mitt/andras styr sina lager, mittlinjen kräver båda, utanför körvy allt av', () => {
    const karta = fakeKarta(ids);
    const { byt } = montera(useKorvyLagerSynlighet, bas(karta));
    expect(karta.vis('hyttspar-egen-line')).toBe('visible'); expect(karta.vis('hyttspar-andras-line')).toBe('visible'); expect(karta.vis('hyttspar-egen-mitt')).toBe('visible');
    byt({ overlays: { mittSpar: true, andrasSpar: false } });
    expect(karta.vis('hyttspar-andras-line')).toBe('none'); expect(karta.vis('hyttspar-egen-mitt')).toBe('none'); expect(karta.vis('hyttspar-hist-casing')).toBe('visible');
    byt({ overlays: { mittSpar: false, andrasSpar: true } });
    expect(karta.vis('hyttspar-egen-line')).toBe('none'); expect(karta.vis('hyttspar-andras-line')).toBe('visible');
    byt({ overlays: { mittSpar: true, andrasSpar: true }, korvyActive: false });
    for (const id of ['hyttspar-egen-line', 'hyttspar-andras-line', 'hyttspar-egen-mitt']) expect(karta.vis(id), id).toBe('none');
  });

  it('körvy: immersion-lagren (sken, maskin-symbol, bg, hillshade) tänds/släcks, maskinens gamla delar tänds aldrig, markers alignment viewport; unmount återställer', () => {
    const karta = fakeKarta(ids);
    for (const id of ['gps-cone-fill', 'maskin-halo', 'maskin-ring']) karta.lager.get(id)!.layout.visibility = 'visible';
    const { byt } = montera(useKorvyLagerSynlighet, bas(karta));
    for (const id of [BASVAG_SKEN_ID, 'maskin-symbol', 'bg-korvy', 'hillshade-korvy']) expect(karta.vis(id), id).toBe('visible');
    for (const id of ['gps-cone-fill', 'maskin-halo', 'maskin-ring']) expect(karta.vis(id), id).toBe('none');
    expect(karta.lager.get('markers-layer')!.layout['icon-pitch-alignment']).toBe('viewport');
    expect(karta.lager.get('markers-layer')!.layout['icon-rotation-alignment']).toBe('viewport');
    byt({ korvyActive: false });
    for (const id of [BASVAG_SKEN_ID, 'maskin-symbol', 'bg-korvy', 'hillshade-korvy']) expect(karta.vis(id), id).toBe('none');
  });

  it('terräng exaggeration 1.0 + maxPitch 60 bara när det finns terräng-källa/metod; skenet flyttas under första väglagret', () => {
    const karta = fakeKarta(ids, { demKalla: true });
    montera(useKorvyLagerSynlighet, bas(karta));
    expect(karta.terrain).toEqual({ source: 'terrain-dem', exaggeration: 1.0 });
    expect(karta.maxPitch).toBe(60);
    expect(karta.moveLayer).toHaveBeenCalledWith(BASVAG_SKEN_ID, 'line-mainRoad-line');
    const utanDem = fakeKarta(ids);
    montera(useKorvyLagerSynlighet, bas(utanDem));
    expect(utanDem.terrain).toBeNull(); expect(utanDem.maxPitch).toBe(60);
  });
});

describe('useKorvyEtiketter', () => {
  it('körvy-labels och linjeemfas syns bara i körvy; saknade lager tål', () => {
    const karta = fakeKarta(['markers-korvy-label', 'lines-korvy-emphasis']);
    const { byt } = montera(useKorvyEtiketter, { mapInstanceRef: ref(karta), mapLibreReady: true, korvyActive: false });
    expect(karta.vis('markers-korvy-label')).toBe('none'); expect(karta.vis('lines-korvy-emphasis')).toBe('none');
    byt({ korvyActive: true });
    expect(karta.vis('markers-korvy-label')).toBe('visible'); expect(karta.vis('lines-korvy-emphasis')).toBe('visible');
    const tom = fakeKarta([]);
    expect(() => montera(useKorvyEtiketter, { mapInstanceRef: ref(tom), mapLibreReady: true, korvyActive: true })).not.toThrow();
  });
});
