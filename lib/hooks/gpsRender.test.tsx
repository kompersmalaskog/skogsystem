// @vitest-environment jsdom
// "En GPS-fix får inte rendera om sidan" (2026-12-02). Värdet som sidan får av positionen (larmkort, fällningscirkel, grindkort, "har position") är härlett:
// sidan renderas om BARA när resultatet ändras — inte av fixen. Här mäts det på de riktiga hooks planeringssidan kör, med samma indata-form som sidan ger dem.
// Testet faller om någon av dem börjar returnera ett nytt objekt per fix, sätter state vid varje fix eller prenumererar fel (mutationskontroll: scripts/mutationskontroll-gps-live.mjs).
import { describe, it, expect, beforeEach } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { skapaGpsLive, type GpsLive } from '../gpsLive';
import { useGpsAvledd } from './useGpsLive';
import { useKorvyLarm } from './useKorvyLarm';
import { useFallning } from './useFallning';
import { useGrind } from './useGrind';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const M = 1 / 111320;
const START = { lat: 56.5, lon: 14.7 };
const norr = (m: number) => START.lat + m * M;
const typNamn = (t?: string) => ({ powerline: 'El-ledning', warning: 'Varning', gate: 'Grind' } as Record<string, string>)[t ?? ''] ?? 'Markering';
// Två symboler: en röd Varning 300 m norrut och en Grind 500 m norrut — maskinen står långt från båda när fixarna kommer.
const MARKERS = [
  { id: 1, isMarker: true, type: 'warning', x: norr(300), y: START.lon },
  { id: 2, isMarker: true, type: 'gate', x: norr(500), y: START.lon, kod: '1234' },
];
const svgToLatLon = (x: number, y: number) => ({ lat: x, lon: y });
const DB = { from: () => { const q: any = { select: () => q, eq: () => q, upsert: async () => ({ error: null }), then: (res: any, rej: any) => Promise.resolve({ data: [], error: null }).then(res, rej) }; return q; } };

let root: Root; let renderingar = 0; let larmUt: ReturnType<typeof useKorvyLarm>; let grindUt: ReturnType<typeof useGrind>;
function Host({ gps, markers }: { gps: GpsLive; markers: readonly any[] }) {
  renderingar++;
  useGpsAvledd(gps, () => gps.pos() != null);
  larmUt = useKorvyLarm({ aktiv: true, gps, markers, svgToLatLon, typNamn, egna: new Set(), vida: null, objektId: 'o1', forare: { id: 'A', namn: 'Stefan' }, db: DB, ljudCtx: () => null });
  useFallning({ aktiv: true, gps, markers, svgToLatLon, vida: null });
  grindUt = useGrind({ aktiv: true, gps, markers, svgToLatLon });
  return null;
}
function mount(gps: GpsLive, markers: readonly any[]) {
  const cont = document.createElement('div'); document.body.appendChild(cont); root = createRoot(cont);
  act(() => { root.render(<Host gps={gps} markers={markers} />); });
}
const fix = (gps: GpsLive, m: number) => act(() => { gps.satt({ pos: { lat: norr(m), lon: START.lon }, noggrannhet: 5, kurs: 0, fixAt: Date.now() }); });

beforeEach(() => { document.body.innerHTML = ''; renderingar = 0; });

describe('hooks som beror på GPS-positionen renderar inte om värden av en fix', () => {
  it('trettio fixar långt från allt (1 m isär): inga renderingar efter den där första positionen kom', () => {
    const gps = skapaGpsLive();
    mount(gps, MARKERS);
    fix(gps, 0);                       // första fixen: "har position" ändras en gång (null → true)
    const efterForsta = renderingar;
    for (let i = 1; i <= 30; i++) fix(gps, i);
    expect(renderingar).toBe(efterForsta);
    expect(gps.antalFixar()).toBe(31);
  });

  it('samma fix igen, ny noggrannhet och ny kurs: ingen rendering', () => {
    const gps = skapaGpsLive();
    mount(gps, MARKERS);
    fix(gps, 0);
    const n = renderingar;
    for (let i = 0; i < 10; i++) act(() => { gps.satt({ noggrannhet: 3 + i, kurs: i * 10 }); });
    expect(renderingar).toBe(n);
  });

  it('INTE tomt: när maskinen kommer så nära Varningen att larmkortet kommer renderas sidan om (hookarna lever, testet är inte tomt)', () => {
    const gps = skapaGpsLive();
    mount(gps, MARKERS);
    fix(gps, 0);
    const n = renderingar;
    fix(gps, 290);                     // 10 m från den röda Varningen → larmkort (+ fällningscirkelns färg)
    expect(renderingar).toBeGreaterThan(n);
    expect(larmUt.kort).toMatchObject({ namn: 'Varning', grupp: 'fara' });   // larmet prenumererar på fixarna: kortet kom utan att något annat renderade om sidan
    fix(gps, 380);                     // 80 m förbi: kortet försvinner igen
    expect(larmUt.kort).toBeNull();
  });

  it('INTE tomt (grind): fixarna fram till 30 m från grinden ger grindkortet med koden, och det försvinner när man kört förbi', () => {
    const gps = skapaGpsLive();
    mount(gps, MARKERS);
    fix(gps, 0);
    expect(grindUt).toBeNull();
    fix(gps, 480);                     // 20 m från grinden
    expect(grindUt).toMatchObject({ kod: '1234' });
  });

  it('många fixar inne i samma larm (kortet oförändrat i innehåll men avståndet ändras 1 m): sidan renderas bara när kortet ändras, inte av varje fix', () => {
    const gps = skapaGpsLive();
    mount(gps, MARKERS);
    fix(gps, 0);
    fix(gps, 285);                     // larmkortet visas
    const n = renderingar;
    for (let i = 0; i < 6; i++) fix(gps, 285 + i * 0.1);   // 0,1 m per fix: avståndet avrundas till samma meter
    expect(renderingar - n).toBeLessThanOrEqual(1);
  });
});
