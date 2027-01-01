// @vitest-environment jsdom
// Rita/Mät i körvyn och planeringen (steg 4J, flyttat ordagrant ur components/planering/PlannerKarna.tsx): figuren, mätlagret, klick- och korspekar-effekterna och "ett läge i taget".
// Sidan äger tillståndet; testet speglar det med riktiga useState (figur, measure*, measureGeo) mot en låtsaskarta och räknar sättarna för resten.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act, useRef, useState } from 'react';
import { useRitMatLage } from './useRitMatLage';
import { arTillatenIRitlage } from '../ritlageSparr';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let roots: Root[] = [];
afterEach(() => { for (const r of roots) { try { act(() => r.unmount()); } catch { /* */ } } roots = []; vi.useRealTimers(); });

function lattKarta(over: any = {}) {
  const lyss: { typ: string; fn: (e: any) => void }[] = [];
  const kalla = { setData: vi.fn() };
  const container = document.createElement('div');
  const dcz = { disable: vi.fn(), enable: vi.fn() };
  const m: any = {
    on: (typ: string, fn: any) => { lyss.push({ typ, fn }); }, off: (typ: string, fn: any) => { const i = lyss.findIndex((x) => x.typ === typ && x.fn === fn); if (i >= 0) lyss.splice(i, 1); },
    getSource: (id: string) => (id === 'measure-source' && !over.utanKalla ? kalla : undefined),
    project: (c: [number, number]) => ({ x: c[0] * 1000, y: c[1] * 1000 }),   // 1 grad = 1000 px: enkelt att placera ett tryck "nära" eller "långt från" en punkt
    doubleClickZoom: dcz, getCanvasContainer: () => container,
  };
  return { m, lyss, kalla, container, dcz };
}

type Sparat = { api: ReturnType<typeof useRitMatLage>; st: any };
function kor(start: { figur?: any; measureMode?: boolean; measureAreaMode?: boolean; locked?: any; geo?: [number, number][]; ready?: boolean; karta?: any; flaggor?: any } = {}) {
  const k = start.karta ?? lattKarta();
  const sat: Sparat = { api: null as any, st: null as any };
  const s = { setKorvyFollowPaused: vi.fn(), setMenuOpen: vi.fn(), setMenuHeight: vi.fn(), setActiveCategory: vi.fn(), cancelDrawing: vi.fn(), setSelectedSymbol: vi.fn(), setIsArrowMode: vi.fn(), setArrowType: vi.fn(), setOmradeRitning: vi.fn(), setKorLage: vi.fn(), setHogStreck: vi.fn(), setHogValt: vi.fn(), linjeStang: vi.fn() };
  const f = { isDrawMode: false, isZoneMode: false, currentDrawCoords: [] as any[], selectedSymbol: null as string | null, isArrowMode: false, omradeRitning: false, korLage: false, linjeAktiv: false, hogStreck: false, hogValt: null as any, ...(start.flaggor ?? {}) };
  const el = document.createElement('div'); const root = createRoot(el); roots.push(root);
  const C = () => {
    const [figur, setFigur] = useState<any>(start.figur ?? null);
    const [measureMode, setMeasureMode] = useState(start.measureMode ?? false);
    const [measureAreaMode, setMeasureAreaMode] = useState(start.measureAreaMode ?? false);
    const [measureLocked, setMeasureLocked] = useState<any>(start.locked ?? null);
    const [measureGeo, setMeasureGeo] = useState<[number, number][]>(start.geo ?? []);
    const mapRef = useRef<any>(k.m);
    sat.api = useRitMatLage({
      mapInstanceRef: mapRef, mapLibreReady: start.ready ?? true,
      figur, setFigur, measureMode, setMeasureMode, measureAreaMode, setMeasureAreaMode, measureLocked, setMeasureLocked, measureGeo, setMeasureGeo,
      setKorvyFollowPaused: s.setKorvyFollowPaused, setMenuOpen: s.setMenuOpen, setMenuHeight: s.setMenuHeight, setActiveCategory: s.setActiveCategory,
      isDrawMode: f.isDrawMode, isZoneMode: f.isZoneMode, currentDrawCoords: f.currentDrawCoords, cancelDrawing: s.cancelDrawing,
      selectedSymbol: f.selectedSymbol, setSelectedSymbol: s.setSelectedSymbol, isArrowMode: f.isArrowMode, setIsArrowMode: s.setIsArrowMode, setArrowType: s.setArrowType,
      omradeRitning: f.omradeRitning, setOmradeRitning: s.setOmradeRitning, korLage: f.korLage, setKorLage: s.setKorLage,
      linjeRed: { aktiv: f.linjeAktiv, stang: s.linjeStang }, hogStreck: f.hogStreck, setHogStreck: s.setHogStreck, hogValt: f.hogValt, setHogValt: s.setHogValt,
    });
    sat.st = { figur, measureMode, measureAreaMode, measureLocked, measureGeo };
    return null;
  };
  act(() => { root.render(<C />); });
  const klick = (lng: number, lat: number, px?: { x: number; y: number }) => act(() => { for (const l of k.lyss.filter((x: any) => x.typ === 'click')) l.fn({ lngLat: { lng, lat }, point: px ?? { x: lng * 1000, y: lat * 1000 } }); });
  return { k, sat, s, klick, a: <T,>(fn: () => T) => { let r: T; act(() => { r = fn(); }); return r!; } };
}

describe('useRitMatLage — start, avslut och läge i taget', () => {
  it('startaFigur(yta): figuren sätts, kartan står still, mätläget ytan, gamla punkter och lås rensas, menyn stängs', () => {
    const t = kor({ geo: [[1, 1]], locked: { yta: false } });
    t.a(() => t.sat.api.startaFigur(true));
    expect(t.sat.st.figur).toEqual({ yta: true });
    expect(t.s.setKorvyFollowPaused).toHaveBeenCalledWith(true);
    expect(t.sat.st.measureMode).toBe(false); expect(t.sat.st.measureAreaMode).toBe(true);
    expect(t.sat.st.measureGeo).toEqual([]); expect(t.sat.st.measureLocked).toBeNull();
    expect(t.k.kalla.setData).toHaveBeenCalledWith({ type: 'FeatureCollection', features: [] });
    expect(t.s.setMenuOpen).toHaveBeenCalledWith(false); expect(t.s.setMenuHeight).toHaveBeenCalledWith(0); expect(t.s.setActiveCategory).toHaveBeenCalledWith(null);
  });
  it('startaFigur(sträcka) sätter mät-läget, inte yta-läget', () => {
    const t = kor();
    t.a(() => t.sat.api.startaFigur(false));
    expect(t.sat.st.measureMode).toBe(true); expect(t.sat.st.measureAreaMode).toBe(false); expect(t.sat.st.figur).toEqual({ yta: false });
  });
  it('avslutaFigur stänger allt, rensar mätlagret och släpper kartan — ingenting sparas', () => {
    const t = kor({ figur: { yta: false }, measureMode: true, geo: [[1, 1], [2, 2]], locked: { yta: false } });
    t.a(() => t.sat.api.avslutaFigur());
    expect(t.sat.st).toMatchObject({ figur: null, measureMode: false, measureAreaMode: false, measureLocked: null, measureGeo: [] });
    expect(t.s.setKorvyFollowPaused).toHaveBeenCalledWith(false);
    expect(t.k.kalla.setData).toHaveBeenCalledWith({ type: 'FeatureCollection', features: [] });
  });
  it('lasMatning låser bara när punkterna räcker: 2 för en sträcka, 3 för en yta, och aldrig utan figur', () => {
    const a = kor({ figur: { yta: false }, measureMode: true, geo: [[1, 1]] });
    a.a(() => a.sat.api.lasMatning()); expect(a.sat.st.measureLocked).toBeNull();
    const b = kor({ figur: { yta: false }, measureMode: true, geo: [[1, 1], [2, 2]] });
    b.a(() => b.sat.api.lasMatning()); expect(b.sat.st.measureLocked).toEqual({ yta: false });
    const c = kor({ figur: { yta: true }, measureAreaMode: true, geo: [[1, 1], [2, 2]] });
    c.a(() => c.sat.api.lasMatning()); expect(c.sat.st.measureLocked).toBeNull();
    const d = kor({ figur: { yta: true }, measureAreaMode: true, geo: [[1, 1], [2, 2], [3, 3]] });
    d.a(() => d.sat.api.lasMatning()); expect(d.sat.st.measureLocked).toEqual({ yta: true });
    const e = kor({ geo: [[1, 1], [2, 2], [3, 3]] });
    e.a(() => e.sat.api.lasMatning()); expect(e.sat.st.measureLocked).toBeNull();
  });
  it('angraMatning öppnar en låst mätning och tar bort senaste punkten', () => {
    const t = kor({ figur: { yta: false }, measureMode: true, geo: [[1, 1], [2, 2], [3, 3]], locked: { yta: false } });
    t.a(() => t.sat.api.angraMatning());
    expect(t.sat.st.measureLocked).toBeNull(); expect(t.sat.st.measureGeo).toEqual([[1, 1], [2, 2]]);
  });
  it('avslutaPagaendeLage avslutar bara det som pågår', () => {
    const tomt = kor();
    tomt.a(() => tomt.sat.api.avslutaPagaendeLage());
    for (const f of Object.values(tomt.s)) expect(f).not.toHaveBeenCalled();
    const allt = kor({ figur: { yta: true }, measureAreaMode: true, flaggor: { isDrawMode: true, selectedSymbol: 'landing', isArrowMode: true, omradeRitning: true, korLage: true, linjeAktiv: true, hogStreck: true, hogValt: { id: 1 } } });
    allt.a(() => allt.sat.api.avslutaPagaendeLage());
    expect(allt.sat.st.figur).toBeNull();
    expect(allt.s.cancelDrawing).toHaveBeenCalledTimes(1); expect(allt.s.setSelectedSymbol).toHaveBeenCalledWith(null);
    expect(allt.s.setIsArrowMode).toHaveBeenCalledWith(false); expect(allt.s.setArrowType).toHaveBeenCalledWith(null);
    expect(allt.s.setOmradeRitning).toHaveBeenCalledWith(false); expect(allt.s.setKorLage).toHaveBeenCalledWith(false);
    expect(allt.s.linjeStang).toHaveBeenCalledTimes(1); expect(allt.s.setHogStreck).toHaveBeenCalledWith(false); expect(allt.s.setHogValt).toHaveBeenCalledWith(null);
  });
  it('avbryter ritningen också för zon-läge eller påbörjade punkter, men inte annars', () => {
    const z = kor({ flaggor: { isZoneMode: true } }); z.a(() => z.sat.api.avslutaPagaendeLage()); expect(z.s.cancelDrawing).toHaveBeenCalledTimes(1);
    const p = kor({ flaggor: { currentDrawCoords: [[1, 1]] } }); p.a(() => p.sat.api.avslutaPagaendeLage()); expect(p.s.cancelDrawing).toHaveBeenCalledTimes(1);
  });
});

describe('useRitMatLage — uppdateraMatlager', () => {
  it('linje för två punkter, polygon (sluten) för en yta med tre, och en punkt-feature per klick', () => {
    const t = kor();
    t.a(() => t.sat.api.uppdateraMatlager([[1, 1], [2, 2]], false));
    const l = t.k.kalla.setData.mock.calls.at(-1)![0].features;
    expect(l[0].geometry).toEqual({ type: 'LineString', coordinates: [[1, 1], [2, 2]] }); expect(l.filter((f: any) => f.geometry.type === 'Point')).toHaveLength(2);
    t.a(() => t.sat.api.uppdateraMatlager([[1, 1], [2, 2], [3, 1]], true));
    const y = t.k.kalla.setData.mock.calls.at(-1)![0].features;
    expect(y[0].geometry).toEqual({ type: 'Polygon', coordinates: [[[1, 1], [2, 2], [3, 1], [1, 1]]] }); expect(y).toHaveLength(4);
  });
  it('en yta med två punkter ritas som linje, en punkt ger bara punkten, och utan källa händer inget', () => {
    const t = kor();
    t.a(() => t.sat.api.uppdateraMatlager([[1, 1], [2, 2]], true));
    expect(t.k.kalla.setData.mock.calls.at(-1)![0].features[0].geometry.type).toBe('LineString');
    t.a(() => t.sat.api.uppdateraMatlager([[1, 1]], false));
    expect(t.k.kalla.setData.mock.calls.at(-1)![0].features.map((f: any) => f.geometry.type)).toEqual(['Point']);
    const u = kor({ karta: lattKarta({ utanKalla: true }) });
    expect(() => u.a(() => u.sat.api.uppdateraMatlager([[1, 1]], false))).not.toThrow();
  });
});

describe('useRitMatLage — klick-effekten', () => {
  it('registreras bara medan en mätning pågår, är olåst och kartan är redo', () => {
    expect(kor().k.lyss).toHaveLength(0);
    expect(kor({ measureMode: true, ready: false }).k.lyss).toHaveLength(0);
    expect(kor({ measureMode: true, locked: { yta: false } }).k.lyss).toHaveLength(0);
    expect(kor({ measureMode: true }).k.lyss.map((x: { typ: string }) => x.typ)).toEqual(['click']);
    expect(kor({ measureAreaMode: true }).k.lyss.map((x: { typ: string }) => x.typ)).toEqual(['click']);
  });
  it('lyssnaren är märkt för ritläget (ritlägesspärren släpper igenom den) och dubbeltrycks-zoomen stängs medan den ligger', () => {
    const t = kor({ measureMode: true });
    expect(arTillatenIRitlage(t.k.lyss[0].fn)).toBe(true);
    expect(t.k.dcz.disable).toHaveBeenCalledTimes(1);
  });
  it('ett tryck sätter en punkt [lng, lat]', () => {
    const t = kor({ figur: { yta: false }, measureMode: true });
    t.klick(14.5, 56.2); t.klick(14.9, 56.4);
    expect(t.sat.st.measureGeo).toEqual([[14.5, 56.2], [14.9, 56.4]]);
  });
  it('ett tryck utan lngLat ignoreras', () => {
    const t = kor({ measureMode: true });
    act(() => { t.k.lyss[0].fn({}); });
    expect(t.sat.st.measureGeo).toEqual([]);
  });
  it('yta: tryck på första punkten igen (≥ 3 punkter) stänger och låser ytan', () => {
    const t = kor({ figur: { yta: true }, measureAreaMode: true, geo: [[10, 10], [20, 10], [20, 20]] });
    t.klick(10.01, 10.01, { x: 10000 + 5, y: 10000 + 5 });   // inom 28 px från första punkten
    expect(t.sat.st.measureLocked).toEqual({ yta: true }); expect(t.sat.st.measureGeo).toHaveLength(3);
  });
  it('yta med två punkter: tryck vid första punkten sätter en ny punkt (kan inte stängas än)', () => {
    const t = kor({ figur: { yta: true }, measureAreaMode: true, geo: [[10, 10], [20, 10]] });
    t.klick(10, 10, { x: 10000 + 5, y: 10000 });
    expect(t.sat.st.measureLocked).toBeNull(); expect(t.sat.st.measureGeo).toHaveLength(3);
  });
  it('sträcka: tryck på första punkten stänger inget (bara ytor stängs så)', () => {
    const t = kor({ figur: { yta: false }, measureMode: true, geo: [[10, 10], [20, 10], [30, 10]] });
    t.klick(10, 10, { x: 10000, y: 10000 });
    expect(t.sat.st.measureLocked).toBeNull(); expect(t.sat.st.measureGeo).toHaveLength(4);
  });
  it('dubbeltryck på sista punkten (< 700 ms, ≥ 2 punkter) låser sträckan; ett enkeltryck sätter ingen ny punkt', () => {
    vi.useFakeTimers(); vi.setSystemTime(1_000_000);
    const t = kor({ figur: { yta: false }, measureMode: true, geo: [[10, 10], [20, 10]] });
    const px = { x: 20000 + 3, y: 10000 };
    t.klick(20, 10, px);
    expect(t.sat.st.measureGeo).toHaveLength(2); expect(t.sat.st.measureLocked).toBeNull();
    vi.setSystemTime(1_000_300);
    t.klick(20, 10, px);
    expect(t.sat.st.measureLocked).toEqual({ yta: false }); expect(t.sat.st.measureGeo).toHaveLength(2);
  });
  it('två tryck på sista punkten med mer än 700 ms emellan är två enkeltryck, inget lås', () => {
    vi.useFakeTimers(); vi.setSystemTime(1_000_000);
    const t = kor({ figur: { yta: false }, measureMode: true, geo: [[10, 10], [20, 10]] });
    const px = { x: 20000, y: 10000 };
    t.klick(20, 10, px); vi.setSystemTime(1_000_900); t.klick(20, 10, px);
    expect(t.sat.st.measureLocked).toBeNull();
  });
  it('dubbeltryck räknas inte om en annan punkt sattes emellan', () => {
    vi.useFakeTimers(); vi.setSystemTime(1_000_000);
    const t = kor({ figur: { yta: false }, measureMode: true, geo: [[10, 10], [20, 10]] });
    t.klick(20, 10, { x: 20000, y: 10000 });
    vi.setSystemTime(1_000_100); t.klick(40, 40);           // en ny punkt långt från de andra
    vi.setSystemTime(1_000_200); t.klick(40, 40, { x: 40000, y: 40000 });
    expect(t.sat.st.measureLocked).toBeNull();
  });
  it('en sträcka med bara en punkt går inte att låsa med dubbeltryck (kräver 2, yta 3)', () => {
    vi.useFakeTimers(); vi.setSystemTime(1_000_000);
    const t = kor({ figur: { yta: false }, measureMode: true, geo: [[10, 10]] });
    const px = { x: 10000, y: 10000 };
    t.klick(10, 10, px); vi.setSystemTime(1_000_200); t.klick(10, 10, px);
    expect(t.sat.st.measureLocked).toBeNull(); expect(t.sat.st.measureGeo).toHaveLength(1);
  });
  it('städas: lyssnaren tas bort och dubbeltrycks-zoomen sätts på igen när mätningen låses eller avslutas', () => {
    const t = kor({ figur: { yta: false }, measureMode: true, geo: [[10, 10], [20, 10]] });
    expect(t.k.lyss).toHaveLength(1);
    t.a(() => t.sat.api.lasMatning());
    expect(t.k.lyss).toHaveLength(0); expect(t.k.dcz.enable).toHaveBeenCalled();
  });
});

describe('useRitMatLage — korset', () => {
  it('klassen mat-kors ligger på kartans container medan man mäter och försvinner när mätningen låses', () => {
    const t = kor({ figur: { yta: false }, measureMode: true, geo: [[10, 10], [20, 10]] });
    expect(t.k.container.classList.contains('mat-kors')).toBe(true);
    t.a(() => t.sat.api.lasMatning());
    expect(t.k.container.classList.contains('mat-kors')).toBe(false);
  });
  it('inget kors utan mätning eller utan redo karta', () => {
    expect(kor().k.container.classList.contains('mat-kors')).toBe(false);
    expect(kor({ measureMode: true, ready: false }).k.container.classList.contains('mat-kors')).toBe(false);
  });
  it('avslutaFigur tar bort korset', () => {
    const t = kor({ figur: { yta: true }, measureAreaMode: true });
    expect(t.k.container.classList.contains('mat-kors')).toBe(true);
    t.a(() => t.sat.api.avslutaFigur());
    expect(t.k.container.classList.contains('mat-kors')).toBe(false);
  });
});
