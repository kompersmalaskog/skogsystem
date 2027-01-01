// @vitest-environment jsdom
// Körvyns larm och maskinpil på kartan (steg 3E-2, flyttade ordagrant ur components/planering/PlannerKarna.tsx): fällningscirkeln, larmets ringar, pulsen och maskin-source mot en fake-karta
// och en riktig GPS-butik. Det som golden i Chromium inte når utan en riktig larmsituation provas här: varje villkor för vad som skrivs, och att en GPS-fix skriver om cirkeln och pilen.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { useKorvyLarmKarta } from './useKorvyLarmKarta';
import { skapaGpsLive } from '../gpsLive';
import { NEUTRAL } from '../larm/fallning';
import { PULS_KALLA, PULS_MAX_MS, PULS_OM_MS, PULS_PERIOD_MS, PULS_YTTERLAGEN } from '../larm/pulsKarta';
import { sattMatt, taMinut } from '../fart/matt';
import { FALL_KALLA } from '../larm/fallningKarta';
import { fastighetsCirkelPaint } from '@/lib/fastighetsgransKarta';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

/** Minimal MapLibre-lik med geojson-källor (setData loggas) och lager med paint. */
function fakeKarta(kallor: string[], lager: string[]) {
  const data = new Map<string, any>();
  const skrivningar = new Map<string, number>();
  const kalla = (id: string) => ({ setData: (d: any) => { data.set(id, d); skrivningar.set(id, (skrivningar.get(id) ?? 0) + 1); } });
  const srcs = new Map(kallor.map((k) => [k, kalla(k)]));
  const paint = new Map<string, Record<string, any>>(lager.map((l) => [l, {}]));
  const anrop: string[] = [];
  return {
    data, skrivningar, paint, anrop,
    getSource: (id: string) => srcs.get(id),
    getLayer: (id: string) => (paint.has(id) ? { id } : undefined),
    setPaintProperty: (id: string, k: string, v: any) => { if (!paint.has(id)) throw new Error('inget lager ' + id); paint.get(id)![k] = v; anrop.push(`${id}:${k}`); },
  };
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
  return { byt: (d: Partial<P>) => { h.p = { ...h.p, ...d }; rita(); }, avmontera: () => act(() => root.unmount()) };
}
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { for (const r of roots) { try { act(() => r.unmount()); } catch { /* redan avmonterad */ } } roots = []; vi.useRealTimers(); });

const PULSLAGER = Object.keys(PULS_YTTERLAGEN);
const KALLOR = ['larm-ring-source', PULS_KALLA, FALL_KALLA, 'gps-radie-source', 'maskin-source'];
const LAGER = ['gps-radie-line', ...PULSLAGER];
const circlePolygon = vi.fn((lat: number, lon: number, r: number, seg = 16): [number, number][][] => [Array.from({ length: seg + 1 }, (_, i) => [lon + i * 1e-5, lat + r * 1e-6] as [number, number])]);

function bas(karta: Karta | null, d: any = {}) {
  const gps = skapaGpsLive();
  return {
    mapInstanceRef: { current: karta }, mapLibreReady: true, gps, korvyActive: true, skotarKorvy: false,
    fall: NEUTRAL, fgFall: false,
    larm: { ringar: [], puls: null } as any, ytaPuls: null, circlePolygon, liveKorvyHeading: () => 123,
    gpsFixFarsk: true, testlage: null, gpsKallaTyp: 'serial', serialGpsAktiv: true, maskinlage: true, kartlageEff: 'folj', kartRoterar: false, deviceHeading: 0,
    ...d,
  };
}
const fix = (p: ReturnType<typeof bas>, lat = 56.3, lon = 14.5) => act(() => p.gps.satt({ pos: { lat, lon }, noggrannhet: 4, kurs: 90, fixAt: Date.now() }));

describe('larmets ringar', () => {
  const ring = (id: string, geo: any) => ({ id, farg: '#f00', steg: 1, grupp: 'fara', roll: 'stor', geometri: geo });
  const punkt = { type: 'Point', coordinates: [14.5, 56.3] };
  it('skriver ringarna med egenskaperna id/farg/steg/grupp/roll, hoppar över dem utan geometri och tömmer när körvyn är av', () => {
    const karta = fakeKarta(KALLOR, LAGER);
    const p = bas(karta, { larm: { ringar: [ring('a', punkt), ring('b', null)], puls: null } });
    const { byt } = montera(useKorvyLarmKarta, p);
    expect(karta.data.get('larm-ring-source').features).toEqual([{ type: 'Feature', properties: { id: 'a', farg: '#f00', steg: 1, grupp: 'fara', roll: 'stor' }, geometry: punkt }]);
    byt({ korvyActive: false });
    expect(karta.data.get('larm-ring-source').features).toEqual([]);
  });
  it('skriver om ringarna när larmets ringar byts (ny geometri, nytt steg)', () => {
    const karta = fakeKarta(KALLOR, LAGER);
    const { byt } = montera(useKorvyLarmKarta, bas(karta, { larm: { ringar: [ring('a', punkt)], puls: null } }));
    expect(karta.data.get('larm-ring-source').features[0].properties.id).toBe('a');
    byt({ larm: { ringar: [{ ...ring('b', punkt), steg: 2 }], puls: null } as any });
    expect(karta.data.get('larm-ring-source').features.map((f: any) => [f.properties.id, f.properties.steg])).toEqual([['b', 2]]);
    byt({ larm: { ringar: [], puls: null } as any });
    expect(karta.data.get('larm-ring-source').features).toEqual([]);
  });
  it('gör ingenting utan karta, utan klar karta eller utan källa', () => {
    const utanKalla = fakeKarta([], LAGER);
    expect(() => montera(useKorvyLarmKarta, bas(utanKalla))).not.toThrow();
    expect(utanKalla.data.size).toBe(0);
    expect(() => montera(useKorvyLarmKarta, bas(null))).not.toThrow();
    const ejKlar = fakeKarta(KALLOR, LAGER);
    montera(useKorvyLarmKarta, bas(ejKlar, { mapLibreReady: false }));
    expect(ejKlar.data.size).toBe(0);
  });
});

describe('fällningscirkeln', () => {
  const grupp = { grupp: 'natur', farg: '#30d158', opacitet: 0.9, orsaker: [{ id: 'o', namn: 'Hänsyn 4', avstandM: 10, geometri: { type: 'Point', coordinates: [14.5, 56.3] } }] } as any;
  it('syns bara för skördaren, med position och något skyddsvärt: 49 hörn (48 segment) och gruppens färg i paint', () => {
    const karta = fakeKarta(KALLOR, LAGER);
    const p = bas(karta, { fall: grupp });
    montera(useKorvyLarmKarta, p);
    fix(p);
    expect(circlePolygon).toHaveBeenLastCalledWith(56.3, 14.5, 30, 48);
    expect(karta.data.get('gps-radie-source').features[0].geometry.coordinates[0]).toHaveLength(49);
    expect(karta.paint.get('gps-radie-line')).toMatchObject({ 'line-color': '#30d158', 'line-opacity': 0.9, 'line-width': 4 });
    expect(karta.data.get(FALL_KALLA).features).toHaveLength(1);
  });
  it('en fastighetsgräns utan annan orsak ger fastighetscirkeln (vit, streckad)', () => {
    const karta = fakeKarta(KALLOR, LAGER);
    const p = bas(karta, { fgFall: true });
    montera(useKorvyLarmKarta, p);
    fix(p);
    expect(karta.data.get('gps-radie-source').features).toHaveLength(1);
    expect(karta.paint.get('gps-radie-line')!['line-opacity']).toBeGreaterThan(0);
    expect(karta.paint.get('gps-radie-line')!['line-dasharray']).toEqual([2, 2]);
    expect(karta.paint.get('gps-radie-line')).toMatchObject(fastighetsCirkelPaint(true));   // exakt fastighetsgränsens stil, inte fällningens neutrala
  });
  it('skotaren, ingen position, ingenting att visa eller körvyn av ger tom källa och osynlig linje', () => {
    for (const d of [{ skotarKorvy: true, fall: grupp }, { fall: NEUTRAL }, { korvyActive: false, fall: grupp }]) {
      const karta = fakeKarta(KALLOR, LAGER);
      const p = bas(karta, d);
      montera(useKorvyLarmKarta, p);
      fix(p);
      expect(karta.data.get('gps-radie-source').features, JSON.stringify(Object.keys(d))).toEqual([]);
      expect(karta.paint.get('gps-radie-line')!['line-opacity']).toBe(0);
    }
    const karta = fakeKarta(KALLOR, LAGER);
    montera(useKorvyLarmKarta, bas(karta, { fall: grupp }));
    expect(karta.data.get('gps-radie-source').features).toEqual([]);   // ingen position än
  });
  it('flyttar cirkeln vid nästa fix utan att sidan renderas om', () => {
    const karta = fakeKarta(KALLOR, LAGER);
    const p = bas(karta, { fall: grupp });
    montera(useKorvyLarmKarta, p);
    fix(p, 56.3, 14.5);
    fix(p, 56.31, 14.51);
    expect(karta.data.get('gps-radie-source').features[0].geometry.coordinates[0][0][0]).toBeCloseTo(14.51, 3);
  });
});

describe('maskinens punkt och pil', () => {
  it('Point med kursen ur liveKorvyHeading och läget ur maskinPilLage (färsk, bra), uppdateras vid varje fix', () => {
    const karta = fakeKarta(KALLOR, LAGER);
    const p = bas(karta, { gpsFixFarsk: true });
    montera(useKorvyLarmKarta, p);
    expect(karta.data.has('maskin-source')).toBe(false);   // ingen position än
    fix(p, 56.3, 14.5);
    expect(karta.data.get('maskin-source').features).toEqual([{ type: 'Feature', properties: { heading: 123, lage: 'bra' }, geometry: { type: 'Point', coordinates: [14.5, 56.3] } }]);
    fix(p, 56.4, 14.6);
    expect(karta.data.get('maskin-source').features[0].geometry.coordinates).toEqual([14.6, 56.4]);
  });
  it('gammal fix = läget "gammal", grov noggrannhet = "grov", testläge ignorerar noggrannheten, och inget skrivs när körvyn är av', () => {
    const k1 = fakeKarta(KALLOR, LAGER); const p1 = bas(k1, { gpsFixFarsk: false });
    montera(useKorvyLarmKarta, p1); fix(p1);
    expect(k1.data.get('maskin-source').features[0].properties.lage).toBe('gammal');
    const k2 = fakeKarta(KALLOR, LAGER); const p2 = bas(k2);
    montera(useKorvyLarmKarta, p2); act(() => p2.gps.satt({ pos: { lat: 56.3, lon: 14.5 }, noggrannhet: 40 }));
    expect(k2.data.get('maskin-source').features[0].properties.lage).toBe('grov');
    const k3 = fakeKarta(KALLOR, LAGER); const p3 = bas(k3, { testlage: { maskinId: 'x', etikett: 'x' } });
    montera(useKorvyLarmKarta, p3); act(() => p3.gps.satt({ pos: { lat: 56.3, lon: 14.5 }, noggrannhet: 40 }));
    expect(k3.data.get('maskin-source').features[0].properties.lage).toBe('bra');
    const k4 = fakeKarta(KALLOR, LAGER); const p4 = bas(k4, { korvyActive: false });
    montera(useKorvyLarmKarta, p4); fix(p4);
    expect(k4.data.has('maskin-source')).toBe(false);
  });
});

describe('pilen följer testläget och kartans riktning', () => {
  it('testläget räknas som färsk position också när fixen är gammal (maskinPilLage farsk = gpsFixFarsk || testlage)', () => {
    const karta = fakeKarta(KALLOR, LAGER);
    const p = bas(karta, { gpsFixFarsk: false, testlage: { maskinId: 'x', etikett: 'x' } });
    montera(useKorvyLarmKarta, p); fix(p);
    expect(karta.data.get('maskin-source').features[0].properties.lage).toBe('bra');
  });
  it('skriver om pilen när kartans riktning ändras (deviceHeading/kartRoterar), utan ny fix', () => {
    const karta = fakeKarta(KALLOR, LAGER);
    let kurs = 10;
    const p = bas(karta, { liveKorvyHeading: () => kurs });
    const { byt } = montera(useKorvyLarmKarta, p); fix(p);
    expect(karta.data.get('maskin-source').features[0].properties.heading).toBe(10);
    kurs = 200; byt({ deviceHeading: 200 });
    expect(karta.data.get('maskin-source').features[0].properties.heading).toBe(200);
    kurs = 50; byt({ kartRoterar: true });
    expect(karta.data.get('maskin-source').features[0].properties.heading).toBe(50);
  });
});

describe('pulsen på det stora larmets objekt', () => {
  const puls = { id: 'p1', farg: '#f00', geometri: { type: 'Point', coordinates: [14.5, 56.3] } } as any;
  it('skriver datan en gång (samma data skrivs inte om vid nästa fix) och byter när pulsen byts; ytaPuls används när larmet inte har någon', () => {
    const karta = fakeKarta(KALLOR, LAGER);
    const p = bas(karta, { larm: { ringar: [], puls } });
    const { byt } = montera(useKorvyLarmKarta, p);
    expect(karta.skrivningar.get(PULS_KALLA)).toBe(1);
    fix(p); fix(p, 56.3, 14.5);
    expect(karta.skrivningar.get(PULS_KALLA)).toBe(1);
    byt({ larm: { ringar: [], puls: null } as any, ytaPuls: { ...puls, id: 'yta' } });
    expect(karta.data.get(PULS_KALLA).features[0].properties.id).toBe('yta');
    byt({ ytaPuls: null });
    expect(karta.data.get(PULS_KALLA).features).toEqual([]);
  });
  it('ingen puls skrivs och ingen andning startar när körvyn är av, också om larmet har en puls', () => {
    const karta = fakeKarta(KALLOR, LAGER);
    const p = bas(karta, { korvyActive: false, larm: { ringar: [], puls }, ytaPuls: { ...puls, id: 'yta' } });
    montera(useKorvyLarmKarta, p);
    fix(p);
    expect(karta.data.get(PULS_KALLA)?.features ?? []).toEqual([]);
    act(() => { vi.advanceTimersByTime(3000); });
    expect(karta.anrop.some((a) => a.startsWith(PULSLAGER[0] + ':'))).toBe(false);
  });
  it('en pulserande puls startar andningen (paint skrivs, stoppar när pulsen går), och är stilla på mitten vid minskad rörelse', () => {
    const karta = fakeKarta(KALLOR, LAGER);
    const { byt } = montera(useKorvyLarmKarta, bas(karta, { larm: { ringar: [], puls } }));
    expect(karta.anrop.some((a) => a.startsWith(PULSLAGER[0] + ':'))).toBe(true);
    const n = karta.anrop.length;
    act(() => { vi.advanceTimersByTime(2000); });
    expect(karta.anrop.length).toBeGreaterThan(n);   // andningen går vidare
    byt({ larm: { ringar: [], puls: null } as any });
    const stopp = karta.anrop.length;
    act(() => { vi.advanceTimersByTime(5000); });
    expect(karta.anrop.length).toBe(stopp);           // och stannar
    const k2 = fakeKarta(KALLOR, LAGER);
    (window as any).matchMedia = () => ({ matches: true });
    montera(useKorvyLarmKarta, bas(k2, { larm: { ringar: [], puls } }));
    const n2 = k2.anrop.length;
    act(() => { vi.advanceTimersByTime(5000); });
    expect(k2.anrop.length).toBe(n2);                 // stilla
    delete (window as any).matchMedia;
  });
});

describe('pulsen andas några sekunder och står sedan stilla (H8, N Rimshult: en puls som aldrig slutar höll kartan i ständig omritning)', () => {
  const puls = (id: string) => ({ id, farg: '#f00', geometri: { type: 'Point', coordinates: [14.5, 56.3] } } as any);
  const mitt = (lager: string, k: string) => { const [lo, hi] = (PULS_YTTERLAGEN as any)[lager][k] as [number, number]; return (lo + hi) / 2; };
  afterEach(() => { sattMatt(false); });

  it('andas högst PULS_MAX_MS (+ en halvperiod till nästa ytterläge), står sedan på mitten och skriver inget mer till kartan', () => {
    const karta = fakeKarta(KALLOR, LAGER);
    montera(useKorvyLarmKarta, bas(karta, { larm: { ringar: [], puls: puls('a') } }));
    act(() => { vi.advanceTimersByTime(PULS_MAX_MS + PULS_PERIOD_MS); });
    const klart = karta.anrop.length;
    expect(klart).toBeGreaterThan(0);
    for (const lager of PULSLAGER) for (const k of Object.keys((PULS_YTTERLAGEN as any)[lager])) expect(karta.paint.get(lager)![k], `${lager}:${k} står på mitten`).toBe(mitt(lager, k));
    act(() => { vi.advanceTimersByTime(60_000); });
    expect(karta.anrop.length, 'inga skrivningar alls efter att tiden gått ut — ingen övergång, ingen omritning').toBe(klart);
  });

  it('ett NYTT stort larmobjekt andas igen; samma objekt som kommer tillbaka inom PULS_OM_MS gör det inte, men efter PULS_OM_MS gör det det', () => {
    const karta = fakeKarta(KALLOR, LAGER);
    const { byt } = montera(useKorvyLarmKarta, bas(karta, { larm: { ringar: [], puls: puls('a') } }));
    act(() => { vi.advanceTimersByTime(PULS_MAX_MS + PULS_PERIOD_MS); });
    const efterA = karta.anrop.length;
    byt({ larm: { ringar: [], puls: puls('b') } as any });
    act(() => { vi.advanceTimersByTime(3000); });
    expect(karta.anrop.length, 'b är ett nytt objekt: andas').toBeGreaterThan(efterA + 6);
    act(() => { vi.advanceTimersByTime(PULS_MAX_MS + PULS_PERIOD_MS); });
    byt({ larm: { ringar: [], puls: null } as any });
    const n1 = karta.anrop.length;
    byt({ larm: { ringar: [], puls: puls('a') } as any });
    act(() => { vi.advanceTimersByTime(4000); });
    expect(karta.anrop.length - n1, 'a igen inom en minut: bara stilla läge (en skrivning per egenskap), ingen andning').toBeLessThanOrEqual(PULSLAGER.length * 3);
    byt({ larm: { ringar: [], puls: null } as any });
    act(() => { vi.advanceTimersByTime(PULS_OM_MS); });
    const n2 = karta.anrop.length;
    byt({ larm: { ringar: [], puls: puls('a') } as any });
    act(() => { vi.advanceTimersByTime(3000); });
    expect(karta.anrop.length - n2, 'a efter en minut: andas igen').toBeGreaterThan(8);
  });

  it('loggar i mätningen: antal starter, hur länge kartan andades, att den stannade av tiden, och om ett stort larmobjekt fanns (v_pulsNu)', async () => {
    sattMatt(true);
    const karta = fakeKarta(KALLOR, LAGER);
    montera(useKorvyLarmKarta, bas(karta, { larm: { ringar: [], puls: puls('a') } }));
    act(() => { vi.advanceTimersByTime(PULS_MAX_MS + PULS_PERIOD_MS); });
    const m = await taMinut();
    expect(m.n.pulsStart).toBe(1);
    expect(m.n.pulsStilla).toBe(1);
    expect(m.n.pulsMs).toBeGreaterThanOrEqual(PULS_MAX_MS);
    expect(m.n.pulsMs).toBeLessThanOrEqual(PULS_MAX_MS + PULS_PERIOD_MS / 2 + 5);
    expect(m.vaxer.pulsNu, 'ett stort larmobjekt finns fortfarande (står stilla)').toBe(1);
  });

  it('stoppas pulsen av att objektet går bort räknas den tid kartan hann andas', async () => {
    sattMatt(true);
    const karta = fakeKarta(KALLOR, LAGER);
    const { byt } = montera(useKorvyLarmKarta, bas(karta, { larm: { ringar: [], puls: puls('a') } }));
    act(() => { vi.advanceTimersByTime(2500); });
    byt({ larm: { ringar: [], puls: null } as any });
    const m = await taMinut();
    expect(m.n.pulsStart).toBe(1);
    expect(m.n.pulsStilla ?? 0).toBe(0);
    expect(m.n.pulsMs).toBeGreaterThanOrEqual(2400);
    expect(m.n.pulsMs).toBeLessThan(PULS_MAX_MS);
    expect(m.vaxer.pulsNu).toBe(0);
  });
});

