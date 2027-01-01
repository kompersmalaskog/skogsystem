// @vitest-environment jsdom
// Produktionshögarnas hook (steg 4F-3, flyttad ordagrant ur components/planering/PlannerKarna.tsx): det golden i Chromium inte når — alla grenar i klickhanterarna, GROT-popupen,
// pulsringarna, hämtning + klustring (klient och RPC), uttagsavdraget, realtime, kvar att köra, sista uttaget och Ångra.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act, useState } from 'react';

// --- Supabase: en tabellstyrd fake. Varje kedja registrerar tabell, kolumner, filter och slutar i ett svar ur `svar`.
type Anrop = { tabell: string; cols?: string; opts?: any; filter: Array<[string, ...any[]]>; delete?: boolean };
const anrop: Anrop[] = [];
const rpcAnrop: Array<[string, any]> = [];
let svar: (a: Anrop) => any = () => ({ data: [], error: null });
let rpcSvar: (id: string) => any = () => ({ data: [], error: null });
const kanaler: any[] = [];
const bygg = (tabell: string): any => {
  const a: Anrop = { tabell, filter: [] };
  anrop.push(a);
  const b: any = {};
  for (const m of ['in', 'not', 'order', 'range', 'eq', 'limit', 'neq']) b[m] = (...x: any[]) => { a.filter.push([m, ...x]); return b; };
  b.select = (cols?: string, opts?: any) => { a.cols = a.cols ?? cols; a.opts = a.opts ?? opts; return b; };
  b.delete = () => { a.delete = true; return b; };
  b.then = (ok: any, nej: any) => Promise.resolve(svar(a)).then(ok, nej);
  return b;
};
const H = vi.hoisted(() => ({ sb: null as any }));
const supabaseFake = {
  from: (t: string) => bygg(t),
  rpc: (namn: string, arg: any) => { rpcAnrop.push([namn, arg]); return Promise.resolve(rpcSvar(arg.p_objekt_id)); },
  channel: (namn: string) => {
    const k: any = { namn, handlare: [] as any[], subscribe: vi.fn(() => k) };
    k.on = (_t: string, cfg: any, fn: any) => { k.handlare.push({ cfg, fn }); return k; };
    kanaler.push(k);
    return k;
  },
  removeChannel: vi.fn(),
};
H.sb = supabaseFake;
vi.mock('@/lib/supabase', () => ({ supabase: new Proxy({}, { get: (_t, k) => H.sb?.[k as string] }) }));
vi.mock('../objektNummer', async (orig) => ({ ...(await orig<any>()), hamtaAltNummer: vi.fn(async () => altNr.map((a) => (typeof a === 'string' ? { nummer: a, maskin_id: a.startsWith('k') ? 'R64428' : null } : a))) }));
let altNr: string[] = [];
let kategori: string | null = 'punkt';
vi.mock('../karta/klickKarta', () => ({ vinnandeKategoriForKarta: () => kategori }));
vi.mock('../karta/hogTarta', () => ({ ritaHogTarta: () => ({ data: new Uint8ClampedArray(4) }) }));

import { useProduktionshogar } from './useProduktionshogar';
import { TRAD_LAGER } from '../fallTrad';
import { KORUPP_TRAFF_LAGER } from '../korUpp';
import { KARTA_BLANDAT, HOG_TRADSLAG_FARG } from '../tradslag';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

// --- Karta
function fakeKarta(lager: string[] = ['hogar-hit', 'hogar-circle', 'hogar-cluster', 'grot-circle', 'hogar-pulse', 'hogar-selected-ring']) {
  const lyssnare: Array<{ ev: string; lager?: string | any[]; fn: any }> = [];
  const kallor = new Map<string, any>();
  for (const id of ['hogar-source', 'grot-source', 'hogar-selected-source', 'pulse-source']) {
    const s: any = { data: null, setData: vi.fn((d: any) => { s.data = d; }), getClusterExpansionZoom: vi.fn((_id: number, cb: any) => cb(null, 14)) };
    kallor.set(id, s);
  }
  const bilder = new Map<string, any>();
  const paint: Array<[string, string, any]> = [];
  const lagerSet = new Set(lager);
  const m: any = {
    lyssnare, kallor, bilder, paint,
    on: (ev: string, a: any, b?: any) => { lyssnare.push(typeof a === 'string' || Array.isArray(a) ? { ev, lager: a, fn: b } : { ev, fn: a }); },
    off: vi.fn((ev: string, a: any, b?: any) => {
      const fn = typeof a === 'string' || Array.isArray(a) ? b : a;
      const i = lyssnare.findIndex((l) => l.ev === ev && l.fn === fn);
      if (i >= 0) lyssnare.splice(i, 1);
    }),
    getSource: (id: string) => kallor.get(id),
    getLayer: (id: string) => (lagerSet.has(id) ? { id } : undefined),
    getCanvas: () => ({ style: {} as any }),
    queryRenderedFeatures: vi.fn((): any[] => []),
    hasImage: (id: string) => bilder.has(id), addImage: vi.fn((id: string, d: any) => { bilder.set(id, d); }), removeImage: vi.fn((id: string) => { bilder.delete(id); }),
    setPaintProperty: vi.fn((id: string, p: string, v: any) => { paint.push([id, p, v]); }),
    easeTo: vi.fn(), project: (c: number[]) => ({ x: c[0], y: c[1] }),
    ta: (ev: string, lager?: string) => lyssnare.filter((l) => l.ev === ev && (lager === undefined ? l.lager === undefined : (Array.isArray(l.lager) ? l.lager.includes(lager) || lager === 'TRAD' : l.lager === lager))).map((l) => l.fn),
  };
  return m;
}
type Karta = ReturnType<typeof fakeKarta>;

const reff = <T,>(v: T) => ({ current: v });
type Std = ReturnType<typeof stdProps>;
function stdProps(over: Partial<any> = {}) {
  return {
    mapLibreReady: true, valtObjekt: { id: 'obj-1', vo_nummer: '11294291' }, overlays: {} as Record<string, any>, hogarPa: true, hogarReload: 0, skotningReload: 0,
    valdHog: null as any, sistaUttag: null as any, selectedHogarIdx: new Set<number>(),
    refs: {
      hogarFeaturesRef: reff<any[]>([]), grotFeaturesRef: reff<any[]>([]), generatePieIconRef: reff<any>(null), pulseFrameRef: reff<number>(0), featureClickedRef: reff(false),
      hogKortRef: reff<(c: [number, number]) => boolean>(() => false), markersRef: reff<any[]>([]), korvyActiveRef: reff(false), skotningDrawingRef: reff(false),
      omradeRitningRef: reff(false), hornEditActiveRef: reff(false), korvyFigurAktivRef: reff(false), selectedSymbolRef: reff<any>(null), plusRadOppenRef: reff(false), stickvagOversiktRef: reff(false),
    },
    ...over,
  };
}

let roots: Root[] = [];
function montera(karta: Karta | null, p0: Std) {
  const el = document.createElement('div');
  const root = createRoot(el); roots.push(root);
  const spioner: Record<string, any> = {};
  const ut: any = { p: p0, ret: null, rop: new Proxy(spioner, { get: (t, k: string) => (t[k] = t[k] ?? vi.fn()) }), set: null as any };
  const sp = (n: string) => ut.rop[n];
  const mapInstanceRef = reff<any>(karta);
  function Harness() {
    const [valdHog, setValdHog] = useState<any>(ut.p.valdHog);
    const [sel, setSel] = useState<Set<number>>(ut.p.selectedHogarIdx);
    const [sista, setSista] = useState<any>(ut.p.sistaUttag);
    const [hogarReload, setHogarReload] = useState(ut.p.hogarReload);
    const [skotningReload, setSkotningReload] = useState(ut.p.skotningReload);
    const setValdHogSpion = (v: any) => { sp('setValdHog')(v); setValdHog(v); };
    const setSistaSpion = (v: any) => { sp('setSistaUttag')(v); setSista(v); };
    ut.tillstand = { valdHog, sel, sista, hogarReload, skotningReload };
    ut.api = { setHogarReload, setSkotningReload, setSel };   // de RIKTIGA tillståndssättarna (rop.* är bara spioner)
    mapInstanceRef.current = karta;
    ut.ret = useProduktionshogar({
      mapInstanceRef, mapLibreReady: ut.p.mapLibreReady && !!karta, valtObjekt: ut.p.valtObjekt, overlays: ut.p.overlays, hogarPa: ut.p.hogarPa,
      hogarReload, setHogarReload: (f: any) => { sp('setHogarReload')(f); setHogarReload(f); }, setHogarVersion: sp('setHogarVersion'),
      skotningReload, setSkotningReload: (f: any) => { sp('setSkotningReload')(f); setSkotningReload(f); },
      selectedHogarIdx: sel, setSelectedHogarIdx: (v: any) => { sp('setSelectedHogarIdx')(v); setSel(v); },
      valdHog, setValdHog: setValdHogSpion, sistaUttag: sista, setSistaUttag: setSistaSpion, setKvarData: sp('setKvarData'),
      setMultiSelectMode: sp('setMultiSelectMode'), setMultiSelectPanel: sp('setMultiSelectPanel'), setMultiSelectSparat: sp('setMultiSelectSparat'), setMultiSelectChecked: sp('setMultiSelectChecked'),
      setPrickValt: sp('setPrickValt'), setMarkerMenuOpen: sp('setMarkerMenuOpen'), setSelectedOversiktItem: sp('setSelectedOversiktItem'), setSelectedOversiktVag: sp('setSelectedOversiktVag'),
      ...ut.p.refs, visaBesked: sp('visaBesked'),
    });
    return null;
  }
  const rita = () => act(() => { root.render(<Harness />); });
  rita();
  ut.refs = ut.p.refs;
  ut.byt = (d: Partial<Std>) => { ut.p = { ...ut.p, ...d }; rita(); };
  ut.avmontera = () => act(() => root.unmount());
  return ut;
}
const flush = async () => { await act(async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); }); };

const stam = (lat: number, lng: number, volym: number, ts = 't1', sortiment = 'Timmer', grot = false) => ({
  latitude: lat, longitude: lng, total_volym: volym, tradslag_id: ts, sortiment, bio_energy_adaption: grot, tidpunkt: '2026-11-20T10:00:00', tid_ar_utc: true,
});
const STAMMAR = [stam(56.30, 14.40, 1.2), stam(56.30001, 14.40001, 0.8, 't1', 'Timmer', true), stam(56.31, 14.41, 2.0, 't2', 'Massaved')];
const TRADSLAG = [{ tradslag_id: 't1', namn: 'GRAN' }, { tradslag_id: 't2', namn: 'TALL' }];
const standardSvar = (over: { stammar?: any[]; count?: number; uttag?: any[]; uttagFel?: any } = {}) => (a: Anrop) => {
  if (a.tabell === 'dim_tradslag') return { data: TRADSLAG, error: null };
  if (a.tabell === 'detalj_stam') return a.opts?.head ? { count: over.count ?? (over.stammar ?? STAMMAR).length, error: null } : { data: over.stammar ?? STAMMAR, error: null };
  if (a.tabell === 'skotning_uttag') return { data: over.uttag ?? [], error: over.uttagFel ?? null };
  return { data: [], error: null };
};

beforeEach(() => {
  anrop.length = 0; rpcAnrop.length = 0; kanaler.length = 0; altNr = []; kategori = 'punkt';
  svar = standardSvar(); rpcSvar = () => ({ data: [], error: null });
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.stubGlobal('requestAnimationFrame', vi.fn(() => 7));
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
});
afterEach(() => { for (const r of roots) act(() => r.unmount()); roots = []; vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('klickhanterarna registreras och städas', () => {
  it('samma lager och samma ordning som i sidan; allt tas bort vid avmontering', () => {
    const karta = fakeKarta();
    const ut = montera(karta, stdProps());
    const reg = karta.lyssnare.map((l: any) => `${l.ev}:${Array.isArray(l.lager) ? 'LAGER[]' : l.lager ?? '-'}`);
    expect(reg).toEqual([
      'click:hogar-hit', 'click:hogar-cluster', 'click:-', 'mouseenter:hogar-hit', 'mouseleave:hogar-hit', 'mouseenter:hogar-cluster', 'mouseleave:hogar-cluster',
      'click:markers-hit', 'click:arrows-hit', `click:${Array.isArray(TRAD_LAGER) ? 'LAGER[]' : TRAD_LAGER}`, `click:${Array.isArray(KORUPP_TRAFF_LAGER) ? 'LAGER[]' : KORUPP_TRAFF_LAGER}`,
      'mouseenter:markers-hit', 'mouseleave:markers-hit', 'mouseenter:arrows-hit', 'mouseleave:arrows-hit',
      'click:grot-circle', 'mouseenter:grot-circle', 'mouseleave:grot-circle',
    ]);
    ut.avmontera();
    expect(karta.lyssnare).toEqual([]);
  });
  it('ingen karta eller inte redo: ingenting registreras', () => {
    const karta = fakeKarta();
    montera(karta, stdProps({ mapLibreReady: false }));
    expect(karta.lyssnare).toEqual([]);
    montera(null, stdProps());
  });
  it('pekaren blir pointer över en hög och tillbaka', () => {
    const karta = fakeKarta();
    montera(karta, stdProps());
    const canvas = karta.getCanvas();
    karta.getCanvas = () => canvas;
    karta.ta('mouseenter', 'hogar-hit')[0]();
    expect(canvas.style.cursor).toBe('pointer');
    karta.ta('mouseleave', 'hogar-hit')[0]();
    expect(canvas.style.cursor).toBe('');
  });
});

describe('högtryck (multi-select)', () => {
  const hogar = [
    { geometry: { coordinates: [14.4, 56.3] }, properties: { volym: 1 } },
    { geometry: { coordinates: [14.41, 56.31] }, properties: { volym: 2 } },
  ];
  const klick = (coords: number[]) => ({ point: { x: 1, y: 1 }, features: [{ geometry: { coordinates: coords } }], originalEvent: { stopPropagation: vi.fn() } });
  function uppsatt(extra: Partial<Std> = {}) {
    const karta = fakeKarta();
    const p = stdProps(extra);
    svar = () => ({ data: [], error: null });   // hämtningen ska inte skriva över högarna som testet sätter
    const ut = montera(karta, p);
    p.refs.hogarFeaturesRef.current = hogar;   // efter monteringen: laddningseffekten nollar listan synkront när den startar
    return { karta, ut, p, hogKlick: karta.ta('click', 'hogar-hit')[0] };
  }
  it('ett tryck markerar högen, öppnar panelen och uppdaterar markerings-källan', () => {
    const { karta, ut, hogKlick } = uppsatt();
    const e = klick([14.41, 56.31]);
    act(() => hogKlick(e));
    expect(ut.refs.featureClickedRef.current).toBe(true);
    expect(e.originalEvent.stopPropagation).toHaveBeenCalled();
    expect(ut.rop.setValdHog).toHaveBeenCalledWith(null);
    expect([...ut.tillstand.sel]).toEqual([1]);
    expect(ut.rop.setMultiSelectMode).toHaveBeenCalledWith(true);
    expect(ut.rop.setMultiSelectPanel).toHaveBeenCalledWith(true);
    expect(ut.rop.setMultiSelectSparat).toHaveBeenCalledWith(false);
    expect(ut.rop.setMultiSelectChecked).toHaveBeenCalledWith({});
    const sel = karta.kallor.get('hogar-selected-source').data;
    expect(sel.features.map((f: any) => f.properties.idx)).toEqual([1]);
    expect(sel.features[0].geometry).toBe(hogar[1].geometry);
  });
  it('samma hög igen tar bort den och stänger panelen när inget är valt', () => {
    const { karta, ut, hogKlick } = uppsatt();
    act(() => hogKlick(klick([14.4, 56.3])));
    act(() => hogKlick(klick([14.4, 56.3])));
    expect(ut.tillstand.sel.size).toBe(0);
    expect(ut.rop.setMultiSelectMode).toHaveBeenLastCalledWith(false);
    expect(ut.rop.setMultiSelectPanel).toHaveBeenLastCalledWith(false);
    expect(karta.kallor.get('hogar-selected-source').data.features).toEqual([]);
  });
  it('flera högar läggs till', () => {
    const { ut, hogKlick } = uppsatt();
    act(() => hogKlick(klick([14.4, 56.3])));
    act(() => hogKlick(klick([14.41, 56.31])));
    expect([...ut.tillstand.sel].sort()).toEqual([0, 1]);
  });
  it('prickläget: kortet öppnas i stället för urvalet och urvalet rörs inte', () => {
    const { ut, p, hogKlick } = uppsatt();
    const kort = vi.fn(() => true);
    p.refs.hogKortRef.current = kort;
    act(() => hogKlick(klick([14.4, 56.3])));
    expect(kort).toHaveBeenCalledWith([14.4, 56.3]);
    expect(ut.refs.featureClickedRef.current).toBe(true);
    expect(ut.rop.setSelectedHogarIdx).not.toHaveBeenCalled();
    expect(ut.rop.setValdHog).not.toHaveBeenCalled();
  });
  it('en koordinat som inte är en hög gör ingenting', () => {
    const { ut, hogKlick } = uppsatt();
    act(() => hogKlick(klick([15, 57])));
    expect(ut.rop.setSelectedHogarIdx).not.toHaveBeenCalled();
  });
  it.each([
    ['skotningDrawingRef'], ['omradeRitningRef'], ['hornEditActiveRef'], ['korvyFigurAktivRef'], ['selectedSymbolRef'], ['plusRadOppenRef'],
  ])('%s på: trycket avstår', (ref) => {
    const { ut, p, hogKlick } = uppsatt();
    (p.refs as any)[ref].current = true;
    act(() => hogKlick(klick([14.4, 56.3])));
    expect(ut.refs.featureClickedRef.current).toBe(false);
    expect(ut.rop.setSelectedHogarIdx).not.toHaveBeenCalled();
  });
  it('en annan kategori (larm/ytnummer) vinner: trycket avstår', () => {
    const { ut, hogKlick } = uppsatt();
    kategori = 'larm';
    act(() => hogKlick(klick([14.4, 56.3])));
    expect(ut.refs.featureClickedRef.current).toBe(false);
    expect(ut.rop.setSelectedHogarIdx).not.toHaveBeenCalled();
  });
  it('utan features avstår trycket', () => {
    const { ut, hogKlick } = uppsatt();
    act(() => hogKlick({ point: { x: 1, y: 1 }, features: [], originalEvent: {} }));
    expect(ut.refs.featureClickedRef.current).toBe(false);
  });
});

describe('klustertryck', () => {
  it('zoomar in till klustrets expansionszoom (högst 20)', () => {
    const karta = fakeKarta();
    montera(karta, stdProps());
    karta.queryRenderedFeatures.mockReturnValue([{ properties: { cluster_id: 5 }, geometry: { coordinates: [14.4, 56.3] } }]);
    karta.kallor.get('hogar-source').getClusterExpansionZoom = vi.fn((_i: number, cb: any) => cb(null, 25));
    act(() => karta.ta('click', 'hogar-cluster')[0]({ point: { x: 1, y: 1 } }));
    expect(karta.kallor.get('hogar-source').getClusterExpansionZoom).toHaveBeenCalledWith(5, expect.any(Function));
    expect(karta.easeTo).toHaveBeenCalledWith({ center: [14.4, 56.3], zoom: 20, duration: 500 });
  });
  it('fel från expansionszoomen: ingen kamerarörelse; utan features eller i ritläge: inget alls', () => {
    const karta = fakeKarta();
    const ut = montera(karta, stdProps());
    const fn = karta.ta('click', 'hogar-cluster')[0];
    karta.queryRenderedFeatures.mockReturnValue([{ properties: { cluster_id: 5 }, geometry: { coordinates: [1, 2] } }]);
    karta.kallor.get('hogar-source').getClusterExpansionZoom = vi.fn((_i: number, cb: any) => cb(new Error('x')));
    act(() => fn({ point: { x: 1, y: 1 } }));
    expect(karta.easeTo).not.toHaveBeenCalled();
    karta.queryRenderedFeatures.mockReturnValue([]);
    act(() => fn({ point: { x: 1, y: 1 } }));
    expect(karta.easeTo).not.toHaveBeenCalled();
    ut.refs.omradeRitningRef.current = true;
    karta.queryRenderedFeatures.mockClear();
    act(() => fn({ point: { x: 1, y: 1 } }));
    expect(karta.queryRenderedFeatures).not.toHaveBeenCalled();
  });
});

describe('tryck på tom karta', () => {
  it('en feature-hanterare har redan tagit trycket: flaggan nollas, inget annat', () => {
    const karta = fakeKarta();
    const ut = montera(karta, stdProps());
    ut.refs.featureClickedRef.current = true;
    act(() => karta.ta('click')[0]({ point: { x: 1, y: 1 } }));
    expect(ut.refs.featureClickedRef.current).toBe(false);
    expect(ut.rop.setSelectedHogarIdx).not.toHaveBeenCalled();
  });
  it('tom yta stänger urval, panel och vald hög; en träff gör ingenting', () => {
    const karta = fakeKarta();
    const ut = montera(karta, stdProps());
    const fn = karta.ta('click')[0];
    karta.queryRenderedFeatures.mockReturnValue([{}]);
    act(() => fn({ point: { x: 1, y: 1 } }));
    expect(ut.rop.setMultiSelectMode).not.toHaveBeenCalled();
    karta.queryRenderedFeatures.mockReturnValue([]);
    act(() => fn({ point: { x: 1, y: 1 } }));
    expect(ut.rop.setMultiSelectMode).toHaveBeenCalledWith(false);
    expect(ut.rop.setMultiSelectPanel).toHaveBeenCalledWith(false);
    expect(ut.rop.setValdHog).toHaveBeenCalledWith(null);
    expect(karta.kallor.get('hogar-selected-source').data).toEqual({ type: 'FeatureCollection', features: [] });
    // bara de högrelaterade lager som finns på kartan frågas
    expect(karta.queryRenderedFeatures).toHaveBeenLastCalledWith({ x: 1, y: 1 }, { layers: ['hogar-hit', 'hogar-circle', 'hogar-cluster', 'grot-circle'] });
  });
  it('hörn-redigering: tryck styr hörnen, ingenting avmarkeras', () => {
    const karta = fakeKarta();
    const ut = montera(karta, stdProps());
    ut.refs.hornEditActiveRef.current = true;
    ut.refs.featureClickedRef.current = true;
    act(() => karta.ta('click')[0]({ point: { x: 1, y: 1 } }));
    expect(ut.refs.featureClickedRef.current).toBe(true);
    expect(ut.rop.setMultiSelectMode).not.toHaveBeenCalled();
  });
});

describe('symbol- och pilkort', () => {
  const symbol = (id: any, typ = 'warning') => ({ id, type: typ });
  const e = (id: any) => ({ point: { x: 5, y: 5 }, features: [{ properties: { id }, geometry: { coordinates: [14.4, 56.3] } }] });
  function uppsatt(markers: any[], extra: Partial<Std> = {}) {
    const karta = fakeKarta();
    const p = stdProps(extra);
    p.refs.markersRef.current = markers;
    const ut = montera(karta, p);
    return { karta, ut, p, fn: karta.ta('click', 'markers-hit')[0] };
  }
  beforeEach(() => { kategori = 'symbol'; });
  it('öppnar markörens kort (id jämförs som text)', () => {
    const { ut, fn } = uppsatt([symbol(123)]);
    act(() => fn(e('123')));
    expect(ut.rop.setMarkerMenuOpen).toHaveBeenCalledWith(123);
    expect(ut.refs.featureClickedRef.current).toBe(true);
  });
  it('körvyn: högstubbe utan foto → litet prickkort; med foto → fulla kortet', () => {
    const a = uppsatt([symbol(1, 'highstump')]);
    a.p.refs.korvyActiveRef.current = true;
    act(() => a.fn(e(1)));
    expect(a.ut.rop.setPrickValt).toHaveBeenCalledWith({ id: '1', typ: 'highstump' });
    expect(a.ut.rop.setMarkerMenuOpen).not.toHaveBeenCalled();
    const b = uppsatt([{ id: 2, type: 'highstump', photoPath: 'x.jpg' }]);
    b.p.refs.korvyActiveRef.current = true;
    act(() => b.fn(e(2)));
    expect(b.ut.rop.setPrickValt).not.toHaveBeenCalled();
    expect(b.ut.rop.setMarkerMenuOpen).toHaveBeenCalledWith(2);
  });
  it('stickväg-översikt: väljer för översikten i stället', () => {
    const { ut, p, fn } = uppsatt([symbol(3)]);
    p.refs.stickvagOversiktRef.current = true;
    act(() => fn(e(3)));
    expect(ut.rop.setSelectedOversiktItem).toHaveBeenCalledWith(expect.objectContaining({ id: 3 }));
    expect(ut.rop.setSelectedOversiktVag).toHaveBeenCalledWith(null);
    expect(ut.rop.setMarkerMenuOpen).not.toHaveBeenCalled();
  });
  it('avstår när kategorin är en annan, i ritläge/placering eller när markören saknas', () => {
    const a = uppsatt([symbol(4)]);
    kategori = 'larm';
    act(() => a.fn(e(4)));
    expect(a.ut.rop.setMarkerMenuOpen).not.toHaveBeenCalled();
    expect(a.ut.refs.featureClickedRef.current).toBe(false);
    kategori = 'symbol';
    a.p.refs.selectedSymbolRef.current = 'x';
    act(() => a.fn(e(4)));
    expect(a.ut.rop.setMarkerMenuOpen).not.toHaveBeenCalled();
    a.p.refs.selectedSymbolRef.current = null;
    act(() => a.fn(e(999)));
    expect(a.ut.rop.setMarkerMenuOpen).not.toHaveBeenCalled();
    act(() => a.fn({ point: { x: 5, y: 5 }, features: [{ properties: {}, geometry: { coordinates: [1, 2] } }] }));
    expect(a.ut.rop.setMarkerMenuOpen).not.toHaveBeenCalled();
  });
});

describe('GROT-högtryck', () => {
  const e = (p: any) => ({ point: { x: 1, y: 1 }, features: [{ properties: p, geometry: { coordinates: [14.4, 56.3] } }], originalEvent: { stopPropagation: vi.fn() } });
  it('öppnar högkortet med GROT-fält', () => {
    const karta = fakeKarta();
    const ut = montera(karta, stdProps());
    act(() => karta.ta('click', 'grot-circle')[0](e({ volym: '3.5', stammar: '12', datum: '2026-11-20', tradslag: 'GRAN 100%' })));
    expect(ut.tillstand.valdHog).toEqual({ volym: 3.5, stammar: 12, datum: '2026-11-20', tradslag: 'GRAN 100%', sortimentVolym: { GROT: 3.5 }, coords: [14.4, 56.3], isGrot: true });
    expect(ut.refs.featureClickedRef.current).toBe(true);
  });
  it('saknade fält blir 0/tomt; ritläge och annan kategori avstår', () => {
    const karta = fakeKarta();
    const ut = montera(karta, stdProps());
    const fn = karta.ta('click', 'grot-circle')[0];
    act(() => fn(e({})));
    expect(ut.tillstand.valdHog).toMatchObject({ volym: 0, stammar: 0, datum: '', tradslag: '', sortimentVolym: { GROT: 0 } });
    ut.rop.setValdHog.mockClear();
    kategori = 'ytnummer';
    act(() => fn(e({ volym: '1' })));
    kategori = 'punkt';
    ut.refs.skotningDrawingRef.current = true;
    act(() => fn(e({ volym: '1' })));
    expect(ut.rop.setValdHog).not.toHaveBeenCalled();
  });
});

describe('pulsringar', () => {
  it('vald hög: ringen läggs på högens plats och animeras; ingen vald: tomt och animationen stoppas', () => {
    const karta = fakeKarta();
    const ut = montera(karta, stdProps({ valdHog: { coords: [14.4, 56.3] } }));
    expect(karta.kallor.get('pulse-source').data.features[0].geometry.coordinates).toEqual([14.4, 56.3]);
    expect(requestAnimationFrame).toHaveBeenCalled();
    // animationens första bildruta
    const animera = (requestAnimationFrame as any).mock.calls[0][0];
    animera();
    expect(karta.paint.some(([id, p]: any) => id === 'hogar-pulse' && p === 'circle-radius')).toBe(true);
    expect(karta.paint.some(([id, p]: any) => id === 'hogar-pulse' && p === 'circle-stroke-opacity')).toBe(true);
    act(() => ut.rop.setValdHog(null));
    act(() => { ut.byt({ valdHog: null }); });
  });
  it('utan vald hög: tom källa och cancelAnimationFrame', () => {
    const karta = fakeKarta();
    montera(karta, stdProps({ valdHog: null }));
    expect(karta.kallor.get('pulse-source').data).toEqual({ type: 'FeatureCollection', features: [] });
    expect(cancelAnimationFrame).toHaveBeenCalled();
  });
  it('multi-select: tom mängd återställer ringen; med val animeras den (radie 20–26)', () => {
    const karta = fakeKarta();
    montera(karta, stdProps({ selectedHogarIdx: new Set<number>() }));
    expect(karta.paint).toContainEqual(['hogar-selected-ring', 'circle-stroke-opacity', 0.9]);
    expect(karta.paint).toContainEqual(['hogar-selected-ring', 'circle-radius', 22]);
    const karta2 = fakeKarta();
    montera(karta2, stdProps({ selectedHogarIdx: new Set([1]) }));
    const animera = (requestAnimationFrame as any).mock.calls.at(-1)[0];
    animera();
    const r = karta2.paint.find(([id, p]: any) => id === 'hogar-selected-ring' && p === 'circle-radius')![2];
    expect(r).toBeGreaterThanOrEqual(20);
    expect(r).toBeLessThanOrEqual(26);
  });
  it('multi-select utan ringlager gör ingenting', () => {
    const karta = fakeKarta(['hogar-hit']);
    montera(karta, stdProps({ selectedHogarIdx: new Set([1]) }));
    expect(karta.paint).toEqual([]);
  });
});

describe('hämtning och klustring', () => {
  it('klient-klustring: en hög per kluster, trädslagsnamn, sortiment, datum, pie-ikon och källor', async () => {
    const karta = fakeKarta();
    const p = stdProps();
    const ut = montera(karta, p);
    await flush();
    const hogar = karta.kallor.get('hogar-source').data.features;
    expect(hogar).toHaveLength(2);
    const f0 = hogar[0].properties;
    expect(f0.stammar).toBe(2);
    expect(f0.volym).toBe(2);
    expect(f0.tradslag).toBe('GRAN 100%');
    expect(f0.sortiment).toBe('Timmer');
    expect(f0.datum).toBe('2026-11-20');
    expect(f0.pieIcon).toBe('pie-0');
    expect(hogar[1].properties.tradslag).toBe('TALL 100%');
    expect(hogar[1].properties.pieIcon).toBe('pie-1');
    expect(karta.bilder.has('pie-0')).toBe(true);
    expect(karta.bilder.has('pie-1')).toBe(true);
    expect(p.refs.hogarFeaturesRef.current).toBe(hogar);
    expect(p.refs.generatePieIconRef.current).toBeTypeOf('function');
    expect(ut.rop.setHogarVersion).toHaveBeenCalledTimes(1);
    // GROT: en hög för klustret med bio_energy_adaption, med offset
    const grot = karta.kallor.get('grot-source').data.features;
    expect(grot).toHaveLength(1);
    expect(grot[0].geometry.coordinates[0]).toBeCloseTo(hogar[0].geometry.coordinates[0] + 0.00008, 6);
    expect(p.refs.grotFeaturesRef.current).toBe(grot);
    // frågan: objektets numeriska vo, bara stammar med position, i batchar med unik ordning
    const q = anrop.find((a) => a.tabell === 'detalj_stam' && !a.opts?.head)!;
    expect(q.filter).toContainEqual(['in', 'objekt_id', ['11294291']]);
    expect(q.filter).toContainEqual(['order', 'id']);
    expect(q.filter).toContainEqual(['range', 0, 999]);
  });
  it('en befintlig pie-bild byts ut i stället för att läggas till dubbelt', async () => {
    const karta = fakeKarta();
    karta.bilder.set('pie-0', {});
    montera(karta, stdProps());
    await flush();
    expect(karta.removeImage).toHaveBeenCalledWith('pie-0');
  });
  it('fler än 1 000 stammar läses i batchar tills en sida är kortare', async () => {
    const mange = Array.from({ length: 1000 }, (_, i) => stam(56.3 + i * 0.001, 14.4, 0.5));
    let sida = 0;
    svar = (a) => {
      if (a.tabell === 'detalj_stam' && !a.opts?.head) { sida++; return { data: sida === 1 ? mange : [stam(57, 15, 1)], error: null }; }
      return standardSvar({ count: 1001 })(a);
    };
    const karta = fakeKarta();
    montera(karta, stdProps());
    await flush();
    const rang = anrop.filter((a) => a.tabell === 'detalj_stam' && !a.opts?.head).map((a) => a.filter.find((f) => f[0] === 'range'));
    expect(rang).toEqual([['range', 0, 999], ['range', 1000, 1999]]);
    expect(karta.kallor.get('hogar-source').data.features.length).toBe(1001);
  });
  it('RPC-vägen över 20 000 stammar: servern klustrar, ett anrop per nummer', async () => {
    altNr = ['11166477'];
    svar = standardSvar({ count: 20001 });
    rpcSvar = (id) => ({ data: [{ lat: 56.3, lng: 14.4, stammar: 5, volym: 4.5, tradslag_json: { GRAN: 5 }, sortiment_json: { Timmer: 4.5 }, grot_stammar: 2, datum: '2026-11-20T01:00:00' }], error: null });
    const karta = fakeKarta();
    montera(karta, stdProps());
    await flush();
    expect(rpcAnrop.map((r) => r[1].p_objekt_id).sort()).toEqual(['11166477', '11294291']);   // vo + extra nummer
    expect(anrop.some((a) => a.tabell === 'detalj_stam' && !a.opts?.head)).toBe(false);
    expect(karta.kallor.get('hogar-source').data.features).toHaveLength(2);
    expect(karta.kallor.get('hogar-source').data.features[0].properties.datum).toBe('2026-11-20');
    expect(karta.kallor.get('grot-source').data.features).toHaveLength(2);
  });
  it('RPC-fel loggas men ger inga högar från just det numret', async () => {
    svar = standardSvar({ count: 20001 });
    rpcSvar = () => ({ data: null, error: { message: 'x' } });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const karta = fakeKarta();
    montera(karta, stdProps());
    await flush();
    expect(karta.kallor.get('hogar-source').data.features).toEqual([]);
  });
  it('ingen numerisk vo och inga extra nummer: inga stammar läses och källorna töms', async () => {
    const karta = fakeKarta();
    const p = stdProps({ valtObjekt: { id: 'p-1', vo_nummer: 'P-1024' } });
    montera(karta, p);
    await flush();
    expect(anrop.some((a) => a.tabell === 'detalj_stam')).toBe(false);
    expect(karta.kallor.get('hogar-source').data).toEqual({ type: 'FeatureCollection', features: [] });
    expect(karta.kallor.get('grot-source').data).toEqual({ type: 'FeatureCollection', features: [] });
  });
  it('ett P-VO med extra nummer läser skördarens maskinobjekt', async () => {
    altNr = ['k132'];
    const karta = fakeKarta();
    montera(karta, stdProps({ valtObjekt: { id: 'p-1', vo_nummer: 'P-1024' } }));
    await flush();
    const q = anrop.find((a) => a.tabell === 'detalj_stam' && !a.opts?.head)!;
    expect(q.filter.find((f) => f[0] === 'in')![2]).toEqual(['P-1024', 'R64428_132']);
  });
  it('skotning_uttag: legacy-uttag drar av proportionellt, polygon-uttag tar bort GROT-högar inuti', async () => {
    svar = standardSvar({ uttag: [{ tradslag: 'Timmer', volym: 1, polygon_coords: null }, { tradslag: 'GROT', volym: 1, polygon_coords: [[14.399, 56.299], [14.401, 56.299], [14.401, 56.301], [14.399, 56.301]] }] });
    const karta = fakeKarta();
    montera(karta, stdProps());
    await flush();
    const hogar = karta.kallor.get('hogar-source').data.features;
    expect(hogar.reduce((s: number, h: any) => s + h.properties.volym, 0)).toBeLessThan(4);
    // GROT-högen låg inuti polygonen → borta
    expect(karta.kallor.get('grot-source').data.features).toEqual([]);
    const uq = anrop.find((a) => a.tabell === 'skotning_uttag')!;
    expect(uq.filter).toContainEqual(['eq', 'objekt_id', 'obj-1']);
  });
  it('legacy GROT-uttag minskar GROT-volymen proportionellt', async () => {
    svar = standardSvar({ uttag: [{ tradslag: 'GROT', volym: 0.5, polygon_coords: null }] });
    const karta = fakeKarta();
    montera(karta, stdProps());
    await flush();
    const grot = karta.kallor.get('grot-source').data.features;
    expect(grot).toHaveLength(1);
    expect(grot[0].properties.volym).toBeCloseTo(1.5, 2);
  });
  it('uttags-läsfel loggas men högarna visas ändå', async () => {
    svar = standardSvar({ uttagFel: { message: 'x' } });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const karta = fakeKarta();
    montera(karta, stdProps());
    await flush();
    expect(karta.kallor.get('hogar-source').data.features).toHaveLength(2);
  });
  it('lagren av och ingen GROT-overlay: ingenting läses och källorna töms', async () => {
    const karta = fakeKarta();
    const p = stdProps({ hogarPa: false });
    p.refs.hogarFeaturesRef.current = [1];
    montera(karta, p);
    await flush();
    expect(anrop.filter((x) => x.tabell === 'detalj_stam' || x.tabell === 'dim_tradslag')).toEqual([]);   // inga stammar läses (kvar-/uttagsläsningarna är andra effekter)
    expect(p.refs.hogarFeaturesRef.current).toEqual([]);
    expect(karta.kallor.get('hogar-source').data).toEqual({ type: 'FeatureCollection', features: [] });
  });
  it('GROT-overlayn ensam räcker för att läsa', async () => {
    const karta = fakeKarta();
    montera(karta, stdProps({ hogarPa: false, overlays: { grothogar: true } }));
    await flush();
    expect(anrop.some((a) => a.tabell === 'detalj_stam')).toBe(true);
  });
  it('byte av trakt tömmer den gamla traktens högar direkt, innan de nya lästs', async () => {
    const karta = fakeKarta();
    const p = stdProps();
    const ut = montera(karta, p);
    await flush();
    expect(p.refs.hogarFeaturesRef.current.length).toBeGreaterThan(0);
    let slapp: any;
    svar = (a) => (a.tabell === 'detalj_stam' && !a.opts?.head ? new Promise((r) => { slapp = () => r({ data: [], error: null }); }) : standardSvar()(a));
    karta.kallor.get('hogar-source').setData.mockClear();
    act(() => ut.byt({ valtObjekt: { id: 'obj-2', vo_nummer: '11166477' } }));
    expect(p.refs.hogarFeaturesRef.current).toEqual([]);
    expect(karta.kallor.get('hogar-source').setData).toHaveBeenCalledWith({ type: 'FeatureCollection', features: [] });
    expect(karta.kallor.get('grot-source').data).toEqual({ type: 'FeatureCollection', features: [] });
    await flush();
    slapp?.();
    await flush();
  });
  it('hogarReload läser om', async () => {
    const karta = fakeKarta();
    const ut = montera(karta, stdProps());
    await flush();
    const n = anrop.filter((a) => a.tabell === 'detalj_stam' && !a.opts?.head).length;
    act(() => ut.api.setHogarReload((x: number) => x + 1));
    await flush();
    expect(anrop.filter((a) => a.tabell === 'detalj_stam' && !a.opts?.head).length).toBe(n + 1);
  });
  it('en hög under 0,01 m³ skapas inte', async () => {
    svar = standardSvar({ stammar: [stam(56.3, 14.4, 0.005)] });
    const karta = fakeKarta();
    montera(karta, stdProps());
    await flush();
    expect(karta.kallor.get('hogar-source').data.features).toEqual([]);
  });
});

describe('uttag-realtime', () => {
  it('kanal per objekt: INSERT laddar om kvar, DELETE (ofiltrerad) laddar om både kvar och högar; kanalen städas', () => {
    const karta = fakeKarta();
    const ut = montera(karta, stdProps());
    const k = kanaler.find((c) => c.namn === 'skotning-uttag-obj-1')!;
    expect(k).toBeTruthy();
    expect(k.subscribe).toHaveBeenCalled();
    const ins = k.handlare.find((h: any) => h.cfg.event === 'INSERT');
    const del = k.handlare.find((h: any) => h.cfg.event === 'DELETE');
    expect(ins.cfg).toMatchObject({ schema: 'public', table: 'skotning_uttag', filter: 'objekt_id=eq.obj-1' });
    expect(del.cfg.filter).toBeUndefined();
    act(() => ins.fn());
    expect(ut.rop.setSkotningReload).toHaveBeenCalledTimes(1);
    expect(ut.rop.setHogarReload).not.toHaveBeenCalled();
    act(() => del.fn());
    expect(ut.rop.setSkotningReload).toHaveBeenCalledTimes(2);
    expect(ut.rop.setHogarReload).toHaveBeenCalledTimes(1);
    ut.avmontera();
    expect(supabaseFake.removeChannel).toHaveBeenCalledWith(k);
  });
  it('inget objekt: ingen kanal', () => {
    montera(fakeKarta(), stdProps({ valtObjekt: null }));
    expect(kanaler).toEqual([]);
  });
});

describe('kvar att köra', () => {
  const filer = [{ id: 'f-ny', fil_datum: '2026-11-20', objekt_nyckel: 'PONS:11294291' }, { id: 'f-annan', fil_datum: '2026-11-21', objekt_nyckel: 'PONS:99999999' }];
  function kvarSvar(over: Partial<{ filer: any[]; stammar: any[]; uttag: any[] }> = {}) {
    return (a: Anrop) => {
      if (a.tabell === 'hpr_filer') return { data: over.filer ?? filer, error: null };
      if (a.tabell === 'hpr_stammar') return { data: over.stammar ?? [{ sortiment: 'Timmer', total_volym: 10.04 }, { sortiment: 'Massaved', total_volym: 4 }, { sortiment: null, total_volym: 9 }], error: null };
      if (a.tabell === 'skotning_uttag') return { data: over.uttag ?? [{ tradslag: 'Timmer', volym: 3 }, { tradslag: 'Timmer', volym: 1.04 }], error: null };
      return standardSvar()(a);
    };
  }
  it('summerar per sortiment ur objektets senaste fil, drar av uttag, sorterar störst först', async () => {
    svar = kvarSvar();
    const ut = montera(fakeKarta(), stdProps());
    await flush();
    const kvar = ut.rop.setKvarData.mock.calls.at(-1)[0];
    expect(kvar.map((r: any) => [r.sortiment, r.total, r.uttag, r.kvar])).toEqual([['Timmer', 10, 4, 6], ['Massaved', 4, 0, 4]]);
    const sq = anrop.find((a) => a.tabell === 'hpr_stammar')!;
    expect(sq.filter).toContainEqual(['eq', 'hpr_fil_id', 'f-ny']);
    expect(sq.filter).toContainEqual(['order', 'id']);
  });
  it('ingen fil för objektet: tom lista; inget objekt: tom lista direkt', async () => {
    svar = kvarSvar({ filer: [{ id: 'x', fil_datum: null, objekt_nyckel: 'PONS:5' }] });
    const ut = montera(fakeKarta(), stdProps());
    await flush();
    expect(ut.rop.setKvarData).toHaveBeenLastCalledWith([]);
    const u2 = montera(fakeKarta(), stdProps({ valtObjekt: null }));
    expect(u2.rop.setKvarData).toHaveBeenCalledWith([]);
  });
  it('ett P-VO utan extra nummer läser inga filer', async () => {
    svar = kvarSvar();
    const ut = montera(fakeKarta(), stdProps({ valtObjekt: { id: 'p-1', vo_nummer: 'P-1024' } }));
    await flush();
    expect(ut.rop.setKvarData).toHaveBeenLastCalledWith([]);
  });
  it('skotningReload läser om', async () => {
    svar = kvarSvar();
    const ut = montera(fakeKarta(), stdProps());
    await flush();
    const n = ut.rop.setKvarData.mock.calls.length;
    act(() => ut.api.setSkotningReload((x: number) => x + 1));
    await flush();
    expect(ut.rop.setKvarData.mock.calls.length).toBeGreaterThan(n);
  });
});

describe('senaste uttaget', () => {
  it('räknar raderna och volymen i senaste batchen (samma registrerad_at)', async () => {
    svar = (a) => {
      if (a.tabell === 'skotning_uttag' && a.cols === 'registrerad_at') return { data: [{ registrerad_at: '2026-12-01T10:00:00' }], error: null };
      if (a.tabell === 'skotning_uttag' && a.cols === 'volym') return { data: [{ volym: 2 }, { volym: 1.5 }], error: null };
      return standardSvar()(a);
    };
    const ut = montera(fakeKarta(), stdProps());
    await flush();
    expect(ut.rop.setSistaUttag).toHaveBeenLastCalledWith({ count: 2, volym: 3.5, registrerad_at: '2026-12-01T10:00:00' });
    const batch = anrop.filter((a) => a.tabell === 'skotning_uttag' && a.cols === 'volym')[0];
    expect(batch.filter).toContainEqual(['eq', 'registrerad_at', '2026-12-01T10:00:00']);
  });
  it('inga uttag: null; inget objekt: null direkt', async () => {
    const ut = montera(fakeKarta(), stdProps());
    await flush();
    expect(ut.rop.setSistaUttag).toHaveBeenLastCalledWith(null);
    const u2 = montera(fakeKarta(), stdProps({ valtObjekt: null }));
    expect(u2.rop.setSistaUttag).toHaveBeenCalledWith(null);
  });
  it('avmonterad medan läsningen pågår: inget sätts', async () => {
    let slapp: any;
    svar = (a) => (a.tabell === 'skotning_uttag' && a.cols === 'registrerad_at' ? new Promise((r) => { slapp = () => r({ data: [{ registrerad_at: 'x' }], error: null }); }) : standardSvar()(a));
    const ut = montera(fakeKarta(), stdProps());
    await flush();
    ut.avmontera();
    ut.rop.setSistaUttag.mockClear();
    slapp();
    await flush();
    expect(ut.rop.setSistaUttag).not.toHaveBeenCalled();
  });
});

describe('Ångra senaste uttag', () => {
  const sista = { count: 2, volym: 3.5, registrerad_at: '2026-12-01T10:00:00' };
  it('raderar exakt den senaste batchen och laddar om kartan och kvar-panelen', async () => {
    svar = (a) => (a.delete ? { data: [{ id: 1 }, { id: 2 }], error: null } : standardSvar()(a));
    vi.stubGlobal('navigator', { ...navigator, vibrate: vi.fn() });
    const ut = montera(fakeKarta(), stdProps({ sistaUttag: sista }));
    await act(async () => { await ut.ret.angraSenasteUttag(); });
    const d = anrop.find((a) => a.delete)!;
    expect(d.tabell).toBe('skotning_uttag');
    expect(d.filter).toContainEqual(['eq', 'objekt_id', 'obj-1']);
    expect(d.filter).toContainEqual(['eq', 'registrerad_at', '2026-12-01T10:00:00']);
    expect(ut.rop.setHogarReload).toHaveBeenCalledTimes(1);
    expect(ut.rop.setSkotningReload).toHaveBeenCalledTimes(1);
    expect(navigator.vibrate).toHaveBeenCalledWith(50);
    expect(ut.rop.visaBesked).not.toHaveBeenCalled();
  });
  it('databasfel: synligt besked, inget laddas om', async () => {
    svar = (a) => (a.delete ? { data: null, error: { message: 'nekad' } } : standardSvar()(a));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const ut = montera(fakeKarta(), stdProps({ sistaUttag: sista }));
    await act(async () => { await ut.ret.angraSenasteUttag(); });
    expect(ut.rop.visaBesked).toHaveBeenCalledWith('Kunde inte ångra: nekad');
    expect(ut.rop.setHogarReload).not.toHaveBeenCalled();
  });
  it('0 borttagna rader (blockerad av RLS) är ett synligt fel, aldrig en tyst bekräftelse', async () => {
    svar = (a) => (a.delete ? { data: [], error: null } : standardSvar()(a));
    const ut = montera(fakeKarta(), stdProps({ sistaUttag: sista }));
    await act(async () => { await ut.ret.angraSenasteUttag(); });
    expect(ut.rop.visaBesked).toHaveBeenCalledWith('Kunde inte ångra — ingen rad togs bort (saknad behörighet?).');
    expect(ut.rop.setSkotningReload).not.toHaveBeenCalled();
  });
  it('inget uttag eller inget objekt: ingenting händer', async () => {
    const ut = montera(fakeKarta(), stdProps({ sistaUttag: null }));
    await flush();
    await act(async () => { await ut.ret.angraSenasteUttag(); });
    expect(anrop.some((a) => a.delete)).toBe(false);
  });
});

// --- Tillägg efter mutationskontrollen: det som först överlevde.
describe('närmaste symbol, pulser och urval (mutationskontroll)', () => {
  it('flera träffytor över varandra: den NÄRMASTE symbolen vinner, inte den första', () => {
    kategori = 'symbol';
    const karta = fakeKarta();
    const p = stdProps();
    p.refs.markersRef.current = [{ id: 1, type: 'warning' }, { id: 2, type: 'warning' }];
    const ut = montera(karta, p);
    const fn = karta.ta('click', 'markers-hit')[0];
    act(() => fn({ point: { x: 5, y: 5 }, features: [
      { properties: { id: 1 }, geometry: { type: 'Point', coordinates: [100, 100] } },
      { properties: { id: 2 }, geometry: { type: 'Point', coordinates: [6, 6] } },
    ] }));
    expect(ut.rop.setMarkerMenuOpen).toHaveBeenCalledWith(2);
  });
  it('pulsringen på vald hög städas vid avmontering (animationen avbryts)', () => {
    const karta = fakeKarta();
    const ut = montera(karta, stdProps({ valdHog: { coords: [14.4, 56.3] } }));
    (cancelAnimationFrame as any).mockClear();
    ut.avmontera();
    expect(cancelAnimationFrame).toHaveBeenCalledWith(7);
  });
  it('multi-pulsen städas vid avmontering och startas om när urvalet byts', () => {
    const karta = fakeKarta();
    const ut = montera(karta, stdProps({ selectedHogarIdx: new Set([1]) }));
    const start = (requestAnimationFrame as any).mock.calls.length;
    (cancelAnimationFrame as any).mockClear();
    act(() => ut.api.setSel(new Set([2])));
    expect((requestAnimationFrame as any).mock.calls.length).toBeGreaterThan(start);   // effekten körde om för det nya urvalet
    expect(cancelAnimationFrame).toHaveBeenCalledWith(7);                               // och den gamla animationen avbröts
    (cancelAnimationFrame as any).mockClear();
    ut.avmontera();
    expect(cancelAnimationFrame).toHaveBeenCalledWith(7);
  });
});

describe('klustring: gränser (mutationskontroll)', () => {
  it('stammar utan position (null) tas inte med', async () => {
    svar = standardSvar({ stammar: [...STAMMAR, { ...stam(56.3, 14.4, 5), latitude: null }] });
    const karta = fakeKarta();
    montera(karta, stdProps());
    await flush();
    const hogar = karta.kallor.get('hogar-source').data.features;
    expect(hogar).toHaveLength(2);
    expect(hogar.reduce((s: number, h: any) => s + h.properties.stammar, 0)).toBe(3);
    // klustringen hoppar själv över stammar utan plats, så filtret syns bara i antalet som loggas: 3 av 4 stammar har position
    expect(console.log).toHaveBeenCalledWith('[HOGAR] vo=11294291, 3 stammar (detalj_stam, okapad)');
  });
  it('trädslagsfärgen kräver över 70 %: 67 % gran är blandat, 100 % gran är granfärg', async () => {
    const tre = [stam(56.3, 14.4, 1), stam(56.30001, 14.40001, 1), stam(56.30002, 14.40002, 1, 't2')];
    svar = standardSvar({ stammar: tre });
    const k1 = fakeKarta();
    montera(k1, stdProps());
    await flush();
    expect(k1.kallor.get('hogar-source').data.features[0].properties.color).toBe(KARTA_BLANDAT);
    svar = standardSvar({ stammar: [stam(56.3, 14.4, 1), stam(56.30001, 14.40001, 1)] });
    const k2 = fakeKarta();
    montera(k2, stdProps());
    await flush();
    expect(k2.kallor.get('hogar-source').data.features[0].properties.color).toBe(HOG_TRADSLAG_FARG.GRAN);
  });
  it('pie-ikonerna numreras om efter avdraget: tas första högen bort blir den kvarvarande pie-0', async () => {
    // polygon-uttag runt första klustret med hela dess timmervolym (2,0) → högen försvinner helt
    svar = standardSvar({ uttag: [{ tradslag: 'Timmer', volym: 2, polygon_coords: [[14.399, 56.299], [14.401, 56.299], [14.401, 56.301], [14.399, 56.301]] }] });
    const karta = fakeKarta();
    montera(karta, stdProps());
    await flush();
    const hogar = karta.kallor.get('hogar-source').data.features;
    expect(hogar).toHaveLength(1);
    expect(hogar[0].properties.tradslag).toBe('TALL 100%');
    expect(hogar[0].properties.pieIcon).toBe('pie-0');
    expect(karta.bilder.has('pie-0')).toBe(true);
    expect(karta.bilder.has('pie-1')).toBe(false);
  });
});

describe('kvar och sista uttaget: ordning och avbrott (mutationskontroll)', () => {
  it('kvar-listan sorteras med störst totalvolym först, oavsett i vilken ordning raderna kommer', async () => {
    svar = (a) => {
      if (a.tabell === 'hpr_filer') return { data: [{ id: 'f', fil_datum: '2026-11-20', objekt_nyckel: 'PONS:11294291' }], error: null };
      if (a.tabell === 'hpr_stammar') return { data: [{ sortiment: 'Massaved', total_volym: 4 }, { sortiment: 'Timmer', total_volym: 10 }, { sortiment: 'Kubb', total_volym: 7 }], error: null };
      return standardSvar()(a);
    };
    const ut = montera(fakeKarta(), stdProps());
    await flush();
    const kvar = ut.rop.setKvarData.mock.calls.at(-1)[0];
    expect(kvar.map((r: any) => r.sortiment)).toEqual(['Timmer', 'Kubb', 'Massaved']);
  });
  it('filerna läses nyast först (fil_datum fallande, nullsFirst falskt)', async () => {
    svar = (a) => (a.tabell === 'hpr_filer' ? { data: [], error: null } : standardSvar()(a));
    montera(fakeKarta(), stdProps());
    await flush();
    const q = anrop.find((a) => a.tabell === 'hpr_filer')!;
    expect(q.filter).toContainEqual(['order', 'fil_datum', { ascending: false, nullsFirst: false }]);
  });
  it('avmonterad mellan de två uttagsläsningarna: batchen sätter inget', async () => {
    let slapp: any;
    svar = (a) => {
      if (a.tabell === 'skotning_uttag' && a.cols === 'registrerad_at') return { data: [{ registrerad_at: 'x' }], error: null };
      if (a.tabell === 'skotning_uttag' && a.cols === 'volym') return new Promise((r) => { slapp = () => r({ data: [{ volym: 1 }], error: null }); });
      return standardSvar()(a);
    };
    const ut = montera(fakeKarta(), stdProps());
    await flush();
    expect(slapp).toBeTypeOf('function');
    ut.avmontera();
    ut.rop.setSistaUttag.mockClear();
    slapp();
    await flush();
    expect(ut.rop.setSistaUttag).not.toHaveBeenCalled();
  });
});
