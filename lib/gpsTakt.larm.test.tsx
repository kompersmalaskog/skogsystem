// @vitest-environment jsdom
// LARMPARITET FÖR GPS-TAKTEN (2026-12-05): larmen ska komma på SAMMA avstånd som förut — också när fixarna kommer 8 eller 23 gånger i sekunden. Den riktiga hooken (`useKorvyLarm`) körs med Brokamålas RIKTIGA
// hinder (prod 2026-11-23/12-04, samma fixturer som viktigt-facit): en Viktigt-symbol (Manuell fällning) och en Viktigt-yta (hänsynsområde). Maskinen kör rakt mot hindret från 90 m bort i 1,5 och 2,8 m/s
// (5 och 10 km/h) med en ström på 8 Hz resp. 23 Hz med tre dubbletter per mätning — en gång med ALLA fixar (FÖRE) och en gång genom grinden (EFTER). Vi mäter på vilket avstånd (MASKINENS VERKLIGA
// position, inte mottagarens) det stora kortet eller "+"-raden först visar hindret. Grinden kan försena ett larm med högst ett intervall (500 ms) = fart × 0,5 m — 0,75 m vid 5 km/h, 1,4 m vid 10 km/h — och aldrig tidigare.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { useKorvyLarm, type KorvyLarmIn, type KorvyLarmUt } from './hooks/useKorvyLarm';
import { avstandTillYtaM, arInnePolygon } from './larm/geo';
import { skapaGpsLive } from './gpsLive';
import { taAllt } from './fart/fartLogg';
import { GPS_TAKT, nyttTakt, stegaTakt } from './gpsTakt';
import { gpsStrom, type StromFix } from './testStod/gpsStrom';
import fixTryck from './__fixtures__/brokamala_tryck_2026-11-23.json';
import fixViktigt from './__fixtures__/brokamala_viktigt_2026-12-04.json';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const C = fixTryck.origo as { lat: number; lng: number };
const SKALA = 156543.03392 * Math.cos(C.lat * Math.PI / 180) / Math.pow(2, 16);
const M_LAT = 1 / 111320, M_LON = 1 / (111320 * Math.cos(C.lat * Math.PI / 180));
const svgToLatLon = (x: number, y: number) => ({ lat: C.lat - (y * SKALA) / 111320, lon: C.lng + (x * SKALA) / (111320 * Math.cos(C.lat * Math.PI / 180)) });
function fakeDb() { const q: any = { select: () => q, eq: () => q, upsert: async () => ({ error: null }), then: (res: any, rej: any) => Promise.resolve({ data: [], error: null }).then(res, rej) }; return { from: () => q }; }

const MARKORER: any[] = (() => {
  const ut = new Map<string, any>();
  for (const m of fixTryck.markeringar as any[]) {
    if (m.typ === 'symbol') ut.set(String(m.id), { id: m.id, isMarker: true, type: m.type, x: m.x, y: m.y });
    else if (m.typ === 'linje') ut.set(String(m.id), { id: m.id, isLine: true, lineType: m.lineType, path: m.path });
    else if (m.typ === 'zon') ut.set(String(m.id), { id: m.id, isZone: true, zoneType: m.zoneType, path: m.path });
  }
  for (const r of fixViktigt.rader as any[]) ut.set(String(r.m.id), r.m);
  return [...ut.values()];
})();
const RADER = fixViktigt.rader as any[];
const VIKTIGT = new Map<string, string>(RADER.map((r) => [`marker:${r.nyckel}`, r.viktigt]));
const VIDA = { features: fixTryck.features as any[] };

let root: Root; let cont: HTMLDivElement; let ut: KorvyLarmUt; let klocka = 9_000_000;
const gps = skapaGpsLive();
function mount() {
  const inp: KorvyLarmIn = { aktiv: true, gps, markers: MARKORER, svgToLatLon, typNamn: (t) => t ?? 'Markering', egna: new Set(), vida: VIDA, viktigt: VIKTIGT, objektId: 'brokamala', forare: { id: 'F', namn: 'Martin' }, db: fakeDb(), ljudCtx: () => null };
  function H({ p }: { p: KorvyLarmIn }) { ut = useKorvyLarm(p); return null; }
  cont = document.createElement('div'); document.body.appendChild(cont); root = createRoot(cont);
  act(() => { root.render(<H p={inp} />); });
}
beforeEach(() => { document.body.innerHTML = ''; try { localStorage.clear(); } catch { /* */ } vi.spyOn(Date, 'now').mockImplementation(() => klocka); taAllt(); gps.satt({ pos: null, noggrannhet: null, kurs: null, fixAt: null }); });
afterEach(() => { try { if (root) act(() => root.unmount()); } catch { /* */ } vi.restoreAllMocks(); });

/** En punkt inne i ytan (som facit-testet). */
function innePunkt(m: any): { lat: number; lon: number } {
  const ring = m.path.map((p: any) => svgToLatLon(p.x, p.y));
  const xs = m.path.map((p: any) => p.x), ys = m.path.map((p: any) => p.y);
  for (let y = Math.min(...ys); y <= Math.max(...ys); y += 0.5) for (let x = Math.min(...xs); x <= Math.max(...xs); x += 0.5) { const p = svgToLatLon(x, y); if (arInnePolygon(p, [ring])) return p; }
  throw new Error('ingen punkt inne i ytan');
}
const hav = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => Math.hypot((b.lat - a.lat) * 111320, (b.lon - a.lon) * 111320 * Math.cos(a.lat * Math.PI / 180));

const SYMBOL = RADER.find((r) => r.m.type === 'manualfelling')!.m;
const YTOR = RADER.filter((r) => r.m.isZone).map((r) => r.m);

/** Hinderrad: målpunkt, hur avståndet mäts och vilket id som ska synas. */
interface Hinder { namn: string; id: string; mal: { lat: number; lon: number }; avstand: (p: { lat: number; lon: number }) => number; ring?: { lat: number; lon: number }[] }
function hinderSymbol(): Hinder { const mal = svgToLatLon(SYMBOL.x, SYMBOL.y); return { namn: 'Manuell fällning (Viktigt)', id: String(SYMBOL.id), mal, avstand: (p) => hav(p, mal) }; }
function hinderYta(m: any): Hinder {
  const ring = m.path.map((p: any) => svgToLatLon(p.x, p.y));
  return { namn: `yta · ${VIKTIGT.get(`marker:${m.id}`) ?? m.id}`, id: String(m.id), mal: innePunkt(m), ring, avstand: (p) => avstandTillYtaM(p, [ring]) };
}

/** Kör strömmen mot hindret; returnerar det VERKLIGA avståndet (m) vid vilket hindret först syns i larmet (stort kort eller "+"-rad). */
async function trigger(h: Hinder, strom: StromFix[], medGrind: boolean): Promise<{ avstand: number | null; behandlade: number }> {
  // Ny, orörd körning: förra monteringen bort, varnat-minnet (EN VARNING PER HINDER, localStorage) och GPS-butiken nollade.
  try { if (root) act(() => root.unmount()); } catch { /* */ }
  document.body.innerHTML = ''; try { localStorage.clear(); } catch { /* */ } taAllt(); gps.satt({ pos: null, noggrannhet: null, kurs: null, fixAt: null });
  mount(); await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  let t = nyttTakt(); let behandlade = 0;
  for (const f of strom) {
    if (medGrind) { const s = stegaTakt(t, { lat: f.lat, lon: f.lon }, f.nu); t = s.tillstand; if (!s.ta) continue; }
    behandlade++;
    klocka = f.nu;
    await act(async () => { gps.satt({ pos: { lat: f.lat, lon: f.lon }, noggrannhet: 5, kurs: null, fixAt: f.nu }); });
    if (ut.kort?.id === h.id || ut.fler.some((x) => x.id === h.id)) return { avstand: h.avstand(f.sann), behandlade };
  }
  return { avstand: null, behandlade };
}

/** Rak väg mot hindret från 90 m norrut (ytan: mot en punkt inne i den). Ingen stopptid — det är en inkörning. */
const vag = (mal: { lat: number; lon: number }, fran = 90): number[][] => [[mal.lat + fran * M_LAT, mal.lon], [mal.lat, mal.lon]];

const KOR = [{ fart: 1.4, namn: '5 km/h' }, { fart: 2.8, namn: '10 km/h' }];
const STROMMAR = [{ namn: '8 Hz', hz: 8, upprepa: 1 }, { namn: '23 Hz (3 dubbletter)', hz: 23, upprepa: 3 }];

describe('larmen kommer på samma avstånd före och efter GPS-takten (riktiga Brokamåla-hinder, riktiga hooken)', () => {
  const hinder: Hinder[] = [hinderSymbol(), hinderYta(YTOR[0]), hinderYta(YTOR[1])];

  for (const h of hinder) for (const k of KOR) for (const s of STROMMAR) {
    it(`${h.namn} · ${k.namn} · ${s.namn}`, async () => {
      const strom = gpsStrom(vag(h.mal), { hz: s.hz, upprepa: s.upprepa, fartMps: k.fart, korSek: 1e6, stoppSek: 0, driftM: 0, vittM: 0, startNu: 9_100_000 + Math.round(Math.random() * 0) });
      const fore = await trigger(h, strom, false);
      const efter = await trigger(h, strom, true);
      if (process.env.GPS_TAKT_SKRIV) console.log(`${h.namn} · ${k.namn} · ${s.namn}: kort vid ${fore.avstand?.toFixed(2)} m (FÖRE, ${fore.behandlade} fixar) → ${efter.avstand?.toFixed(2)} m (EFTER, ${efter.behandlade} fixar) · skillnad ${((fore.avstand ?? 0) - (efter.avstand ?? 0)).toFixed(2)} m`);
      expect(fore.avstand, 'FÖRE: hindret syntes aldrig').not.toBeNull();
      expect(efter.avstand, 'EFTER: hindret syntes aldrig').not.toBeNull();
      // Larmradien är 40 m: FÖRE kommer larmet vid ≈ 40 m (fart/hz efter radien), aldrig tidigare än radien.
      expect(fore.avstand!).toBeLessThanOrEqual(40.2);
      expect(fore.avstand!).toBeGreaterThan(40 - k.fart / s.hz * s.upprepa - 0.3);
      // EFTER kommer larmet aldrig TIDIGARE än förut, och försenat med högst ett intervall (fart × 0,5 s) plus en fix-period.
      const forsening = fore.avstand! - efter.avstand!;
      expect(forsening, 'larmet kom tidigare efter grinden än före?').toBeGreaterThanOrEqual(-0.05);
      expect(forsening, 'larmet kom för sent efter grinden').toBeLessThanOrEqual(k.fart * (GPS_TAKT.MIN_INTERVALL_MS / 1000) + k.fart / s.hz * s.upprepa + 0.1);
    }, 60_000);
  }
});
