// @vitest-environment jsdom
// Körordningen på kartan (steg 4C, flyttat ordagrant ur components/planering/PlannerKarna.tsx): kor-source får siffror/pilar/"m kvar" för nu-vägen, klockan startar och städas med nu-vägen,
// och en väg blir grå (korKlar sparas) när maskinen kört den — aldrig i testläget. Tillstånd och refar ägs av sidan; testet speglar det med riktiga refs och en riktig GPS-butik.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act, useRef } from 'react';
import { useKorordningKarta } from './useKorordningKarta';
import { skapaGpsLive } from '../gpsLive';
import type { KorVag } from '../korordning';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let roots: Root[] = [];
afterEach(() => { for (const r of roots) { try { act(() => r.unmount()); } catch { /* */ } } roots = []; vi.useRealTimers(); });

// ~200 m lång väg rakt österut vid Brokamåla.
const LAT = 56.2985, LNG0 = 14.4768;
const grader = (m: number) => m / (111320 * Math.cos((LAT * Math.PI) / 180));
const vag = (id: string, ordning: number | null, over: Partial<KorVag> = {}): KorVag => ({ id, ordning, bak: false, klar: false, coords: [[LNG0, LAT], [LNG0 + grader(100), LAT], [LNG0 + grader(200), LAT]], ...over });

function lattKarta() {
  const kallor: Record<string, any> = { 'kor-source': { setData: vi.fn() }, 'kor-pil-source': { setData: vi.fn() } };
  const tillstand: any[] = [];
  const m: any = {
    getSource: (id: string) => kallor[id],
    setFeatureState: (f: any, s: any) => { tillstand.push([f.id, s]); }, removeFeatureState: vi.fn(),
  };
  return { m, kallor, tillstand };
}

function kor(over: any = {}) {
  const k = lattKarta();
  const gps = skapaGpsLive();
  const markersRef = { current: [{ id: 'a', lineType: 'mainRoad' }, { id: 'b', lineType: 'mainRoad' }] as any[] };
  const setMarkers = vi.fn((f: (p: any[]) => any[]) => { markersRef.current = f(markersRef.current); });
  const sparade: any[] = [];
  const st: any = { ready: true, korvy: true, vagar: [vag('a', 1), vag('b', 2)], saknar: false, test: false, ...over };
  const el = document.createElement('div'); const root = createRoot(el); roots.push(root);
  const C = () => {
    const mapRef = useRef<any>(st.map === undefined ? k.m : st.map);
    const testRef = useRef(st.test);
    useKorordningKarta({ mapInstanceRef: mapRef, mapLibreReady: st.ready, korvyActive: st.korvy, korVagar: st.vagar, objektSaknarPosition: st.saknar, gps, testlageAktivRef: testRef, markersRef, setMarkers, saveMarkerToDb: (m) => sparade.push(m) });
    return null;
  };
  const rita = () => act(() => { root.render(<C />); });
  rita();
  const fix = (metrar: number) => act(() => { gps.satt({ pos: { lat: LAT, lon: LNG0 + grader(metrar) }, fixAt: Date.now() }); });
  return { k, st, gps, markersRef, setMarkers, sparade, rita, fix, root };
}
const senasteData = (k: any) => k.kallor['kor-source'].setData.mock.calls.at(-1)?.[0];

describe('useKorordningKarta — kor-source', () => {
  it('körvyn: siffra på nästa väg och "m kvar" på nu-vägen skrivs till kor-source', () => {
    const { k } = kor();
    const d = senasteData(k);
    const slag = d.features.map((f: any) => f.properties.slag);
    expect(slag).toContain('siffra'); expect(slag).toContain('kvar');
    expect(d.features.filter((f: any) => f.properties.slag === 'pil')).toHaveLength(0);   // pilarna på nu-vägen glider i kor-pil-source
  });
  it('planeringen: fasta pilar och siffror, ingen "m kvar"', () => {
    const { k } = kor({ korvy: false });
    const slag = senasteData(k).features.map((f: any) => f.properties.slag);
    expect(slag).toContain('pil'); expect(slag).toContain('siffra'); expect(slag).not.toContain('kvar');
  });
  it('objekt utan position ger tom källa', () => {
    const { k } = kor({ saknar: true });
    expect(senasteData(k).features).toEqual([]);
  });
  it('samma innehåll skrivs inte om', () => {
    const { k, rita } = kor();
    const n = k.kallor['kor-source'].setData.mock.calls.length;
    rita(); rita();
    expect(k.kallor['kor-source'].setData.mock.calls.length).toBe(n);
  });
  it('ny lista med samma innehåll (ny array-identitet) skrivs inte om', () => {
    const { k, st, rita } = kor();
    const n = k.kallor['kor-source'].setData.mock.calls.length;
    st.vagar = [vag('a', 1), vag('b', 2)]; rita();
    expect(k.kallor['kor-source'].setData.mock.calls.length).toBe(n);
  });
  it('en ändrad ordning skriver om källan', () => {
    const { k, st, rita } = kor();
    const n = k.kallor['kor-source'].setData.mock.calls.length;
    st.vagar = [vag('a', 2), vag('b', 1)]; rita();
    expect(k.kallor['kor-source'].setData.mock.calls.length).toBeGreaterThan(n);
  });
  it('inget skrivs utan redo karta, utan karta eller utan källa', () => {
    for (const over of [{ ready: false }, { map: null }]) { const { k } = kor(over); expect(k.kallor['kor-source'].setData, JSON.stringify(over)).not.toHaveBeenCalled(); }
  });
  it('minskad rörelse: pilarna står fasta i kor-source även i körvyn', () => {
    const f = window.matchMedia; (window as any).matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} });
    try { const { k } = kor(); expect(senasteData(k).features.some((x: any) => x.properties.slag === 'pil')).toBe(true); } finally { (window as any).matchMedia = f; }
  });
});

describe('useKorordningKarta — klockan för de glidande pilarna', () => {
  it('startar för nu-vägen i körvyn, skriver pilarna en gång och städas vid unmount', () => {
    const { k, root } = kor();
    expect(k.kallor['kor-pil-source'].setData).toHaveBeenCalledTimes(1);
    expect(k.kallor['kor-pil-source'].setData.mock.calls[0][0].features.length).toBeGreaterThan(0);
    act(() => root.unmount());
    expect(k.kallor['kor-pil-source'].setData).toHaveBeenLastCalledWith({ type: 'FeatureCollection', features: [] });
  });
  it('startar inte i planeringen, utan position eller när alla vägar är körda', () => {
    for (const over of [{ korvy: false }, { saknar: true }, { vagar: [vag('a', 1, { klar: true })] }]) { const { k } = kor(over); expect(k.kallor['kor-pil-source'].setData, JSON.stringify(over)).not.toHaveBeenCalled(); }
  });
  it('klockan flyttar pilarna via feature-state, aldrig via ny data', () => {
    vi.useFakeTimers();
    const { k } = kor();
    const dataAnrop = k.kallor['kor-pil-source'].setData.mock.calls.length;
    const tillstand = k.tillstand.length;
    act(() => { vi.advanceTimersByTime(3000); });
    expect(k.tillstand.length).toBeGreaterThan(tillstand);
    expect(k.kallor['kor-pil-source'].setData.mock.calls.length).toBe(dataAnrop);
  });
  it('samma väg med ändrad riktning startar om klockan', () => {
    const { k, st, rita } = kor();
    const n = k.kallor['kor-pil-source'].setData.mock.calls.length;
    st.vagar = [vag('a', 1, { bak: true }), vag('b', 2)]; rita();
    expect(k.kallor['kor-pil-source'].setData.mock.calls.length).toBeGreaterThan(n);   // stopp (tom) + start med nya riktningen
  });
  it('byte av nu-väg startar om klockan', () => {
    const { k, st, rita } = kor();
    st.vagar = [vag('a', 1, { klar: true }), vag('b', 2)]; rita();
    expect(k.kallor['kor-pil-source'].setData.mock.calls.length).toBeGreaterThanOrEqual(3);   // start, stopp (tom), start
  });
});

describe('useKorordningKarta — vägen blir grå av sig själv', () => {
  it('maskinen kör hela nu-vägen: korKlar sparas på vägen, en gång', () => {
    const { markersRef, setMarkers, sparade, fix } = kor();
    for (let m = 0; m <= 200; m += 10) fix(m);
    expect(sparade).toHaveLength(1);
    expect(sparade[0].id).toBe('a');
    expect(typeof sparade[0].korKlar).toBe('string');
    expect(markersRef.current.find((x) => x.id === 'a').korKlar).toBeTruthy();
    expect(markersRef.current.find((x) => x.id === 'b').korKlar).toBeUndefined();
    expect(setMarkers).toHaveBeenCalledTimes(1);
  });
  it('glesa fixar (60 m isär) täcker sträckan mellan sig — förra fixen minns', () => {
    const { sparade, fix } = kor();
    for (const m of [0, 60, 120, 180, 200]) fix(m);
    expect(sparade).toHaveLength(1);
  });
  it('en väg som redan är nästan körd (kort) sparas inte utan att maskinen varit på den', () => {
    const kort = vag('a', 1, { coords: [[LNG0, LAT], [LNG0 + grader(8), LAT]] });
    const { sparade, fix } = kor({ vagar: [kort, vag('b', 2)] });
    fix(150);
    expect(sparade).toHaveLength(0);
  });
  it('när nu-vägen byts sparas den NYA vägens markering, med egen täckning', () => {
    const { st, rita, markersRef, sparade, fix } = kor();
    for (let m = 0; m <= 160; m += 10) fix(m);
    expect(sparade).toHaveLength(0);                           // 160 av 200 m räcker inte
    st.vagar = [vag('a', 1, { klar: true }), vag('b', 2)]; rita();
    fix(190); fix(200);                                        // b har samma form som a, men bara 190–200 m är täckt på b
    expect(sparade).toHaveLength(0);
    for (let m = 0; m <= 200; m += 10) fix(m);
    expect(sparade).toHaveLength(1);
    expect(sparade[0].id).toBe('b');
    expect(markersRef.current.find((x) => x.id === 'b').korKlar).toBeTruthy();
  });
  it('en halv väg räcker inte', () => {
    const { sparade, fix } = kor();
    for (let m = 0; m <= 90; m += 10) fix(m);
    expect(sparade).toHaveLength(0);
  });
  it('testläget sparar ingenting', () => {
    const { sparade, fix } = kor({ test: true });
    for (let m = 0; m <= 200; m += 10) fix(m);
    expect(sparade).toHaveLength(0);
  });
  it('utanför körvyn sparas ingenting', () => {
    const { sparade, fix } = kor({ korvy: false });
    for (let m = 0; m <= 200; m += 10) fix(m);
    expect(sparade).toHaveLength(0);
  });
  it('en redan körd väg skrivs inte över', () => {
    const { markersRef, sparade, fix } = kor();
    markersRef.current[0].korKlar = '2026-12-01T00:00:00Z';
    for (let m = 0; m <= 200; m += 10) fix(m);
    expect(sparade).toHaveLength(0);
  });
  it('utan position eller utan nu-väg händer inget', () => {
    const { sparade, gps } = kor({ vagar: [vag('a', 1, { klar: true })] });
    act(() => { gps.satt({ pos: { lat: LAT, lon: LNG0 }, fixAt: 1 }); });
    expect(sparade).toHaveLength(0);
  });
});
