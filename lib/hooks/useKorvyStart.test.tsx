// @vitest-environment jsdom
// Körvyns start- och GPS-vakter (steg 4A, flyttat ordagrant ur components/planering/PlannerKarna.tsx): skärmen hålls vaken, "GPS saknas" loggas (saknas / fix-tillbaka) och kollas var 5:e sekund,
// och maskindatorns startsekvens (svart → översikt → EN flyTo → landat) med sina sidoeffekter. Tillstånd och refar ägs av sidan; testet speglar det med riktiga useState/useRef.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act, useRef, useState } from 'react';

const wake = vi.hoisted(() => ({ ta: vi.fn(), slapp: vi.fn() }));
vi.mock('@/lib/skarmVaken', () => ({ hallSkarmenVakenIWebblasare: () => { wake.ta(); return wake.slapp; } }));
const logg = vi.hoisted(() => ({ rader: [] as [string, number][] }));
vi.mock('@/lib/gpsKalla', () => ({ loggaGps: (h: string, ms: number) => { logg.rader.push([h, ms]); } }));
const matning = vi.hoisted(() => ({ steg: [] as string[] }));
vi.mock('@/lib/maskinstartMatning', () => ({ markeraStart: (s: string) => { matning.steg.push(s); return null; } }));
const grund = vi.hoisted(() => ({ klart: null as null | (() => void), anrop: [] as any[] }));
vi.mock('@/lib/kartaLaddad', async (orig) => ({ ...(await orig<any>()), vantaPaGrundkarta: (m: any, o: any) => { grund.anrop.push(o); grund.klart = o.klart; } }));

import { useGpsVakter, useKorvyStart } from './useKorvyStart';
import { skapaGpsLive } from '../gpsLive';
import { gpsSaknas, GPS_SAKNAS_MS } from '../gpsSaknas';
import { FLY_MS, COVER_FADE_MS, REVEAL_MS } from '../maskinstart';
import { KORVY_OVERSIKT_ZOOM } from '../karta/korvyKonstanter';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let roots: Root[] = [];
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-15T10:00:00Z')); wake.ta.mockClear(); wake.slapp.mockClear(); logg.rader = []; matning.steg = []; grund.klart = null; grund.anrop = []; });
afterEach(() => { for (const r of roots) { try { act(() => r.unmount()); } catch { /* */ } } roots = []; vi.useRealTimers(); });

function montera<T>(Harness: () => any) {
  const el = document.createElement('div'); const root = createRoot(el); roots.push(root);
  const h: { ut: any } = { ut: null };
  const C = () => { h.ut = Harness(); return null; };
  act(() => { root.render(<C />); });
  return { h, rita: () => act(() => { root.render(<C />); }) };
}

describe('useGpsVakter — wake lock och "GPS saknas"', () => {
  function kor(start: { valtObjekt: any; korvyActive: boolean; gpsSaknasNu?: boolean; fix?: number | null; testlage?: boolean }) {
    const st: any = { ...start, gpsSaknasNu: start.gpsSaknasNu ?? false };
    const set = vi.fn((v: boolean) => { st.gpsSaknasNu = v; });
    const fixRef = { current: start.fix ?? null as number | null };
    const testRef = { current: !!start.testlage };
    const m = montera(() => { useGpsVakter({ valtObjekt: st.valtObjekt, korvyActive: st.korvyActive, gpsSaknasNu: st.gpsSaknasNu, setGpsSaknasNu: set, senasteGiltigFixRef: fixRef, testlageAktivRef: testRef }); return null; });
    return { st, set, fixRef, testRef, byt: (d: any) => { Object.assign(st, d); m.rita(); } };
  }
  it('skärmen hålls vaken så länge ett objekt eller körvyn är öppen och släpps annars', () => {
    const a = kor({ valtObjekt: null, korvyActive: false });
    expect(wake.ta).not.toHaveBeenCalled();
    a.byt({ valtObjekt: { id: 'o' } });
    expect(wake.ta).toHaveBeenCalledTimes(1);
    a.byt({ valtObjekt: null });
    expect(wake.slapp).toHaveBeenCalledTimes(1);
    a.byt({ korvyActive: true });
    expect(wake.ta).toHaveBeenCalledTimes(2);
  });
  it('"saknas" loggas en gång med tiden sedan sista giltiga fix, "fix-tillbaka" bara medan körvyn är öppen', () => {
    const nu = Date.now();
    const a = kor({ valtObjekt: { id: 'o' }, korvyActive: true, fix: nu - 90_000 });
    a.byt({ gpsSaknasNu: true });
    expect(logg.rader).toEqual([['saknas', 90_000]]);
    a.byt({ gpsSaknasNu: true });
    expect(logg.rader).toHaveLength(1);
    vi.advanceTimersByTime(4000);
    a.byt({ gpsSaknasNu: false });
    expect(logg.rader[1][0]).toBe('fix-tillbaka');
    expect(logg.rader[1][1]).toBeGreaterThanOrEqual(94_000);
  });
  it('fix-tillbaka loggas inte när körvyn stängts under avbrottet', () => {
    const a = kor({ valtObjekt: { id: 'o' }, korvyActive: true, fix: Date.now() - 70_000 });
    a.byt({ gpsSaknasNu: true });
    a.byt({ korvyActive: false });
    a.byt({ gpsSaknasNu: false });
    expect(logg.rader.map((r) => r[0])).toEqual(['saknas']);
  });
  it('utan känd fix räknas tiden från nu', () => {
    const a = kor({ valtObjekt: { id: 'o' }, korvyActive: true, fix: null });
    a.byt({ gpsSaknasNu: true });
    expect(logg.rader).toEqual([['saknas', 0]]);
  });
  it('kollas var 5:e sekund medan körvyn är öppen: ingen fix på över en minut → saknas; en färsk fix → inte', () => {
    const a = kor({ valtObjekt: { id: 'o' }, korvyActive: true, fix: null });
    vi.advanceTimersByTime(5000);
    expect(a.set).toHaveBeenLastCalledWith(false);
    vi.advanceTimersByTime(GPS_SAKNAS_MS + 5000);
    expect(a.set).toHaveBeenLastCalledWith(true);
    a.fixRef.current = Date.now();
    vi.advanceTimersByTime(5000);
    expect(a.set).toHaveBeenLastCalledWith(false);
    expect(gpsSaknas(Date.now(), a.fixRef.current, Date.now() - 1)).toBe(false);
  });
  it('testläget larmar aldrig, och en stängd körvy nollar och slutar kolla', () => {
    const a = kor({ valtObjekt: { id: 'o' }, korvyActive: true, fix: null, testlage: true });
    vi.advanceTimersByTime(GPS_SAKNAS_MS + 10_000);
    expect(a.set.mock.calls.every((c) => c[0] === false)).toBe(true);
    const b = kor({ valtObjekt: { id: 'o' }, korvyActive: true, fix: null });
    b.set.mockClear();
    b.byt({ korvyActive: false });
    expect(b.set).toHaveBeenCalledWith(false);
    b.set.mockClear();
    vi.advanceTimersByTime(20_000);
    expect(b.set).not.toHaveBeenCalled();
  });
});

describe('useGpsVakter — fler fall', () => {
  it('ett nytt avbrott loggas igen efter att fixen kommit tillbaka (minnet nollas)', () => {
    const st: any = { gpsSaknasNu: false };
    const m = montera(() => { useGpsVakter({ valtObjekt: { id: 'o' }, korvyActive: true, gpsSaknasNu: st.gpsSaknasNu, setGpsSaknasNu: () => {}, senasteGiltigFixRef: { current: Date.now() - 80_000 }, testlageAktivRef: { current: false } }); return null; });
    for (const v of [true, false, true]) { st.gpsSaknasNu = v; m.rita(); }
    expect(logg.rader.map((r) => r[0])).toEqual(['saknas', 'fix-tillbaka', 'saknas']);
  });
});

describe('useKorvyStart — startsekvensen', () => {
  function karta() {
    const jump: any[] = [], fly: any[] = [];
    return { jump, fly, resize: vi.fn(), jumpTo: (o: any) => jump.push(o), flyTo: (o: any) => fly.push(o), getContainer: () => ({ clientHeight: 800 }),
      getCenter: () => ({ lng: 14, lat: 56 }), getZoom: () => 10, getPitch: () => 0, getBearing: () => 0 };
  }
  function kor(d: any = {}) {
    const gps = skapaGpsLive();
    const map = d.map === undefined ? karta() : d.map;
    const berak = vi.fn((_o: any, roll: any) => (roll ? 1234 : null));
    const h: any = { p: { maskinlage: true, enhetMaskinId: 'R64428', enhetRoll: 'skordare', dimMaskiner: [{ maskin_id: 'R64428', visningsnamn: 'H8E -26', modell: 'H8E' }], valtObjekt: { id: 'o', lat: 56.3, lng: 14.5 },
      maskinSomParam: null, maskinSomBeslut: { typ: 'ingen' }, startHinderNu: null, mapLibreReady: true, ...d.p }, ut: null as any, st: null as any, ref: null as any };
    const setGpsFixFarsk = vi.fn();
    const m = montera(() => {
      const [startSekvensStart, setStartSekvensStart] = useState<number | null>(null);
      const [startSekvensNu, setStartSekvensNu] = useState(0);
      const [startKartaRedo, setStartKartaRedo] = useState<number | null>(null);
      const [startIngenKarta, setStartIngenKarta] = useState(false);
      const [startPosMs, setStartPosMs] = useState<number | null>(d.posMs !== undefined ? d.posMs : d.startPos ? Date.now() : null);
      const [startFlygStart, setStartFlygStart] = useState<number | null>(null);
      const [startDold, setStartDold] = useState(false);
      const startFasRef = useRef<any>(null), startKameraLasRef = useRef(false), startOversiktSattRef = useRef(false), startFlygGjordRef = useRef(false), startKameraAssertGjordRef = useRef(false), startFixFarskSattRef = useRef(false);
      const startPosRef = useRef<any>(d.startPos ?? null), oversiktKommerRef = useRef<any>(d.beslut === undefined ? 'nej' : d.beslut), flygVantarSedanRef = useRef<number | null>(null);
      const mapInstanceRef = useRef<any>(map), korvyZoomRef = useRef(0), korvyGrundzoomRef = useRef(d.grundzoom ?? 17.5);
      h.st = { nu: startSekvensNu, startSekvensStart, startKartaRedo, startFlygStart, startDold, startPosMs, startIngenKarta }; h.ref = { startFasRef, startKameraLasRef, startFlygGjordRef, korvyZoomRef, startKameraAssertGjordRef, startFixFarskSattRef };
      h.ut = useKorvyStart({ ...h.p, startSekvensStart, setStartSekvensStart, startSekvensNu, setStartSekvensNu, startKartaRedo, setStartKartaRedo, startIngenKarta, setStartIngenKarta, startPosMs, setStartPosMs,
        startFlygStart, setStartFlygStart, startDold, setStartDold, startFasRef, startKameraLasRef, startOversiktSattRef, startFlygGjordRef, startKameraAssertGjordRef, startFixFarskSattRef, startPosRef,
        oversiktKommerRef, flygVantarSedanRef, mapInstanceRef, gps, dotPadFrac: () => 0.33, korvyZoomRef, korvyGrundzoomRef, liveKartBearing: () => 77, setGpsFixFarsk, berakVolymKvar: berak });
      return null;
    });
    return { h, m, gps, map, setGpsFixFarsk, berak, byt: (x: any) => { h.p = { ...h.p, ...x }; m.rita(); }, tick: (ms: number) => act(() => { vi.advanceTimersByTime(ms); }) };
  }
  it('startar EN gång när maskinläget och maskinen är satta — fasen blir svart och mätningen noteras', () => {
    const k = kor();
    expect(k.h.st.startSekvensStart).toBe(Date.now());
    expect(k.h.ut.startFasNu).toBe('svart');
    expect(k.h.ref.startKameraLasRef.current).toBe(true);
    expect(k.h.ref.startFasRef.current).toBe('svart');
    expect(matning.steg).toEqual(['sekvensStart']);
    k.byt({}); k.byt({});
    expect(matning.steg).toEqual(['sekvensStart']);
  });
  it('startar inte utan maskinläge, utan maskin eller med ett hinder — hindret släpper svart direkt', () => {
    expect(kor({ p: { maskinlage: false } }).h.st.startSekvensStart).toBeNull();
    expect(kor({ p: { enhetMaskinId: null } }).h.st.startSekvensStart).toBeNull();
    const k = kor({ p: { startHinderNu: { orsak: 'x' } } });
    expect(k.h.st.startSekvensStart).toBeNull();
    expect(k.h.st.startIngenKarta).toBe(true);
  });
  it('maskinnamn och volym kvar följer registret och rollen — okänd roll ger ingen siffra', () => {
    const k = kor();
    expect(k.h.ut.startMaskinNamn).toBe('H8E -26');
    expect(k.h.ut.startM3Kvar).toBe(1234);
    k.byt({ enhetRoll: null });
    expect(k.h.ut.startM3Kvar).toBeNull();
    k.byt({ enhetMaskinId: null });
    expect(k.h.ut.startMaskinNamn).toBe('');
  });
  it('/maskin?som= täcker svart tills sekvensen startat, men inte vid avvisat/ingen beslut', () => {
    expect(kor({ p: { maskinlage: false, maskinSomParam: 'A1', maskinSomBeslut: { typ: 'testa' } } }).h.ut.maskinSomTackSvart).toBe(true);
    expect(kor({ p: { maskinlage: false, maskinSomParam: 'A1', maskinSomBeslut: { typ: 'avvisa' } } }).h.ut.maskinSomTackSvart).toBe(false);
    expect(kor({ p: { maskinSomParam: null } }).h.ut.maskinSomTackSvart).toBe(false);
    expect(kor({ p: { maskinSomParam: 'A1', maskinSomBeslut: { typ: 'testa' } } }).h.ut.maskinSomTackSvart).toBe(false);   // sekvensen har startat
  });
  it('klockan tickar var 250 ms medan overlayen lever och stannar när den är dold', () => {
    const k = kor();
    const t0 = Date.now();
    k.tick(1000);
    expect(k.h.ut.startFasNu).toBe('svart');
    // en karta som aldrig blir redo släpper svart efter SVART_MAX_MS (30 s) via klockan
    k.tick(31_000);
    expect(k.h.ut.startFasNu).toBe('klar');
    expect(Date.now() - t0).toBeGreaterThan(30_000);
    k.tick(COVER_FADE_MS + 200);
    expect(k.h.st.startDold).toBe(true);
  });
  it('översikt: kameran ställs utzoomad över maskinens senast kända position, EN gång, och kartan blir redo när grundkartan ritats', () => {
    const k = kor({ startPos: { lat: 56.31, lon: 14.51 } });
    expect(k.map.resize).toHaveBeenCalledTimes(1);
    expect(k.map.jump[0]).toMatchObject({ pitch: 0, bearing: 0, center: [14.51, 56.31], zoom: KORVY_OVERSIKT_ZOOM });
    expect(grund.anrop[0].maxMs).toBe(2500);
    expect(k.h.st.startKartaRedo).toBeNull();
    act(() => { grund.klart!(); });
    expect(k.h.st.startKartaRedo).toBe(Date.now());
    expect(matning.steg).toContain('kartaRedo');
    k.byt({}); k.byt({});
    expect(k.map.jump).toHaveLength(1);
  });
  it('översikt utan position faller tillbaka på objektets punkt; utan objekt-id eller karta rörs inget', () => {
    expect(kor().map.jump[0].center).toEqual([14.5, 56.3]);
    expect(kor({ p: { valtObjekt: { id: null } } }).map.jump).toHaveLength(0);
    const utanKarta = kor({ map: null });
    expect(utanKarta.h.st.startKartaRedo).toBeNull();
  });
  it('flygningen: EN flyTo med körvyns zoom, lutning, riktning och padding när kartan tonat upp och position finns — sedan landar sekvensen', () => {
    const k = kor({ startPos: { lat: 56.31, lon: 14.51 } });
    act(() => { grund.klart!(); });
    k.tick(REVEAL_MS + 300);
    expect(k.map.fly).toHaveLength(1);
    expect(k.map.fly[0]).toMatchObject({ center: [14.51, 56.31], zoom: 17.5, pitch: 28, bearing: 77, duration: FLY_MS, essential: true });
    expect(k.map.fly[0].padding).toEqual({ top: 800 * 0.33, bottom: 0, left: 0, right: 0 });
    expect(k.h.ref.korvyZoomRef.current).toBe(17.5);
    expect(k.h.st.startFlygStart).toBe(Date.now());
    expect(matning.steg).toContain('flygStart');
    k.tick(3000);
    expect(k.map.fly).toHaveLength(1);
  });
  it('flygningen väntar på position, och en riktig fix går före den senast kända', () => {
    const k = kor();
    act(() => { grund.klart!(); });
    k.tick(REVEAL_MS + 300);
    expect(k.map.fly).toHaveLength(0);
    act(() => { k.gps.satt({ pos: { lat: 56.5, lon: 14.7 }, noggrannhet: 4, kurs: 0, fixAt: Date.now() }); });
    expect(k.h.st.startPosMs).not.toBeNull();
    k.tick(300);
    expect(k.map.fly[0].center).toEqual([14.7, 56.5]);
  });
  it('"Hela trakten" visas: ingen inramning på maskinen — flygningen hoppas över och fasen går direkt till landat; väntar högst 8 s på beslutet', () => {
    const k = kor({ startPos: { lat: 56.31, lon: 14.51 }, beslut: 'visa' });
    act(() => { grund.klart!(); });
    k.tick(REVEAL_MS + 300);
    expect(k.map.fly).toHaveLength(0);
    expect(k.h.ref.startKameraAssertGjordRef.current).toBe(true);
    expect(k.h.ut.startFasNu).toBe('landat');
    const v = kor({ startPos: { lat: 56.31, lon: 14.51 }, beslut: null });
    act(() => { grund.klart!(); });
    v.tick(REVEAL_MS + 3000);
    expect(v.map.fly).toHaveLength(0);
    v.tick(9000);
    expect(v.map.fly).toHaveLength(1);
  });
  it('utzoomad utan riktig fix dämpas GPS-pricken en gång', () => {
    const k = kor();
    act(() => { grund.klart!(); });
    k.byt({}); k.byt({});
    expect(k.setGpsFixFarsk).toHaveBeenCalledTimes(1);
    expect(k.setGpsFixFarsk).toHaveBeenCalledWith(false);
    const m = kor();
    act(() => { m.gps.satt({ pos: { lat: 56.31, lon: 14.51 }, noggrannhet: 4, kurs: 0, fixAt: 1 }); });
    act(() => { grund.klart!(); });
    expect(m.setGpsFixFarsk).not.toHaveBeenCalled();
  });
  it('klockan står still när overlayen är dold', () => {
    const k = kor();
    k.tick(31_000);
    k.tick(COVER_FADE_MS + 200);
    expect(k.h.st.startDold).toBe(true);
    const nu = k.h.st.nu;
    k.tick(5000);
    expect(k.h.st.nu).toBe(nu);
  });
  it('översikten ställs bara EN gång även när beroenden växlar medan fasen står kvar', () => {
    const k = kor();
    k.byt({ mapLibreReady: false }); k.byt({ mapLibreReady: true });
    expect(k.map.jump).toHaveLength(1);
  });
  it('flygningen väntar när position är känd i sekvensen men ingen position finns att flyga till', () => {
    const k = kor({ posMs: Date.now() });
    act(() => { grund.klart!(); });
    k.tick(REVEAL_MS + 300);
    expect(k.map.fly).toHaveLength(0);
    expect(k.h.st.startFlygStart).toBeNull();   // flygningen räknas inte som startad utan position
  });
  it('flygningen går till en riktig fix före den senast kända positionen', () => {
    const k = kor({ startPos: { lat: 56.31, lon: 14.51 } });
    act(() => { k.gps.satt({ pos: { lat: 56.9, lon: 14.9 }, noggrannhet: 4, kurs: 0, fixAt: Date.now() }); });
    act(() => { grund.klart!(); });
    k.tick(REVEAL_MS + 300);
    expect(k.map.fly[0].center).toEqual([14.9, 56.9]);
  });
  it('flygningen flyger EN gång: fler fixar efter att den startat ger ingen ny flyTo', () => {
    const k = kor({ startPos: { lat: 56.31, lon: 14.51 } });
    act(() => { grund.klart!(); });
    k.tick(REVEAL_MS + 300);
    expect(k.map.fly).toHaveLength(1);
    act(() => { k.gps.satt({ pos: { lat: 56.4, lon: 14.6 }, noggrannhet: 4, kurs: 0, fixAt: Date.now() }); k.gps.satt({ pos: { lat: 56.41, lon: 14.61 }, noggrannhet: 4, kurs: 0, fixAt: Date.now() + 1 }); });
    expect(k.map.fly).toHaveLength(1);
  });
  it('flygningen använder förarens grundzoom, inte standardzoomen', () => {
    const k = kor({ startPos: { lat: 56.31, lon: 14.51 }, grundzoom: 16.2 });
    act(() => { grund.klart!(); });
    k.tick(REVEAL_MS + 300);
    expect(k.map.fly[0].zoom).toBe(16.2);
    expect(k.h.ref.korvyZoomRef.current).toBe(16.2);
  });
  it('GPS-pricken dämpas bara EN gång även när fler positionsändringar kommer utan fix', () => {
    const k = kor();
    act(() => { grund.klart!(); });
    act(() => { k.gps.satt({ kurs: 1 }); });
    act(() => { k.gps.satt({ kurs: 2 }); });
    expect(k.setGpsFixFarsk).toHaveBeenCalledTimes(1);
  });
});
