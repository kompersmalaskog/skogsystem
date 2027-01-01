// @vitest-environment jsdom
// Körvyns kamera och följ (steg 3E-3, flyttat ordagrant ur components/planering/PlannerKarna.tsx): kamerans uppsättning och återställning, nästa-kön, följet per fix (paus, throttle, närhets-zoom),
// pausen vid drag/nyp/hjul, Centrera (körvy och planering), Spara den här zoomen och "tillbaka till följ" mot en fake-karta och en riktig GPS-butik.
// Det som golden i Chromium inte når med noggrannhet — varje villkor för vad kameran får göra — provas här.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { useKorvyKamera } from './useKorvyKamera';
import { skapaGpsLive } from '../gpsLive';
import { KORVY_BASE_ZOOM, ZOOM_KVITTO_MS } from '../korvyZoom';
import { korvyProximityZoom } from '../karta/korvyKonstanter';
import { foljTid } from '../korvyKurs';
import { MARKHOJD_KONTROLL_MS } from '../kartaMarkhojd';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

/** MapLibre-lik: händelser (on/off/fire), kamera (easeTo/flyTo loggas) och de få läsare hooken använder. */
function fakeKarta(start = { lng: 14.5, lat: 56.3, zoom: 16, bearing: 0, pitch: 0 }) {
  const lyssnare = new Map<string, Set<(e?: any) => void>>();
  const nu = { ...start };
  const ease: any[] = [];
  const fly: any[] = [];
  const karta = {
    ease, fly, lyssnare,
    on: (h: string, f: any) => { if (!lyssnare.has(h)) lyssnare.set(h, new Set()); lyssnare.get(h)!.add(f); },
    off: (h: string, f: any) => { lyssnare.get(h)?.delete(f); },
    fire: (h: string, e?: any) => { for (const f of [...(lyssnare.get(h) ?? [])]) f(e); },
    antal: (h: string) => lyssnare.get(h)?.size ?? 0,
    getCenter: () => ({ lng: nu.lng, lat: nu.lat }),
    getZoom: () => nu.zoom, getBearing: () => nu.bearing, getPitch: () => nu.pitch,
    getContainer: () => ({ clientHeight: 800 }),
    project: (p: [number, number]) => ({ x: (p[0] - nu.lng) * 1e5, y: (p[1] - nu.lat) * 1e5 }),
    easeTo: (o: any) => { ease.push(o); if (o.zoom != null) nu.zoom = o.zoom; if (o.center) { nu.lng = o.center[0]; nu.lat = o.center[1]; } if (o.bearing != null) nu.bearing = o.bearing; if (o.pitch != null) nu.pitch = o.pitch; },
    flyTo: (o: any) => { fly.push(o); if (o.zoom != null) nu.zoom = o.zoom; if (o.center) { nu.lng = o.center[0]; nu.lat = o.center[1]; } },
    getTerrain: () => null, isMoving: () => false,
    nu,
  };
  return karta;
}
type Karta = ReturnType<typeof fakeKarta>;

let roots: Root[] = [];
function montera(p0: any) {
  const el = document.createElement('div');
  const root = createRoot(el); roots.push(root);
  const h: any = { p: p0, ut: null as any };
  function Harness() { h.ut = useKorvyKamera(h.p); return null; }
  const rita = () => act(() => { root.render(<Harness />); });
  rita();
  return { ut: () => h.ut, byt: (d: any) => { h.p = { ...h.p, ...d }; rita(); }, rita };
}
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-13T10:00:00Z')); });
afterEach(() => { for (const r of roots) { try { act(() => r.unmount()); } catch { /* redan avmonterad */ } } roots = []; vi.useRealTimers(); });

const svgToLatLon = (x: number, y: number) => ({ lat: 56.3 + y * 1e-5, lon: 14.5 + x * 1e-5 });
const bearingTo = () => 0;

function bas(karta: Karta | null, d: any = {}) {
  const gps = skapaGpsLive();
  const p: any = {
    mapInstanceRef: { current: karta }, mapLibreReady: true, gps, korvyActive: true, skotarKorvy: false, foraresKarta: true,
    markers: [], svgToLatLon, bearingTo, dotPadFrac: () => 0.33, kartlageEff: 'folj', kartRoterar: false, liveKartBearing: () => 90,
    korvyFollowPaused: false, setKorvyFollowPaused: vi.fn(),
    korvyZoomRef: { current: KORVY_BASE_ZOOM }, korvyGrundzoomRef: { current: KORVY_BASE_ZOOM }, korvyNextItemsRef: { current: [] }, korvyPrevCameraRef: { current: null },
    korvyOppenRef: { current: true }, sparaKorvyGrundzoom: vi.fn((z: number) => Math.round(z * 100) / 100),
    harGpsPos: true, startFasNu: null, startKameraLasNu: false, startKameraLasRef: { current: false }, startKameraAssertGjordRef: { current: false }, startFlygGjordRef: { current: false },
    startPosRef: { current: null }, markeraStart: vi.fn(),
    ...d,
  };
  return p;
}
let tid = 0;
const fix = (p: any, lat = 56.3, lon = 14.5) => act(() => { tid += 3000; vi.setSystemTime(new Date(Date.UTC(2026, 11, 13, 10, 0, 0) + tid)); p.gps.satt({ pos: { lat, lon }, noggrannhet: 4, kurs: 90, fixAt: Date.now() }); });
const symbol = (id: string, x: number, y: number, extra: any = {}) => ({ id, isMarker: true, type: 'warning', x, y, ...extra });

describe('kameran när körvyn öppnas och stängs', () => {
  it('sparar kameran, lägger körvyns inramning (pitch 28, grundzoom, bearing, padding.top = höjd × dotPadFrac) och tar tillbaka den vid stängning', () => {
    const karta = fakeKarta();
    const p = bas(karta);
    p.gps.satt({ pos: { lat: 56.31, lon: 14.51 }, noggrannhet: 4, kurs: 0, fixAt: 1 });
    const m = montera(p);
    expect(p.korvyPrevCameraRef.current).toEqual({ center: [14.5, 56.3], zoom: 16, bearing: 0, pitch: 0 });
    const f = karta.ease[0];
    expect(f).toMatchObject({ center: [14.51, 56.31], zoom: KORVY_BASE_ZOOM, pitch: 28, bearing: 90, duration: 800 });
    expect(f.padding).toEqual({ top: 800 * 0.33, bottom: 0, left: 0, right: 0 });
    expect(p.korvyZoomRef.current).toBe(KORVY_BASE_ZOOM);
    karta.ease.length = 0;
    m.byt({ korvyActive: false });
    expect(karta.ease[0]).toMatchObject({ center: [14.5, 56.3], zoom: 16, bearing: 0, pitch: 0, duration: 800, padding: { top: 0, bottom: 0, left: 0, right: 0 } });
    expect(p.korvyPrevCameraRef.current).toBeNull();
  });
  it('utan position används kartans mitt; startsekvensen äger kameran (inget easeTo) men kameran sparas ändå', () => {
    const karta = fakeKarta();
    const p = bas(karta, { startKameraLasRef: { current: true } });
    montera(p);
    expect(karta.ease).toEqual([]);
    expect(p.korvyPrevCameraRef.current).not.toBeNull();
    const karta2 = fakeKarta();
    const p2 = bas(karta2);
    montera(p2);
    expect(karta2.ease[0].center).toEqual([14.5, 56.3]);
  });
  it('förarens egen grundzoom styr starten (inte standardzoomen)', () => {
    const karta = fakeKarta();
    const p = bas(karta, { korvyGrundzoomRef: { current: 18.4 } });
    montera(p);
    expect(karta.ease[0].zoom).toBe(18.4);
    expect(p.korvyZoomRef.current).toBe(18.4);
  });
  it('rör inte kartan utan karta eller innan den är klar', () => {
    const karta = fakeKarta();
    montera(bas(karta, { mapLibreReady: false }));
    expect(karta.ease).toEqual([]);
    expect(() => montera(bas(null))).not.toThrow();
  });
});

describe('kameran landar rätt', () => {
  it('när startsekvensen landat läggs körvyns ram EN gång (grundzoom, pitch 28, flygningen landade → duration 0) och aldrig om', () => {
    const karta = fakeKarta();
    const p = bas(karta, { startFasNu: 'landat', startFlygGjordRef: { current: true }, korvyZoomRef: { current: 15 } });
    p.gps.satt({ pos: { lat: 56.31, lon: 14.51 }, noggrannhet: 4, kurs: 0, fixAt: 1 });
    const m = montera(p);
    const landar = () => karta.ease.filter((e: any) => e.duration === 0);
    expect(landar().length).toBe(1);
    expect(landar()[0]).toMatchObject({ center: [14.51, 56.31], zoom: KORVY_BASE_ZOOM, pitch: 28 });
    expect(p.markeraStart).toHaveBeenCalledWith('landat');
    expect(p.startKameraAssertGjordRef.current).toBe(true);
    expect(p.korvyZoomRef.current).toBe(KORVY_BASE_ZOOM);
    // ett beroende ändras (paus på och av) → ramen läggs inte igen
    m.byt({ korvyFollowPaused: true }); m.byt({ korvyFollowPaused: false });
    expect(landar().length).toBe(1);
  });
});

describe('nästa-kön', () => {
  it('tar de tre närmaste symbolerna inom 300 m, närmast först, men inte prickar; tom i skotarläget och när körvyn är av', () => {
    const karta = fakeKarta();
    const p = bas(karta, { markers: [symbol('a', 0, 100), symbol('b', 0, 20), symbol('c', 0, 50), symbol('d', 0, 10), symbol('lang', 0, 1000), symbol('prick', 0, 5, { type: 'highstump' })] });
    const m = montera(p);
    fix(p);
    expect(p.korvyNextItemsRef.current.map((i: any) => i.id)).toEqual(['d', 'b', 'c']);
    expect(p.korvyNextItemsRef.current[0].dist).toBeGreaterThan(5);
    m.byt({ skotarKorvy: true });
    fix(p);
    expect(p.korvyNextItemsRef.current).toEqual([]);
    m.byt({ skotarKorvy: false }); fix(p);
    expect(p.korvyNextItemsRef.current.length).toBe(3);
    m.byt({ korvyActive: false });
    expect(p.korvyNextItemsRef.current).toEqual([]);
  });
  it('en symbol drygt 300 m bort ingår inte i kön (fönstret är 300 m, inte längre)', () => {
    const karta = fakeKarta();
    const p = bas(karta, { markers: [symbol('nara', 0, 100), symbol('femhundra', 0, 450)] });
    montera(p);
    fix(p);
    expect(p.korvyNextItemsRef.current.map((i: any) => i.id)).toEqual(['nara']);
  });
  it('utan position är kön tom', () => {
    const karta = fakeKarta();
    const p = bas(karta, { markers: [symbol('a', 0, 20)] });
    montera(p);
    expect(p.korvyNextItemsRef.current).toEqual([]);
  });
});

describe('följet per fix', () => {
  it('centrerar på fixen med körvyns padding, bearing och en jämn glidning; närhets-zoomen lerpas mot målet', () => {
    const karta = fakeKarta();
    const p = bas(karta, { markers: [symbol('a', 0, 40)] });
    montera(p);
    karta.ease.length = 0;
    fix(p, 56.3005, 14.5);
    const e = karta.ease[karta.ease.length - 1];
    expect(e.center).toEqual([14.5, 56.3005]);
    expect(e.bearing).toBe(90);
    expect(e.padding.top).toBe(800 * 0.33);
    expect(e.easing(0.5)).toBe(0.5);
    const dist = p.korvyNextItemsRef.current[0].dist;
    const mal = korvyProximityZoom(dist, KORVY_BASE_ZOOM);
    expect(mal).toBeGreaterThan(KORVY_BASE_ZOOM);
    expect(e.zoom).toBeCloseTo(KORVY_BASE_ZOOM + (mal - KORVY_BASE_ZOOM) * 0.35, 5);
    expect(p.korvyZoomRef.current).toBe(e.zoom);
  });
  it('glidningen är lika lång som tiden sedan förra följet (foljTid), första följet utan tidigare punkt', () => {
    const karta = fakeKarta();
    const p = bas(karta);
    montera(p);
    fix(p, 56.3001);
    karta.ease.length = 0;
    fix(p, 56.3002);
    expect(karta.ease.length).toBe(1);
    expect(karta.ease[0].duration).toBe(foljTid(3000));
    expect(karta.ease[0].duration).not.toBe(500);
  });
  it('pausat följ, startsekvensen, avstängd körvy och saknad position ger ingen kamerarörelse', () => {
    const karta = fakeKarta();
    const p = bas(karta);
    const m = montera(p);
    fix(p);
    karta.ease.length = 0;
    m.byt({ korvyFollowPaused: true }); fix(p, 56.301);
    expect(karta.ease).toEqual([]);
    m.byt({ korvyFollowPaused: false, startKameraLasNu: true }); fix(p, 56.302);
    expect(karta.ease).toEqual([]);
    m.byt({ startKameraLasNu: false, korvyActive: false }); karta.ease.length = 0; fix(p, 56.303);
    expect(karta.ease).toEqual([]);
  });
  it('en NY fix som kommer för tidigt (inom grindens intervall) hoppas över; en omkörning av en redan följd fix följer alltid', () => {
    const karta = fakeKarta();
    const p = bas(karta);
    const m = montera(p);
    fix(p, 56.3001);
    expect(karta.ease.length).toBeGreaterThan(0);
    // omkörning av samma fix (ändrat beroende, t.ex. Centrera släpper pausen) → följet kör direkt
    karta.ease.length = 0;
    m.byt({ kartlageEff: 'norr' });
    expect(karta.ease.length).toBe(1);
    // en NY fix inom intervallet hoppas över
    karta.ease.length = 0;
    act(() => { vi.setSystemTime(new Date(Date.now() + 100)); p.gps.satt({ pos: { lat: 56.3002, lon: 14.5 }, noggrannhet: 4, kurs: 90, fixAt: Date.now() }); });
    expect(karta.ease).toEqual([]);
  });
});

describe('pausen vid drag, nyp och hjul', () => {
  it('bara en äkta gest (originalEvent) pausar, bara medan körvyn är öppen, och lyssnarna tas bort', () => {
    const karta = fakeKarta();
    const p = bas(karta);
    const m = montera(p);
    karta.fire('dragstart', {});
    expect(p.setKorvyFollowPaused).not.toHaveBeenCalledWith(true);
    karta.fire('dragstart', { originalEvent: {} });
    expect(p.setKorvyFollowPaused).toHaveBeenCalledWith(true);
    p.setKorvyFollowPaused.mockClear();
    karta.fire('zoomstart', { originalEvent: {} }); karta.fire('zoom', { originalEvent: {} });
    expect(p.setKorvyFollowPaused).toHaveBeenCalledTimes(2);
    p.setKorvyFollowPaused.mockClear();
    p.korvyOppenRef.current = false;
    karta.fire('zoom', { originalEvent: {} });
    expect(p.setKorvyFollowPaused).not.toHaveBeenCalled();
    m.byt({ mapLibreReady: false });
    expect(karta.antal('dragstart')).toBe(0); expect(karta.antal('zoomstart')).toBe(0); expect(karta.antal('zoom')).toBe(0);
  });
  it('stängd körvy släpper pausen', () => {
    const karta = fakeKarta();
    const p = bas(karta);
    const m = montera(p);
    p.setKorvyFollowPaused.mockClear();
    m.byt({ korvyActive: false });
    expect(p.setKorvyFollowPaused).toHaveBeenCalledWith(false);
  });
});

describe('Centrera', () => {
  it('körvyn: släpper pausen, recentrerar på maskinen med SPARAD zoom (+ närhets-tillägget) och fortsätter följet från samma zoom', () => {
    const karta = fakeKarta();
    const p = bas(karta, { korvyGrundzoomRef: { current: 18.2 }, korvyFollowPaused: true });
    p.gps.satt({ pos: { lat: 56.31, lon: 14.51 }, noggrannhet: 4, kurs: 0, fixAt: 1 });
    const m = montera(p);
    karta.ease.length = 0;
    act(() => m.ut().centreraTryck());
    expect(p.setKorvyFollowPaused).toHaveBeenCalledWith(false);
    expect(karta.ease[0]).toMatchObject({ center: [14.51, 56.31], zoom: 18.2, bearing: 90, duration: 500 });
    expect(p.korvyZoomRef.current).toBe(18.2);
    p.korvyNextItemsRef.current = [{ id: 'x', type: 'warning', dist: 30, color: '#fff', bearing: 0 }];
    act(() => m.ut().centreraTryck());
    expect(karta.ease[1].zoom).toBeCloseTo(korvyProximityZoom(30, 18.2), 6);
    expect(karta.ease[1].zoom).toBeGreaterThan(18.2);
  });
  it('planeringen: EN flyTo på positionen, aldrig under zoom 16, ingen grundzoom och inget följ', () => {
    const karta = fakeKarta({ lng: 14.5, lat: 56.3, zoom: 14, bearing: 0, pitch: 0 });
    const p = bas(karta, { korvyActive: false });
    p.gps.satt({ pos: { lat: 56.31, lon: 14.51 }, noggrannhet: 4, kurs: 0, fixAt: 1 });
    const m = montera(p);
    p.setKorvyFollowPaused.mockClear();
    act(() => m.ut().centreraTryck());
    expect(karta.fly).toEqual([{ center: [14.51, 56.31], zoom: 16, duration: 600 }]);
    expect(karta.ease).toEqual([]);
    karta.nu.zoom = 17.3;
    act(() => m.ut().centreraTryck());
    expect(karta.fly[1].zoom).toBe(17.3);
    expect(p.setKorvyFollowPaused).not.toHaveBeenCalled();
  });
  it('gör ingenting utan position; knappen syns bara när körvyn är pausad (körvy) och en position finns', () => {
    const karta = fakeKarta();
    const p = bas(karta);
    const m = montera(p);
    karta.ease.length = 0;
    act(() => m.ut().centreraTryck());
    expect(karta.ease).toEqual([]);
    expect(m.ut().centreraSynlig).toBe(false);
    m.byt({ korvyFollowPaused: true });
    expect(m.ut().centreraSynlig).toBe(true);
    m.byt({ harGpsPos: false });
    expect(m.ut().centreraSynlig).toBe(false);
  });
});

describe('Spara den här zoomen', () => {
  it('sparar aktuell zoom som grundzoom, centrerar på maskinen på den nivån, släpper pausen och visar kvittot i ZOOM_KVITTO_MS', () => {
    const karta = fakeKarta({ lng: 14.5, lat: 56.3, zoom: 18.6, bearing: 0, pitch: 28 });
    const p = bas(karta, { korvyFollowPaused: true });
    p.gps.satt({ pos: { lat: 56.31, lon: 14.51 }, noggrannhet: 4, kurs: 0, fixAt: 1 });
    const m = montera(p);
    act(() => m.ut().setZoomValOppen(true));
    expect(m.ut().zoomValOppen).toBe(true);
    karta.ease.length = 0;
    karta.nu.zoom = 18.6;   // föraren har zoomat efter att kameran lagts
    act(() => m.ut().sparaZoomNu());
    expect(p.sparaKorvyGrundzoom).toHaveBeenCalledWith(18.6);
    expect(p.korvyZoomRef.current).toBe(18.6);
    expect(p.setKorvyFollowPaused).toHaveBeenCalledWith(false);
    expect(karta.ease[0]).toMatchObject({ center: [14.51, 56.31], zoom: 18.6, duration: 500 });
    expect(m.ut().zoomValOppen).toBe(false);
    expect(m.ut().zoomKvitto).toBe(true);
    act(() => { vi.advanceTimersByTime(ZOOM_KVITTO_MS - 1); });
    expect(m.ut().zoomKvitto).toBe(true);
    act(() => { vi.advanceTimersByTime(2); });
    expect(m.ut().zoomKvitto).toBe(false);
  });
  it('ingen sparad zoom (null) → ingen kamerarörelse och inget kvitto; valet stängs när Centrera försvinner eller körvyn stängs', () => {
    const karta = fakeKarta();
    const p = bas(karta, { korvyFollowPaused: true, sparaKorvyGrundzoom: vi.fn(() => null) });
    p.gps.satt({ pos: { lat: 56.31, lon: 14.51 }, noggrannhet: 4, kurs: 0, fixAt: 1 });
    const m = montera(p);
    karta.ease.length = 0;
    act(() => m.ut().sparaZoomNu());
    expect(karta.ease).toEqual([]);
    expect(m.ut().zoomKvitto).toBe(false);
    act(() => m.ut().setZoomValOppen(true));
    m.byt({ korvyFollowPaused: false });   // Centrera dold → valet stängs
    expect(m.ut().zoomValOppen).toBe(false);
  });
  it('kvittot försvinner när körvyn stängs', () => {
    const karta = fakeKarta();
    const p = bas(karta, { korvyFollowPaused: true });
    p.gps.satt({ pos: { lat: 56.31, lon: 14.51 }, noggrannhet: 4, kurs: 0, fixAt: 1 });
    const m = montera(p);
    act(() => m.ut().sparaZoomNu());
    expect(m.ut().zoomKvitto).toBe(true);
    m.byt({ korvyActive: false });
    expect(m.ut().zoomKvitto).toBe(false);
  });
});

describe('tillbaka till följ (minikartan) och kompassen', () => {
  it('aterFoljKarta släpper pausen och recentrerar med närhets-zoom och körvyns padding; utan position händer inget', () => {
    const karta = fakeKarta();
    const p = bas(karta, { korvyFollowPaused: true });
    const m = montera(p);
    karta.ease.length = 0;
    act(() => m.ut().aterFoljKarta());
    expect(karta.ease).toEqual([]);
    p.gps.satt({ pos: { lat: 56.31, lon: 14.51 }, noggrannhet: 4, kurs: 0, fixAt: 1 });
    karta.ease.length = 0;
    act(() => m.ut().aterFoljKarta());
    expect(p.setKorvyFollowPaused).toHaveBeenCalledWith(false);
    expect(karta.ease[0]).toMatchObject({ center: [14.51, 56.31], zoom: KORVY_BASE_ZOOM, bearing: 90, duration: 500 });
    expect(karta.ease[0].padding.top).toBe(800 * 0.33);
  });
  it('en äkta vridning för hand pausar följet; kompasstrycket sätter tillbaka riktningen', () => {
    const karta = fakeKarta();
    const p = bas(karta);
    const m = montera(p);
    act(() => karta.fire('rotatestart', { originalEvent: {} }));
    expect(p.setKorvyFollowPaused).toHaveBeenCalledWith(true);
    karta.ease.length = 0;
    act(() => m.ut().kompassTryck());
    expect(karta.ease[0]).toMatchObject({ bearing: 90, duration: 400 });
  });
});

describe('markhöjden', () => {
  it('kontrolleras var MARKHOJD_KONTROLL_MS och vid idle/moveend, och lyssnarna städas när kartan inte längre är klar', () => {
    const karta = fakeKarta();
    const m = montera(bas(karta));
    expect(karta.antal('idle')).toBe(1); expect(karta.antal('moveend')).toBe(1);
    act(() => { vi.advanceTimersByTime(MARKHOJD_KONTROLL_MS * 3); });
    m.byt({ mapLibreReady: false });
    expect(karta.antal('idle')).toBe(0); expect(karta.antal('moveend')).toBe(0);
  });
  it('intervallet städas när kartan inte längre är klar, och rättar inte medan startsekvensen äger kameran', () => {
    const karta = fakeKarta();
    const getTerrain = vi.fn(() => null);
    karta.getTerrain = getTerrain as any;
    const lasRef = { current: true };
    const m = montera(bas(karta, { startKameraLasRef: lasRef }));
    getTerrain.mockClear();
    act(() => { vi.advanceTimersByTime(MARKHOJD_KONTROLL_MS * 3); });
    expect(getTerrain).not.toHaveBeenCalled();   // låst av startsekvensen → ingen kontroll
    lasRef.current = false;
    act(() => { vi.advanceTimersByTime(MARKHOJD_KONTROLL_MS * 2); });
    expect(getTerrain.mock.calls.length).toBeGreaterThanOrEqual(2);
    m.byt({ mapLibreReady: false });
    getTerrain.mockClear();
    act(() => { vi.advanceTimersByTime(MARKHOJD_KONTROLL_MS * 5); });
    expect(getTerrain).not.toHaveBeenCalled();   // intervallet är städat
  });
});
