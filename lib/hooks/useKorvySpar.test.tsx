// @vitest-environment jsdom
// Körspårens ritning (steg 4D, flyttat ordagrant ur components/planering/PlannerKarna.tsx): ritaKorvySpar skriver körvyns tre källor (egen, historik, andras) i de tre lägena,
// uppdateraHyttsparLager räknar om högst var 3:e sekund, redo-/historik-effekterna ritar när kartan är redo och laddar tidigare dagar, och andras spår laddas/töms med körvyn.
// Refarna ägs av sidan; testet speglar det med riktiga refs, en lätt karta och en tabellfake för hyttspar.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act, useRef, useState } from 'react';

const db = vi.hoisted(() => {
  const fragor: any[] = [];
  const st: { svar: (q: any) => any } = { svar: () => ({ data: [], error: null }) };
  const from = (t: string) => {
    const q: any = { t, filter: [] as any[] };
    const k: any = {
      select: (s: string) => { q.s = s; return k; },
      eq: (c: string, v: any) => { q.filter.push(['eq', c, v]); return k; },
      in: (c: string, v: any) => { q.filter.push(['in', c, v]); return k; },
      then: (ok: any, nej: any) => { fragor.push(q); return Promise.resolve().then(() => st.svar(q)).then(ok, nej); },
    };
    return k;
  };
  return { fragor, st, supabase: { from } };
});
vi.mock('@/lib/supabase', () => ({ supabase: db.supabase }));

import { useKorvySparRitning, useKorvySparBas, useAndrasSpar } from './useKorvySpar';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let roots: Root[] = [];
beforeEach(() => { db.fragor.length = 0; db.st.svar = () => ({ data: [], error: null }); });
afterEach(() => { for (const r of roots) { try { act(() => r.unmount()); } catch { /* */ } } roots = []; vi.useRealTimers(); vi.restoreAllMocks(); });

// Norrut längs lng 14.4768 från 56.2995; 6 m mellan punkterna (så korsparLinjer behåller linjen: ≥ 8 m totalt).
const LAT0 = 56.2995, LNG0 = 14.4768, STEG = 6 / 111320;
const punkter = (n: number, lng = LNG0, lat0 = LAT0) => Array.from({ length: n }, (_, i) => ({ lat: lat0 + STEG * i, lng, tid: new Date(Date.parse('2026-11-29T08:00:00Z') + i * 4000).toISOString() }));
const linje = (n: number, lng = LNG0, lat0 = LAT0): [number, number][] => Array.from({ length: n }, (_, i) => [lng, lat0 + STEG * i] as [number, number]);
const kartaMed = (ider: string[] = ['hyttspar-egen-source', 'hyttspar-hist-source', 'hyttspar-andras-source']) => {
  const kallor: Record<string, any> = {}; for (const id of ider) kallor[id] = { setData: vi.fn() };
  return { map: { getSource: (id: string) => kallor[id] }, kallor };
};
const data = (k: any, id: string) => k.kallor[id].setData.mock.calls.at(-1)?.[0]?.features as any[] | undefined;

function ritning(over: any = {}) {
  const k = kartaMed();
  const refs = {
    mapInstanceRef: { current: over.map === undefined ? k.map : over.map },
    hyttsparPointsRef: { current: over.live ?? punkter(10) },
    egetHistLinjerRef: { current: over.hist ?? [] as [number, number][][] },
    andrasLinjerRef: { current: over.andras ?? [] as [number, number][][] },
    hyttRollRef: { current: over.roll === undefined ? 'skordare' : over.roll },
  };
  let ut: any;
  const C = () => { ut = useKorvySparRitning(refs as any); return null; };
  const el = document.createElement('div'); const root = createRoot(el); roots.push(root);
  act(() => { root.render(<C />); });
  return { k, refs, ut: () => ut };
}

describe('useKorvySparRitning — ritaKorvySpar', () => {
  it('skördare: eget live-spår får band + klar där skotaren kört, den andres spår är "ute" där skördaren inte kört', () => {
    const { k, ut } = ritning({ andras: [linje(10), linje(10, LNG0 + 0.001)] });
    act(() => ut().ritaKorvySpar());
    const egen = data(k, 'hyttspar-egen-source')!, andras = data(k, 'hyttspar-andras-source')!;
    expect(egen.length).toBeGreaterThan(0);
    expect(egen.every((f) => f.properties.band === 'skordare')).toBe(true);
    expect(egen.some((f) => f.properties.klar === true)).toBe(true);
    expect(andras.length).toBe(1);   // bara den andra linjen (lng + 0,001) ligger utanför skördarens spår
    expect(andras[0].properties.ute).toBe(true);
    expect(andras[0].geometry.coordinates[0][0]).toBeCloseTo(LNG0 + 0.001, 4);
  });
  it('skotare: den andres (skördarens) spår är band + klar där skotaren kört, eget spår är "ute" utanför skördarens', () => {
    const { k, ut } = ritning({ roll: 'skotare', andras: [linje(10)], live: punkter(10) });
    act(() => ut().ritaKorvySpar());
    const andras = data(k, 'hyttspar-andras-source')!, egen = data(k, 'hyttspar-egen-source')!;
    expect(andras.every((f) => f.properties.band === 'skordare')).toBe(true);
    expect(andras.some((f) => f.properties.klar === true)).toBe(true);   // skotarens live-spår täcker skördarens linje
    expect(egen).toEqual([]);   // …och skotaren har inget "eget" band där skördaren redan kört
    const b = ritning({ roll: 'skotare', andras: [linje(10)], live: punkter(10, LNG0 + 0.001) });
    act(() => b.ut().ritaKorvySpar());
    const ute = data(b.k, 'hyttspar-egen-source')!;
    expect(ute.length).toBeGreaterThan(0);
    expect(ute.every((f) => f.properties.ute === true && f.properties.band === undefined && f.properties.klar === undefined)).toBe(true);   // skotarens eget ljusa band, aldrig skördarens lila
  });
  it('skördare: den andres spår ritas som "ute" bara där varken live-spåret eller historiken kört', () => {
    const a = ritning({ hist: [linje(10, LNG0 + 0.001)], andras: [linje(10, LNG0 + 0.001)] });
    act(() => a.ut().ritaKorvySpar());
    expect(data(a.k, 'hyttspar-andras-source')).toEqual([]);   // täckt av tidigare dagars spår
    const b = ritning({ andras: [linje(10, LNG0 + 0.001)] });
    act(() => b.ut().ritaKorvySpar());
    expect(data(b.k, 'hyttspar-andras-source')!.length).toBe(1);
  });
  it('tidigare dagar delas mot den andres spår: skördaren får klar, skotaren "ute"', () => {
    const a = ritning({ hist: [linje(10)], andras: [linje(10)] });
    act(() => a.ut().ritaKorvySpar());
    expect(data(a.k, 'hyttspar-hist-source')!.some((f) => f.properties.klar === true)).toBe(true);
    const b = ritning({ roll: 'skotare', hist: [linje(10, LNG0 + 0.002)], andras: [linje(10)] });
    act(() => b.ut().ritaKorvySpar());
    const h = data(b.k, 'hyttspar-hist-source')!;
    expect(h.length).toBeGreaterThan(0); expect(h.every((f) => f.properties.ute === true)).toBe(true);
  });
  it('okänd roll: alla tre källor töms', () => {
    const { k, ut } = ritning({ roll: null, hist: [linje(10)], andras: [linje(10)] });
    act(() => ut().ritaKorvySpar());
    for (const id of ['hyttspar-egen-source', 'hyttspar-hist-source', 'hyttspar-andras-source']) expect(data(k, id)).toEqual([]);
  });
  it('historikens delning räknas EN gång per (historik, andras): samma listor ger samma resultat, nya listor räknas om', () => {
    const { k, refs, ut } = ritning({ hist: [linje(10)], andras: [linje(10)] });
    act(() => ut().ritaKorvySpar());
    const forsta = data(k, 'hyttspar-hist-source')!;
    refs.hyttsparPointsRef.current = punkter(20);   // live ändras, historiken inte
    act(() => ut().ritaKorvySpar());
    expect(data(k, 'hyttspar-hist-source')).toBe(forsta);   // samma array = återanvänd, inte omräknad
    refs.andrasLinjerRef.current = [linje(10, LNG0 + 0.003)];   // den andres linjer byts → delningen mot historiken räknas om
    act(() => ut().ritaKorvySpar());
    const efter = data(k, 'hyttspar-hist-source')!;
    expect(efter).not.toBe(forsta);
    expect(efter.every((f) => f.properties.klar === false)).toBe(true);
  });
  it('byts historiken (men inte den andres linjer) räknas delningen om', () => {
    const { k, refs, ut } = ritning({ hist: [linje(10)], andras: [linje(10)] });
    act(() => ut().ritaKorvySpar());
    const forsta = data(k, 'hyttspar-hist-source')!;
    expect(forsta.some((f) => f.properties.klar === true)).toBe(true);
    refs.egetHistLinjerRef.current = [linje(10, LNG0 + 0.005)];   // ny historik, samma andras-lista
    act(() => ut().ritaKorvySpar());
    const efter = data(k, 'hyttspar-hist-source')!;
    expect(efter).not.toBe(forsta);
    expect(efter.every((f) => f.properties.klar === false)).toBe(true);
    expect(efter[0].geometry.coordinates[0][0]).toBeCloseTo(LNG0 + 0.005, 4);
  });
  it('utan karta ritas inget och inget kastas; ett fel i ritningen loggas och sväljs', () => {
    const tyst = vi.spyOn(console, 'error').mockImplementation(() => {});
    const a = ritning({ map: null });
    expect(() => act(() => a.ut().ritaKorvySpar())).not.toThrow();
    expect(tyst).not.toHaveBeenCalled();   // en saknad karta är inget fel — inget ska ens försöka läsa den
    tyst.mockRestore();
    const fel = vi.spyOn(console, 'error').mockImplementation(() => {});
    const b = ritning({ map: { getSource: () => { throw new Error('källan kastade'); } } });
    expect(() => act(() => b.ut().ritaKorvySpar())).not.toThrow();
    expect(fel).toHaveBeenCalled();
    expect(String(fel.mock.calls[0][0])).toContain('[Hyttspår] ritning:');
  });
  it('ritningen rör aldrig rådatan (det som sparas och räknas)', () => {
    const live = punkter(12); const fore = JSON.stringify(live);
    const { refs, ut } = ritning({ live });
    act(() => ut().ritaKorvySpar());
    expect(refs.hyttsparPointsRef.current).toBe(live); expect(JSON.stringify(live)).toBe(fore);
  });
  it('källa som saknas i kartan hoppas över utan fel (kartan kan sakna lagret)', () => {
    const fel = vi.spyOn(console, 'error').mockImplementation(() => {});
    const k = kartaMed(['hyttspar-hist-source']);   // egen- och andras-källan saknas, historiken finns
    const { ut } = ritning({ map: k.map, hist: [linje(10)] });
    expect(() => act(() => ut().ritaKorvySpar())).not.toThrow();
    expect(fel).not.toHaveBeenCalled();   // en källa som saknas hoppas över tyst…
    expect(k.kallor['hyttspar-hist-source'].setData).toHaveBeenCalledTimes(1);   // …och de andra skrivs ändå
  });
});

describe('useKorvySparRitning — uppdateraHyttsparLager (högst var 3:e sekund)', () => {
  it('första anropet ritar direkt, ett till inom 3 s väntar och ritar en gång när tiden gått, flera anrop under väntan ger EN ritning', () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-16T08:00:00Z'));
    const { k, ut } = ritning();
    const ritningar = () => k.kallor['hyttspar-egen-source'].setData.mock.calls.length;
    act(() => ut().uppdateraHyttsparLager());
    expect(ritningar()).toBe(1);
    vi.advanceTimersByTime(1000);
    act(() => { ut().uppdateraHyttsparLager(); ut().uppdateraHyttsparLager(); ut().uppdateraHyttsparLager(); });
    expect(ritningar()).toBe(1);   // väntar
    act(() => { vi.advanceTimersByTime(1999); });
    expect(ritningar()).toBe(1);   // 2 999 ms sedan förra: ännu inte
    act(() => { vi.advanceTimersByTime(1); });
    expect(ritningar()).toBe(2);   // exakt 3 s efter förra ritningen
    act(() => ut().uppdateraHyttsparLager());
    expect(ritningar()).toBe(2);   // ny väntan startar, inte direkt
    act(() => { vi.advanceTimersByTime(3000); });
    expect(ritningar()).toBe(3);
  });
  it('efter 3 s utan anrop ritar nästa anrop direkt igen', () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-16T08:00:00Z'));
    const { k, ut } = ritning();
    act(() => ut().uppdateraHyttsparLager());
    vi.setSystemTime(new Date('2026-12-16T08:00:10Z'));
    act(() => ut().uppdateraHyttsparLager());
    expect(k.kallor['hyttspar-egen-source'].setData).toHaveBeenCalledTimes(2);
  });
});

function bas(over: any = {}) {
  const ritaKorvySpar = vi.fn();
  const setBas = vi.fn();
  const egetHistLinjerRef = { current: over.ref ?? [] as [number, number][][] };
  const st: any = { korvy: true, redo: true, objekt: { id: 'o1' }, roll: 'skordare', version: 0, ...over };
  let ver = st.version;
  const C = () => {
    useKorvySparBas({ korvyActive: st.korvy, mapLibreReady: st.redo, valtObjekt: st.objekt, hyttRoll: st.roll, hyttsparBasVersion: ver, ritaKorvySpar, egetHistLinjerRef, setHyttsparBasVersion: setBas });
    return null;
  };
  const el = document.createElement('div'); const root = createRoot(el); roots.push(root);
  const rita = () => act(() => { root.render(<C />); });
  rita();
  return { st, rita, ritaKorvySpar, setBas, egetHistLinjerRef, root, bump: () => { ver += 1; rita(); } };
}
const vantaDb = async () => { await act(async () => { await new Promise((r) => setTimeout(r, 0)); await new Promise((r) => setTimeout(r, 0)); }); };

describe('useKorvySparBas — redo-effekten', () => {
  it('ritar när körvyn är på och kartan redo; inte annars', async () => {
    const a = bas(); await vantaDb(); expect(a.ritaKorvySpar).toHaveBeenCalledTimes(1);
    const b = bas({ korvy: false }); await vantaDb(); expect(b.ritaKorvySpar).not.toHaveBeenCalled();
    const c = bas({ redo: false }); await vantaDb(); expect(c.ritaKorvySpar).not.toHaveBeenCalled();
  });
  it('ritar om när bas-versionen ändras (dagens inladdade punkter) och när objektet byts', async () => {
    const a = bas(); await vantaDb();
    const innan = a.ritaKorvySpar.mock.calls.length;
    a.bump(); await vantaDb();
    expect(a.ritaKorvySpar.mock.calls.length).toBe(innan + 1);
    a.st.objekt = { id: 'o2' }; a.rita(); await vantaDb();
    expect(a.ritaKorvySpar.mock.calls.length).toBe(innan + 2);
  });
});

describe('useKorvySparBas — tidigare dagars eget spår', () => {
  const idag = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm' }).format(new Date());
  it('läser hyttspar för objekt + roll, filtrerar bort dagens EGNA rad, skriver rensade linjer och bumpar bas-versionen', async () => {
    db.st.svar = () => ({ data: [
      { objekt_id: 'o1', datum: '2026-11-29', points: punkter(10) },
      { objekt_id: 'o1', datum: idag(), points: punkter(10, LNG0 + 0.01) },   // dagens egna = live-lagret
    ], error: null });
    const a = bas(); await vantaDb();
    const q = db.fragor[0];
    expect(q.t).toBe('hyttspar'); expect(q.s).toBe('objekt_id, datum, points');
    expect(q.filter).toEqual([['in', 'objekt_id', ['o1']], ['eq', 'roll', 'skordare']]);
    expect(a.egetHistLinjerRef.current).toHaveLength(1);   // bara 29 nov
    expect(a.egetHistLinjerRef.current[0][0][0]).toBeCloseTo(LNG0, 4);
    expect(a.setBas).toHaveBeenCalledTimes(1);
    expect(a.setBas.mock.calls[0][0](4)).toBe(5);   // v => v + 1
  });
  it('varje tidigare dag blir sin egen linje (cache-nyckeln har datum): två dagar med lika många punkter blandas inte ihop', async () => {
    db.st.svar = () => ({ data: [
      { objekt_id: 'ox', datum: '2026-11-26', points: punkter(10) },
      { objekt_id: 'ox', datum: '2026-11-27', points: punkter(10, LNG0 + 0.005) },
    ], error: null });
    const a = bas({ objekt: { id: 'ox' } }); await vantaDb();
    expect(a.egetHistLinjerRef.current).toHaveLength(2);
    expect(a.egetHistLinjerRef.current[0][0][0]).toBeCloseTo(LNG0, 4);
    expect(a.egetHistLinjerRef.current[1][0][0]).toBeCloseTo(LNG0 + 0.005, 4);
  });
  it('GROT-/energijobb i skördarrollen läser också virkesobjektets rader (och rader på det objektet filtreras inte bort för dagens datum)', async () => {
    db.st.svar = () => ({ data: [{ objekt_id: 'virke', datum: idag(), points: punkter(10) }], error: null });
    const a = bas({ objekt: { id: 'grot', hor_till_objekt_id: 'virke' } }); await vantaDb();
    expect(db.fragor[0].filter[0]).toEqual(['in', 'objekt_id', ['grot', 'virke']]);
    expect(a.egetHistLinjerRef.current).toHaveLength(1);
  });
  it('skotare läser bara sitt eget objekt, även om objektet hör till ett virkesobjekt', async () => {
    bas({ roll: 'skotare', objekt: { id: 'grot', hor_till_objekt_id: 'virke' } }); await vantaDb();
    expect(db.fragor[0].filter).toEqual([['in', 'objekt_id', ['grot']], ['eq', 'roll', 'skotare']]);
  });
  it('körvyn av, objekt eller roll saknas: ingen läsning och historiken töms', async () => {
    const ref = [linje(10)];
    const a = bas({ korvy: false, ref }); await vantaDb();
    expect(db.fragor).toHaveLength(0); expect(a.egetHistLinjerRef.current).toEqual([]);
    const b = bas({ roll: null }); await vantaDb(); expect(db.fragor).toHaveLength(0);
    const c = bas({ objekt: null }); await vantaDb(); expect(db.fragor).toHaveLength(0); expect(c.setBas).not.toHaveBeenCalled();
  });
  it('ett svar som kommer efter avmontering skrivs inte (avbruten)', async () => {
    let lamna: (v: any) => void = () => {};
    db.st.svar = () => new Promise((r) => { lamna = r; }) as any;
    const a = bas(); await vantaDb();
    act(() => a.root.unmount()); roots = roots.filter((r) => r !== a.root);
    lamna({ data: [{ objekt_id: 'o1', datum: '2026-11-29', points: punkter(10) }], error: null }); await vantaDb();
    expect(a.egetHistLinjerRef.current).toEqual([]); expect(a.setBas).not.toHaveBeenCalled();
  });
  it('ett kastat fel loggas och fäller inget', async () => {
    const fel = vi.spyOn(console, 'error').mockImplementation(() => {});
    db.st.svar = () => { throw new Error('nät'); };
    const a = bas(); await vantaDb();
    expect(fel.mock.calls.some((c) => String(c[0]).includes('[Hyttspår] eget-historik:'))).toBe(true);
    expect(a.setBas).not.toHaveBeenCalled();
  });
  it('effekterna går i ordning: redo-ritning först, sedan historikens läsning', async () => {
    const ordning: string[] = [];
    db.st.svar = () => { ordning.push('lasning'); return { data: [], error: null }; };
    const a = bas(); a.ritaKorvySpar.mockImplementation(() => { ordning.push('rita'); });
    a.rita(); a.bump(); await vantaDb();
    expect(ordning[0]).toBe('rita');   // vid nästa ritning (bump) ritar redo-effekten före en ny läsning
  });
});

function andras(over: any = {}) {
  const k = kartaMed(['hyttspar-andras-source']);
  const ritaKorvySpar = vi.fn();
  const refs = { andrasLinjerRef: { current: over.linjer ?? [] as any[] }, andrasFeaturesRef: { current: over.features ?? [] as any[] } };
  const st: any = { korvy: true, objekt: { id: 'o1' }, roll: 'skordare', map: k.map, ...over };
  let ut: any;
  const C = () => { ut = useAndrasSpar({ korvyActive: st.korvy, valtObjekt: st.objekt, hyttRoll: st.roll, mapInstanceRef: { current: st.map }, ...refs, ritaKorvySpar }); return null; };
  const el = document.createElement('div'); const root = createRoot(el); roots.push(root);
  const rita = () => act(() => { root.render(<C />); });
  rita();
  return { k, st, refs, ritaKorvySpar, rita, ut: () => ut, root };
}

describe('useAndrasSpar', () => {
  it('andrasRoll är den andra rollen', () => {
    expect(andras({ roll: 'skordare' }).ut().andrasRoll).toBe('skotare');
    expect(andras({ roll: 'skotare' }).ut().andrasRoll).toBe('skordare');
    expect(andras({ roll: null }).ut().andrasRoll).toBeNull();
    expect(andras({ roll: 'okand' }).ut().andrasRoll).toBeNull();
  });
  it('körvyn öppnas: hämtar den andra rollens rader, lägger rensade linjer i ref:en och ritar', async () => {
    db.st.svar = () => ({ data: [{ datum: '2026-11-29', points: punkter(10) }, { datum: '2026-11-28', points: punkter(10, LNG0 + 0.002) }], error: null });
    const a = andras(); await vantaDb();
    expect(db.fragor[0].filter).toEqual([['eq', 'objekt_id', 'o1'], ['eq', 'roll', 'skotare']]);
    expect(db.fragor[0].s).toBe('datum, points');
    expect(a.refs.andrasLinjerRef.current).toHaveLength(2);
    expect(a.refs.andrasFeaturesRef.current).toEqual([]);   // skotarens spår ligger inte i lass-logikens features (bara skördarens)
    expect(a.ritaKorvySpar).toHaveBeenCalledTimes(1);
  });
  it('skotarens körvy: skördarens linjer läggs också som features till lass-logiken', async () => {
    db.st.svar = () => ({ data: [{ datum: '2026-11-29', points: punkter(10) }], error: null });
    const a = andras({ roll: 'skotare' }); await vantaDb();
    expect(db.fragor[0].filter).toEqual([['eq', 'objekt_id', 'o1'], ['eq', 'roll', 'skordare']]);
    expect(a.refs.andrasFeaturesRef.current).toHaveLength(1);
    expect(a.refs.andrasFeaturesRef.current[0]).toMatchObject({ type: 'Feature', geometry: { type: 'LineString' }, properties: {} });
    expect(a.refs.andrasFeaturesRef.current[0].geometry.coordinates).toBe(a.refs.andrasLinjerRef.current[0]);
  });
  it('GROT-jobb som skotare: virkesobjektets skördarspår läggs till (som den andres spår)', async () => {
    db.st.svar = (q: any) => ({ data: q.filter[0][2] === 'virke' ? [{ datum: '2026-11-20', points: punkter(10, LNG0 + 0.004) }] : [{ datum: '2026-11-29', points: punkter(10) }], error: null });
    const a = andras({ roll: 'skotare', objekt: { id: 'grot', hor_till_objekt_id: 'virke' } }); await vantaDb();
    expect(db.fragor.map((q) => q.filter[0][2])).toEqual(['grot', 'virke']);
    expect(a.refs.andrasLinjerRef.current).toHaveLength(2);
    expect(a.refs.andrasFeaturesRef.current).toHaveLength(2);
  });
  it('GROT-jobb som skördare: ingen extra läsning (virkesobjektet läses bara för skotarens "andra" = skördare)', async () => {
    andras({ roll: 'skordare', objekt: { id: 'grot', hor_till_objekt_id: 'virke' } }); await vantaDb();
    expect(db.fragor).toHaveLength(1);
  });
  it('ett läsfel loggas, ritar inte och lämnar listorna orörda', async () => {
    const fel = vi.spyOn(console, 'error').mockImplementation(() => {});
    db.st.svar = () => ({ data: null, error: { message: 'RLS' } });
    const a = andras({ linjer: [linje(10)] }); await vantaDb();
    expect(fel.mock.calls.some((c) => String(c[0]).includes('[Hyttspår] andras-hämtning:'))).toBe(true);
    expect(a.ritaKorvySpar).not.toHaveBeenCalled();
    expect(a.refs.andrasLinjerRef.current).toHaveLength(1);
  });
  it('ett kastat fel loggas och fäller inget', async () => {
    const fel = vi.spyOn(console, 'error').mockImplementation(() => {});
    db.st.svar = () => { throw new Error('nät'); };
    const a = andras(); await vantaDb();
    expect(fel.mock.calls.some((c) => String(c[0]).includes('[Hyttspår] andras-undantag:'))).toBe(true);
    expect(a.ritaKorvySpar).not.toHaveBeenCalled();
  });
  it('körvyn stängd: listorna töms och källan nollställs, ingen läsning', async () => {
    const a = andras({ korvy: false, linjer: [linje(10)], features: [{}] }); await vantaDb();
    expect(db.fragor).toHaveLength(0);
    expect(a.refs.andrasLinjerRef.current).toEqual([]); expect(a.refs.andrasFeaturesRef.current).toEqual([]);
    expect(a.k.kallor['hyttspar-andras-source'].setData).toHaveBeenCalledWith({ type: 'FeatureCollection', features: [] });
  });
  it('utan karta när körvyn stängs: inget kastas', async () => {
    const a = andras({ korvy: false, map: null }); await vantaDb();
    expect(a.refs.andrasLinjerRef.current).toEqual([]);
  });
  it('stängs körvyn efteråt töms allt; den andra rollen saknas (okänd roll): ingen läsning', async () => {
    db.st.svar = () => ({ data: [{ datum: '2026-11-29', points: punkter(10) }], error: null });
    const a = andras(); await vantaDb();
    expect(a.refs.andrasLinjerRef.current).toHaveLength(1);
    a.st.korvy = false; a.rita(); await vantaDb();
    expect(a.refs.andrasLinjerRef.current).toEqual([]);
    const n = db.fragor.length;
    const b = andras({ roll: null }); await vantaDb();
    expect(db.fragor.length).toBe(n); expect(b.ut().andrasRoll).toBeNull();
  });
  it('utan objekt läses inget, inte ens vid ett handanrop', async () => {
    const a = andras({ objekt: {} }); await vantaDb();
    await act(async () => { await a.ut().hamtaAndrasSpar(); });
    expect(db.fragor).toHaveLength(0); expect(a.ritaKorvySpar).not.toHaveBeenCalled();
  });
  it('byts objektet medan körvyn är på hämtas den andra rollens spår för det nya objektet', async () => {
    db.st.svar = () => ({ data: [{ datum: '2026-11-29', points: punkter(10) }], error: null });
    const a = andras(); await vantaDb();
    expect(db.fragor.map((q) => q.filter[0][2])).toEqual(['o1']);
    a.st.objekt = { id: 'o2' }; a.rita(); await vantaDb();
    expect(db.fragor.map((q) => q.filter[0][2])).toEqual(['o1', 'o2']);
  });
  it('hamtaAndrasSpar går att anropa för hand (Uppdatera-raden i Lager) och hämtar om', async () => {
    db.st.svar = () => ({ data: [{ datum: '2026-11-29', points: punkter(10) }], error: null });
    const a = andras(); await vantaDb();
    const innan = db.fragor.length;
    await act(async () => { await a.ut().hamtaAndrasSpar(); });
    expect(db.fragor.length).toBe(innan + 1); expect(a.ritaKorvySpar).toHaveBeenCalledTimes(2);
  });
});
