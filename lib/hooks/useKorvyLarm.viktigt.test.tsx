// @vitest-environment jsdom
// VIKTIGT LARMAR ALLTID (2026-12-04): facit på Brokamåla 1:5 V-H -26 — de 13 Viktigt-raderna ur prod (fixtur: lib/__fixtures__/brokamala_viktigt_2026-12-04.json).
// 12 sitter på en egen markering och ska larma när maskinen närmar sig, oavsett typ; 1 har ingen markering kvar (föräldralös). Hela traktdelens/områdets Viktigt larmar inte på avstånd.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { useKorvyLarm, MAT_EFTER_MS, type KorvyLarmIn, type KorvyLarmUt } from './useKorvyLarm';
import { arInnePolygon } from '../larm/geo';
import { gpsMed } from '@/lib/testStod/gpsMed';
import fixtur from '../__fixtures__/brokamala_viktigt_2026-12-04.json';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

// Svg-enheterna räknas som meter (origo i Brokamåla); lat minskar med y.
const LAT0 = 56.5, LON0 = 14.7, M_LAT = 1 / 111320, M_LON = 1 / (111320 * Math.cos(LAT0 * Math.PI / 180));
const svgToLatLon = (x: number, y: number) => ({ lat: LAT0 - y * M_LAT, lon: LON0 + x * M_LON });

function fakeDb() { const q: any = { select: () => q, eq: () => q, upsert: async () => ({ error: null }), then: (res: any, rej: any) => Promise.resolve({ data: [], error: null }).then(res, rej) }; return { from: () => q }; }

let root: Root; let cont: HTMLDivElement; let ut: KorvyLarmUt;
function mount(inp: KorvyLarmIn) {
  function H({ p }: { p: KorvyLarmIn }) { ut = useKorvyLarm(p); return null; }
  cont = document.createElement('div'); document.body.appendChild(cont); root = createRoot(cont);
  act(() => { root.render(<H p={inp} />); });
}
const tom = async () => { await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
let klocka = 5_000_000;
beforeEach(() => { document.body.innerHTML = ''; try { localStorage.clear(); } catch { /* */ } klocka += 60_000; vi.spyOn(Date, 'now').mockImplementation(() => klocka); });
afterEach(() => { try { if (root) act(() => root.unmount()); } catch { /* redan avmonterad */ } vi.restoreAllMocks(); });

/** Var maskinen står när den "närmar sig" markeringen: symbol 25 m åt öster, linje 12 m från första punkten, yta mitt inne. */
function positionFor(m: any): { lat: number; lon: number } {
  if (m.isMarker) { const p = svgToLatLon(m.x, m.y); return { lat: p.lat, lon: p.lon + 25 * M_LON }; }
  if (m.isLine) { const a = svgToLatLon(m.path[0].x, m.path[0].y); return { lat: a.lat + 12 * M_LAT, lon: a.lon }; }
  const ring = m.path.map((p: any) => svgToLatLon(p.x, p.y));
  const xs = m.path.map((p: any) => p.x), ys = m.path.map((p: any) => p.y);
  for (let y = Math.min(...ys); y <= Math.max(...ys); y += 0.5) for (let x = Math.min(...xs); x <= Math.max(...xs); x += 0.5) {
    const p = svgToLatLon(x, y);
    if (arInnePolygon(p, [ring])) return p;
  }
  throw new Error('ingen punkt inne i ytan');
}

const bas = (over: Partial<KorvyLarmIn>): KorvyLarmIn => ({
  aktiv: true, gps: gpsMed({ lat: LAT0, lon: LON0 }), markers: [], svgToLatLon, typNamn: (t) => ({ culturemonument: 'Kulturminne', manualfelling: 'Manuell fällning', note: 'Info', felloutside: 'Fäll utanför' } as any)[t ?? ''] ?? 'Markering',
  egna: new Set(), vida: null, objektId: 'brokamala', forare: { id: 'F', namn: 'Daniel' }, db: fakeDb(), ljudCtx: () => null, ...over,
});

const rader = fixtur.rader as any[];
const viktigtKarta = new Map<string, string>(rader.map((r) => [`marker:${r.nyckel}`, r.viktigt]));

describe('Brokamåla: de 13 Viktigt-raderna', () => {
  it('fixturen är de 13 (12 på en markering + 1 utan symbol)', () => { expect(rader.length + (fixtur.utanSymbol as any[]).length).toBe(13); });

  it.each(rader.map((r) => [`${r.m.type ?? r.m.lineType ?? r.m.zoneType} · ${r.viktigt}`, r] as const))('FÖRE (utan Viktigt-raden): %s', async (_n, r) => {
    const m = { ...r.m, comment: undefined };
    const pos = positionFor(m);
    mount(bas({ gps: gpsMed(pos), markers: [m] })); await tom();
    // Vad som händer idag på main: Manuell fällning, Fäll utanför, huvudvägen och "Fäll inte ut här"-ytan larmar inte alls. Övriga larmar (utan att nämna Viktigt).
    const osynlig = ['manualfelling', 'felloutside', 'mainRoad', 'ungskog'].includes(r.m.type ?? r.m.lineType ?? r.m.zoneType);
    expect(!!ut.kort).toBe(!osynlig);
    expect(ut.kort?.viktigt ?? null).toBeNull();
  });

  it.each(rader.map((r) => [`${r.m.type ?? r.m.lineType ?? r.m.zoneType} · ${r.viktigt}`, r] as const))('EFTER (med Viktigt-raden): %s larmar, Viktigt överst i kortet', async (_n, r) => {
    const pos = positionFor(r.m);
    mount(bas({ gps: gpsMed(pos), markers: [r.m], viktigt: new Map([[`marker:${r.nyckel}`, r.viktigt]]) })); await tom();
    expect(ut.kort).not.toBeNull();
    expect(ut.kort?.viktigt).toBe(r.viktigt);
  });

  it('alla 12 på en gång (var och en nära sin markering): ingen får Viktigt-raden från en annan', async () => {
    for (const r of rader) {
      document.body.innerHTML = '';
      const pos = positionFor(r.m);
      mount(bas({ gps: gpsMed(pos), markers: rader.map((x) => x.m), viktigt: viktigtKarta })); await tom();
      expect(ut.kort?.viktigt, r.viktigt).toBeTruthy();
      expect(rader.some((x) => x.viktigt === ut.kort?.viktigt)).toBe(true);
      act(() => root.unmount());
    }
  });

  it('långt bort (över 40 m från en symbol/linje): inget larm — samma avstånd som övriga larm', async () => {
    const r = rader.find((x) => x.m.type === 'manualfelling');
    const p = svgToLatLon(r.m.x, r.m.y);
    mount(bas({ gps: gpsMed({ lat: p.lat, lon: p.lon + 80 * M_LON }), markers: [r.m], viktigt: viktigtKarta })); await tom();
    expect(ut.kort).toBeNull();
  });
});

describe('hela traktdelen/området larmar inte på avstånd', () => {
  it('en traktgräns (boundary) med Viktigt på marker-nyckeln larmar inte, och en Vida-traktdel (L_TRAKTDEL) med Viktigt blir inget larmobjekt', async () => {
    const grans = { id: 'g1', isLine: true, lineType: 'boundary', path: [{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 40 }, { x: 0, y: 0 }] };
    const traktdel = { type: 'Feature', properties: { _lager: 'L_TRAKTDEL', TRDEL_ID: 7, FLBESKR: 'Första gallring' }, geometry: { type: 'Polygon', coordinates: [[[LON0 - 0.001, LAT0 - 0.001], [LON0 + 0.001, LAT0 - 0.001], [LON0 + 0.001, LAT0 + 0.001], [LON0 - 0.001, LAT0 + 0.001], [LON0 - 0.001, LAT0 - 0.001]]] } };
    const { vidaNycklar } = await import('../vidaNycklar');
    const nyckel = vidaNycklar([traktdel])[0] as string;
    mount(bas({ gps: gpsMed(svgToLatLon(10, 5)), markers: [grans], vida: { features: [traktdel] }, viktigt: new Map([['marker:g1', 'Ring Vidar vid uppstart'], [nyckel, 'Ring Vidar vid uppstart']]) })); await tom();
    expect(ut.kort).toBeNull();
    expect(ut.ringar).toEqual([]);
  });
});

describe('larm_visat sparar om larmet syntes (2026-12-04)', () => {
  const kulturminne = { id: 5, isMarker: true, type: 'culturemonument', x: 0, y: 0 };
  const pos = () => { const p = svgToLatLon(0, 0); return { lat: p.lat, lon: p.lon + 25 * M_LON }; };
  const visad = async () => { const { lasVisatKo } = await import('../larm/visatKo'); return lasVisatKo().map((p) => p.rad); };

  it('huvudfönstret dolt och kartan i stora fönstret: kortet ritas men syntes inte', async () => {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden'); vi.spyOn(document, 'hasFocus').mockReturnValue(false);
    mount(bas({ gps: gpsMed(pos()), markers: [kulturminne], synlighet: () => ({ miniOppen: false, kartaIMini: false }) })); await tom();
    expect(ut.kort).not.toBeNull();
    expect((await visad())[0]).toMatchObject({ app_syntes: false, fonster_synligt: false, fonster_aktivt: false, minikarta_oppen: false, karta_i_mini: false });
  });
  const vantaMatning = async () => { await act(async () => { await new Promise((r) => setTimeout(r, MAT_EFTER_MS + 150)); }); };
  const miniDok = (synlig: string, finns: string[]) => ({ visibilityState: synlig, querySelector: (sel: string) => (finns.some((x) => sel.includes(x)) ? {} : null) });
  it('kartan i minifönstret, innan sidan mätts: null (okänt) — inte längre ett antaget ja; att minifönstret var öppet sparas', async () => {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden'); vi.spyOn(document, 'hasFocus').mockReturnValue(false);
    mount(bas({ gps: gpsMed(pos()), markers: [kulturminne], synlighet: () => ({ miniOppen: true, kartaIMini: true }) })); await tom();
    expect((await visad())[0]).toMatchObject({ app_syntes: null, minikarta_oppen: true, karta_i_mini: true });
  });
  it('MÄTT: minifönstret synligt och larmraden i dess DOM → app_syntes sant, och dokumentets läge, raden och ramen sparas', async () => {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden'); vi.spyOn(document, 'hasFocus').mockReturnValue(false);
    mount(bas({ gps: gpsMed(pos()), markers: [kulturminne], synlighet: () => ({ miniOppen: true, kartaIMini: true }), matDok: () => miniDok('visible', ['mini-larm-rad', 'data-larm-ram']) })); await tom(); await vantaMatning();
    expect((await visad())[0]).toMatchObject({ app_syntes: true, dokument_synligt: true, rad_ritad: true, ram_ritad: true, karta_i_mini: true });
  });
  it('MÄTT: minifönstret dolt, eller raden ritades aldrig → app_syntes falskt (huvudfönstrets läge ändrar inte det)', async () => {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible'); vi.spyOn(document, 'hasFocus').mockReturnValue(true);
    mount(bas({ gps: gpsMed(pos()), markers: [kulturminne], synlighet: () => ({ miniOppen: true, kartaIMini: true }), matDok: () => miniDok('hidden', ['mini-larm-rad']) })); await tom(); await vantaMatning();
    expect((await visad())[0]).toMatchObject({ app_syntes: false, dokument_synligt: false });
    document.body.innerHTML = ''; localStorage.clear(); act(() => root.unmount());
    mount(bas({ gps: gpsMed(pos()), markers: [kulturminne], synlighet: () => ({ miniOppen: true, kartaIMini: true }), matDok: () => miniDok('visible', []) })); await tom(); await vantaMatning();
    expect((await visad())[0]).toMatchObject({ app_syntes: false, rad_ritad: false, ram_ritad: false });
  });
  it('en matDok som kastar tar aldrig larmet (app_syntes förblir okänt)', async () => {
    mount(bas({ gps: gpsMed(pos()), markers: [kulturminne], synlighet: () => ({ miniOppen: true, kartaIMini: true }), matDok: () => { throw new Error('nej'); } })); await tom(); await vantaMatning();
    expect(ut.kort).not.toBeNull();
    expect((await visad())[0].app_syntes).toBeNull();
  });
  it('fönstret synligt och i fokus: syntes', async () => {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible'); vi.spyOn(document, 'hasFocus').mockReturnValue(true);
    mount(bas({ gps: gpsMed(pos()), markers: [kulturminne], synlighet: () => ({ miniOppen: false, kartaIMini: false }) })); await tom();
    expect((await visad())[0]).toMatchObject({ app_syntes: true, fonster_synligt: true, fonster_aktivt: true });
  });
  it('en synlighetsläsning som kastar tar aldrig larmet', async () => {
    mount(bas({ gps: gpsMed(pos()), markers: [kulturminne], synlighet: () => { throw new Error('nej'); } })); await tom();
    expect(ut.kort).not.toBeNull(); expect((await visad())).toHaveLength(1);
  });
});
