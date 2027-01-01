// @vitest-environment jsdom
// Markeringshantering (steg 4K-1, flyttat ordagrant ur components/planering/PlannerKarna.tsx): ångra/radera med kommentarsfrågan, Ångra-raden "Symbol borttagen",
// kommentarer utan symbol och placera symbol (dubbeltrycksskyddet, odlingsrösen). Sidan äger tillståndet; testet speglar det med riktiga useState
// (markers, history, borttagenKvitto) och räknar sättarna för resten.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act, useRef, useState } from 'react';

vi.mock('@/lib/markeringSynkKo', () => ({ skickaVantandeForst: vi.fn(async () => undefined) }));
vi.mock('@/lib/hamtning', () => ({ loggaHamtning: vi.fn() }));
vi.mock('../traktTopologi', () => ({ ateranslutGrannar: vi.fn(() => [{ id: '2', ring: [[14.1, 56.1], [14.2, 56.1], [14.2, 56.2], [14.1, 56.1]] }]) }));
import { skickaVantandeForst } from '@/lib/markeringSynkKo';
import { loggaHamtning } from '@/lib/hamtning';
import { useMarkeringHantering, useSymbolPlacering } from './useMarkeringHantering';
import { BORTTAGEN_MS } from '../borttagenKvitto';
import { GRIND_TYP } from '../grind';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let roots: Root[] = [];
afterEach(() => { for (const r of roots) { try { act(() => r.unmount()); } catch { /* */ } } roots = []; vi.useRealTimers(); vi.clearAllMocks(); });

const latLonToSvg = (lat: number, lon: number) => ({ x: lon * 1000, y: lat * 1000 });
const svgToLatLon = (x: number, y: number) => ({ lat: y / 1000, lon: x / 1000 });
const kommentar = (nyckel: string, over: any = {}) => ({ id: `k-${nyckel}`, objekt_id: 'obj1', yta_nyckel: nyckel, text: 'Se upp för stenen', viktigt: null, skapad_av: 'jag', namn: 'Jag', skapad_at: '2026-12-01T10:00:00Z', andrad_at: '2026-12-01T10:00:00Z', vantar: false, ...over });

type Vad = ReturnType<typeof useMarkeringHantering>;
function korHantering(start: { markers?: any[]; kkRader?: any[]; admin?: boolean; markersUppdateradAt?: number | null; objekt?: any | null; vidaDelar?: any[] } = {}) {
  const sat: { api: Vad; st: any; setMarkers: (f: any) => void; setObjekt: (o: any) => void; unmount: () => void } = { api: null as any, st: null as any, setMarkers: () => {}, setObjekt: () => {}, unmount: () => {} };
  const s = {
    kkRadera: vi.fn(), kkFlytta: vi.fn(async () => 1), setMarkerMenuOpen: vi.fn(), deleteMarkerFromDb: vi.fn(), saveMarkerToDb: vi.fn(), raderaYtaData: vi.fn(), stangTraktKort: vi.fn(),
    visaHornKvitto: vi.fn(), setShowUndo: vi.fn(),
  };
  const el = document.createElement('div'); const root = createRoot(el); roots.push(root);
  const C = () => {
    const [markers, setMarkers] = useState<any[]>(start.markers ?? []);
    const [history, setHistory] = useState<any[][]>([]);
    const [objekt, setObjekt] = useState<any>(start.objekt === undefined ? { id: 'obj1' } : start.objekt);
    sat.setMarkers = setMarkers; sat.setObjekt = setObjekt;
    const [borttagenKvitto, setBorttagenKvitto] = useState<{ text: string; marker: any } | null>(null);
    const markersRef = useRef<any[]>(markers); markersRef.current = markers;
    const undoTimeoutRef = useRef<any>(null);
    const borttagenTimerRef = useRef<any>(null);
    const traktdelDelarRef = useRef<any[]>(start.vidaDelar ?? []);
    const anteckningarRef = useRef<any>({});
    sat.api = useMarkeringHantering({
      markers, setMarkers, markersRef, setHistory, history, setShowUndo: s.setShowUndo, undoTimeoutRef, valtObjekt: objekt,
      kk: { rader: start.kkRader ?? [], laddad: true, lasFel: false, radera: s.kkRadera, flytta: s.kkFlytta },
      anteckningarRef, currentMedarbetare: { id: 'jag', namn: 'Jag' }, isAdminRiktig: start.admin ?? false,
      visaHornKvitto: s.visaHornKvitto, markersLoaded: true, markeringarLaddarInte: false, markersUppdateradAt: start.markersUppdateradAt === undefined ? 1 : start.markersUppdateradAt,
      setMarkerMenuOpen: s.setMarkerMenuOpen, deleteMarkerFromDb: s.deleteMarkerFromDb, saveMarkerToDb: s.saveMarkerToDb, raderaYtaData: s.raderaYtaData, stangTraktKort: s.stangTraktKort,
      traktdelDelarRef, svgToLatLon, latLonToSvg, borttagenKvitto, setBorttagenKvitto, borttagenTimerRef,
    });
    sat.st = { markers, history, borttagenKvitto };
    return null;
  };
  act(() => root.render(<C />));
  sat.unmount = () => act(() => root.unmount());
  return { sat, s };
}

describe('saveToHistory', () => {
  it('sparar högst 20 steg, visar Ångra och döljer den efter 5 s', () => {
    vi.useFakeTimers();
    const { sat, s } = korHantering();
    for (let i = 0; i < 25; i++) act(() => sat.api.saveToHistory([{ id: i }]));
    expect(sat.st.history).toHaveLength(21);   // prev.slice(-20) + det nya
    expect(s.setShowUndo).toHaveBeenLastCalledWith(true);
    act(() => { vi.advanceTimersByTime(5000); });
    expect(s.setShowUndo).toHaveBeenLastCalledWith(false);
  });
});

describe('radera', () => {
  const symbol = { id: 111, isMarker: true, type: 'highstump', x: 1, y: 2 };

  it('utan kommentar raderas direkt: ur listan, ur databasen, historik, meny stängd och raden "Symbol borttagen"', () => {
    const { sat, s } = korHantering({ markers: [symbol, { id: 222, isMarker: true, type: 'warning', x: 3, y: 4 }] });
    act(() => sat.api.deleteMarker(111));
    expect(sat.st.markers.map((m: any) => m.id)).toEqual([222]);
    expect(s.deleteMarkerFromDb).toHaveBeenCalledWith(111);
    expect(s.setMarkerMenuOpen).toHaveBeenCalledWith(null);
    expect(sat.st.history).toHaveLength(1);
    expect(sat.st.borttagenKvitto).toEqual({ text: 'Symbol borttagen', marker: symbol });
    expect(sat.api.raderaKommentarFraga).toBeNull();
  });

  it('med kommentar frågar den först: inget raderas förrän "Radera ändå"', () => {
    const { sat, s } = korHantering({ markers: [symbol], kkRader: [kommentar('marker:111')] });
    act(() => sat.api.deleteMarker(111));
    expect(sat.api.raderaKommentarFraga?.nyckel).toBe('marker:111');
    expect(sat.st.markers).toHaveLength(1);
    expect(s.deleteMarkerFromDb).not.toHaveBeenCalled();
    act(() => sat.api.raderaMedKommentar());
    expect(sat.api.raderaKommentarFraga).toBeNull();
    expect(sat.st.markers).toHaveLength(0);
    expect(s.deleteMarkerFromDb).toHaveBeenCalledWith(111);
  });

  it('Radera och ta bort: kommentarerna raderas först när Ångra-tiden gått ut; Ångra ger tillbaka symbolen och rör inte kommentarerna', () => {
    vi.useFakeTimers();
    const { sat, s } = korHantering({ markers: [symbol], kkRader: [kommentar('marker:111')] });
    act(() => sat.api.deleteMarker(111));
    act(() => sat.api.raderaMedKommentar());
    expect(s.kkRadera).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(BORTTAGEN_MS + 700); });
    expect(s.kkRadera).toHaveBeenCalledWith('k-marker:111');

    // andra varvet: Ångra före tiden
    s.kkRadera.mockClear();
    const b = korHantering({ markers: [{ ...symbol, id: 333 }], kkRader: [kommentar('marker:333')] });
    act(() => b.sat.api.deleteMarker(333));
    act(() => b.sat.api.raderaMedKommentar());
    act(() => b.sat.api.angraBorttagen());
    expect(b.sat.st.markers.map((m: any) => m.id)).toEqual([333]);
    expect(b.sat.st.borttagenKvitto).toBeNull();
    act(() => { vi.advanceTimersByTime(BORTTAGEN_MS + 5000); });
    expect(b.s.kkRadera).not.toHaveBeenCalled();
  });

  it('ett eget område (boundary) städar sin yt-data direkt och har ingen Ångra-rad', () => {
    const omrade = { id: 444, isLine: true, lineType: 'boundary', path: [] };
    const { sat, s } = korHantering({ markers: [omrade] });
    act(() => sat.api.deleteMarker(444));
    expect(s.raderaYtaData).toHaveBeenCalledWith('omrade:444');
    expect(sat.st.borttagenKvitto).toBeNull();
  });

  it('Radera och flytta: nästa NYA markering som den här enheten satte får kommentaren (via den lokala kön först), en gång', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-01T10:00:00Z'));
    const fanns = { id: Date.now() + 1000, isMarker: true, type: 'warning', x: 7, y: 7 };   // fanns redan när raderingen gjordes (id >= nu)
    const { sat, s } = korHantering({ markers: [symbol, fanns], kkRader: [kommentar('marker:111')] });
    act(() => sat.api.deleteMarker(111));
    act(() => sat.api.raderaOchFlytta());
    expect(s.visaHornKvitto).toHaveBeenCalledWith('Kommentaren följer med nästa symbol du sätter', 'ok');
    // en markering som redan fanns (sedd) tar den aldrig, även om ett annat ändrats
    await act(async () => { sat.setMarkers((p: any[]) => p.map((m) => (m.id === fanns.id ? { ...m, x: 8 } : m))); });
    expect(s.kkFlytta).not.toHaveBeenCalled();
    // en markering från en annan skärm (andradAv) tas aldrig
    await act(async () => { sat.setMarkers((p: any[]) => [...p, { id: Date.now() + 5, isMarker: true, type: 'warning', x: 1, y: 1, andradAv: 'annan' }]); });
    expect(s.kkFlytta).not.toHaveBeenCalled();
    // en äldre markering (id före raderingen) tas aldrig
    await act(async () => { sat.setMarkers((p: any[]) => [...p, { id: Date.now() - 5000, isMarker: true, type: 'warning', x: 2, y: 2 }]); });
    expect(s.kkFlytta).not.toHaveBeenCalled();
    // en ny egen markering får kommentaren: kön skickas först, sedan flytten
    const ny = { id: Date.now() + 10, isMarker: true, type: 'warning', x: 5, y: 6 };
    await act(async () => { sat.setMarkers((p: any[]) => [...p, ny]); });
    expect(skickaVantandeForst).toHaveBeenCalledWith(8000);
    expect(s.kkFlytta).toHaveBeenCalledWith('marker:111', 'marker:' + ny.id);
    expect(s.visaHornKvitto).toHaveBeenCalledWith('Kommentaren följde med', 'ok');
    // parkeringen är släppt: ännu en ny markering flyttar ingenting mer
    await act(async () => { sat.setMarkers((p: any[]) => [...p, { id: Date.now() + 20, isMarker: true, type: 'warning', x: 9, y: 9 }]); });
    expect(s.kkFlytta).toHaveBeenCalledTimes(1);
  });

  it('Radera och flytta följer inte med till ett annat objekt: parkeringen släpps, också när man kommer tillbaka', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-01T10:00:00Z'));
    const { sat, s } = korHantering({ markers: [symbol], kkRader: [kommentar('marker:111')] });
    act(() => sat.api.deleteMarker(111));
    act(() => sat.api.raderaOchFlytta());
    await act(async () => { sat.setObjekt({ id: 'obj2' }); });
    await act(async () => { sat.setObjekt({ id: 'obj1' }); });
    await act(async () => { sat.setMarkers((p: any[]) => [...p, { id: Date.now() + 10, isMarker: true, type: 'warning', x: 5, y: 6 }]); });
    expect(s.kkFlytta).not.toHaveBeenCalled();
  });

  it('utan valt objekt raderas direkt (inga kommentarer att fråga om) och Radera och flytta gör ingenting', () => {
    const { sat, s } = korHantering({ markers: [symbol], kkRader: [kommentar('marker:111')], objekt: null });
    act(() => sat.api.deleteMarker(111));
    expect(sat.api.raderaKommentarFraga).toBeNull();
    expect(s.deleteMarkerFromDb).toHaveBeenCalledWith(111);
    act(() => sat.api.raderaOchFlytta());
    expect(s.visaHornKvitto).not.toHaveBeenCalled();
  });

  it('en äldre kommentar (markeringens eget fält) frågar men har ingen rad att radera: kkRadera rörs inte', () => {
    vi.useFakeTimers();
    const { sat, s } = korHantering({ markers: [{ ...symbol, comment: 'gammal text' }] });
    act(() => sat.api.deleteMarker(111));
    expect(sat.api.raderaKommentarFraga?.rader.every((r: any) => r.aldre)).toBe(true);
    act(() => sat.api.raderaMedKommentar());
    act(() => { vi.advanceTimersByTime(BORTTAGEN_MS + 5000); });
    expect(s.kkRadera).not.toHaveBeenCalled();
    expect(sat.st.markers).toHaveLength(0);
  });

  it('Ångra-raden försvinner efter BORTTAGEN_MS, och ett nytt borttag byter ut raden (den gamla timern får inte stänga den nya)', () => {
    vi.useFakeTimers();
    const b = { id: 222, isMarker: true, type: 'warning', x: 3, y: 4 };
    const { sat } = korHantering({ markers: [symbol, b] });
    act(() => sat.api.deleteMarker(111));
    expect(sat.st.borttagenKvitto?.marker.id).toBe(111);
    act(() => { vi.advanceTimersByTime(BORTTAGEN_MS - 2000); });
    act(() => sat.api.deleteMarker(222));
    expect(sat.st.borttagenKvitto?.marker.id).toBe(222);
    act(() => { vi.advanceTimersByTime(3000); });   // första timern hade gått ut nu
    expect(sat.st.borttagenKvitto?.marker.id).toBe(222);
    act(() => { vi.advanceTimersByTime(BORTTAGEN_MS); });
    expect(sat.st.borttagenKvitto).toBeNull();
  });

  it('kommentarstädningen avbryts när sidan lämnas: inget raderas efteråt', () => {
    vi.useFakeTimers();
    const { sat, s } = korHantering({ markers: [symbol], kkRader: [kommentar('marker:111')] });
    act(() => sat.api.deleteMarker(111));
    act(() => sat.api.raderaMedKommentar());
    sat.unmount();
    act(() => { vi.advanceTimersByTime(BORTTAGEN_MS + 5000); });
    expect(s.kkRadera).not.toHaveBeenCalled();
  });

  it('Radera justerade delar: "alla" tar bort alla boundary med fromVidaTd och städar yt-data; "bara den här" bara en; historik sparas', () => {
    const del = (id: number) => ({ id, isLine: true, lineType: 'boundary', fromVidaTd: 'td' + id, path: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }] });
    const ena = korHantering({ markers: [del(1), del(2), { id: 3, isMarker: true, type: 'highstump', x: 0, y: 0 }] });
    act(() => ena.sat.api.raderaJusterade(1, false));
    expect(ena.sat.st.markers.map((m: any) => m.id)).toEqual([2, 3]);
    expect(ena.s.deleteMarkerFromDb).toHaveBeenCalledWith(1);
    expect(ena.s.deleteMarkerFromDb).not.toHaveBeenCalledWith(2);
    expect(ena.s.raderaYtaData).toHaveBeenCalledWith('omrade:1');
    expect(ena.s.stangTraktKort).toHaveBeenCalledTimes(1);
    expect(ena.sat.st.history).toHaveLength(1);

    const alla = korHantering({ markers: [del(1), del(2), { id: 3, isMarker: true, type: 'highstump', x: 0, y: 0 }] });
    act(() => alla.sat.api.raderaJusterade(1, true));
    expect(alla.sat.st.markers.map((m: any) => m.id)).toEqual([3]);
    expect(alla.s.raderaYtaData).toHaveBeenCalledWith('omrade:1');
    expect(alla.s.raderaYtaData).toHaveBeenCalledWith('omrade:2');
    expect(alla.s.stangTraktKort).toHaveBeenCalledTimes(1);
    expect(alla.sat.st.history).toHaveLength(1);
  });

  it('"bara den här": grannkopian som satt ihop med den följer med till Vidas original och sparas, med kvitto', () => {
    const del = (id: number) => ({ id, isLine: true, lineType: 'boundary', fromVidaTd: 'td' + id, path: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }] });
    const { sat, s } = korHantering({ markers: [del(1), del(2)], vidaDelar: [{ partKey: 'td1', ringLngLat: [[14, 56], [14.1, 56], [14.1, 56.1], [14, 56]] }] });
    act(() => sat.api.raderaJusterade(1, false));
    expect(sat.st.markers.map((m: any) => m.id)).toEqual([2]);
    expect(sat.st.markers[0].path.length).toBeGreaterThanOrEqual(3);
    expect(sat.st.markers[0].path).not.toEqual(del(2).path);   // grannens kant är omräknad
    expect(s.saveMarkerToDb).toHaveBeenCalledTimes(1);
    expect(s.visaHornKvitto).toHaveBeenCalledWith('Grannens kant följer Vidas original', 'ok');
  });
});

describe('kommentarer utan symbol', () => {
  it('loggen läses först när listan öppnas, med markeringarnas id; ett läsfel blir "fel"', async () => {
    const fetchMock = vi.fn(async () => ({ json: async () => ({ ok: true, rader: [{ marker_id: '999' }] }) }));
    (globalThis as any).fetch = fetchMock;
    const { sat } = korHantering({ markers: [], kkRader: [kommentar('marker:999')], admin: true });
    await act(async () => { await Promise.resolve(); });
    expect(fetchMock).not.toHaveBeenCalled();
    await act(async () => { sat.api.setForaldralosOppen(true); await Promise.resolve(); await Promise.resolve(); });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect((fetchMock.mock.calls[0] as any)[0]).toContain('objekt=obj1&ids=999');
    expect(sat.api.foraldralosLogg).toEqual([{ marker_id: '999' }]);
    // ett fel: nytt anrop som kastar
    (globalThis as any).fetch = vi.fn(async () => { throw new Error('nät'); });
    const b = korHantering({ markers: [], kkRader: [kommentar('marker:999')], admin: true });
    await act(async () => { b.sat.api.setForaldralosOppen(true); await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });
    expect(b.sat.api.foraldralosLogg).toBe('fel');
  });
  const rader = [kommentar('marker:999'), kommentar('marker:111', { id: 'k2' })];
  it('bara planeraren, bara när markeringarna lästs från servern: kommentaren på en saknad markering är föräldralös', () => {
    const symbol = { id: 111, isMarker: true, type: 'warning', x: 0, y: 0 };
    const admin = korHantering({ markers: [symbol], kkRader: rader, admin: true });
    expect(admin.sat.api.foraldralosa.map((g) => g.markerId)).toEqual(['999']);
    const forare = korHantering({ markers: [symbol], kkRader: rader, admin: false });
    expect(forare.sat.api.foraldralosa).toEqual([]);
    const ejLast = korHantering({ markers: [symbol], kkRader: rader, admin: true, markersUppdateradAt: null });
    expect(ejLast.sat.api.foraldralosa).toEqual([]);
  });
  it('Ta bort tar bort kommentarerna; Återställ lägger tillbaka symbolen med samma id', () => {
    const { sat, s } = korHantering({ markers: [], kkRader: [kommentar('marker:999')], admin: true });
    const grupp = sat.api.foraldralosa[0];
    act(() => sat.api.taBortForaldralos(grupp));
    expect(s.kkRadera).toHaveBeenCalledWith('k-marker:999');
    act(() => sat.api.aterstallForaldralos(grupp, { marker_id: '999', typ: 'symbol', data: { type: 'highstump', x: 1, y: 2, isMarker: true }, raderad_at: '2026-12-01T10:00:00Z', raderad_av_namn: null, raderad_maskin: null, raderad_vy: null }));
    expect(sat.st.markers.map((m: any) => m.id)).toEqual([999]);
    expect(s.visaHornKvitto).toHaveBeenCalledWith('Högstubbe återställd', 'ok');
  });
});

type Plac = ReturnType<typeof useSymbolPlacering>;
function korPlacering(start: { selected?: string | null; korvy?: boolean; klarGaller?: boolean; objektListaVal?: boolean; klarAterAvlagg?: boolean; markers?: any[] } = {}) {
  const sat: { api: Plac; st: any; setSelected: (v: string | null) => void } = { api: null as any, st: null as any, setSelected: () => {} };
  const s = {
    setSelectedSymbol: vi.fn(), deleteMarkerFromDb: vi.fn(), saveToHistory: vi.fn(), visaKvitto: vi.fn(), startaAvlaggVagkontroll: vi.fn(), spara: vi.fn(async () => undefined),
    setInfoMarkagareVed: vi.fn(), setKlarStartMedVed: vi.fn(), setInfoStartVy: vi.fn(), setTraktOversiktOpen: vi.fn(), setAntalPrompt: vi.fn(), setKodPrompt: vi.fn(),
    setRecentSymbols: vi.fn(), setKlarAterAvlagg: vi.fn(), noteraPlus: vi.fn(),
  };
  const ref = { current: null as any };
  const egna = { current: new Set<string>() };
  const el = document.createElement('div'); const root = createRoot(el); roots.push(root);
  const C = () => {
    const [markers, setMarkers] = useState<any[]>(start.markers ?? []);
    const [vald, setVald] = useState<string | null>(start.selected ?? null);
    sat.setSelected = setVald;
    const markersRef = useRef<any[]>(markers); markersRef.current = markers;
    sat.api = useSymbolPlacering({
      selectedSymbol: vald, setSelectedSymbol: s.setSelectedSymbol, setMarkers, markers, markersRef, deleteMarkerFromDb: s.deleteMarkerFromDb, saveToHistory: s.saveToHistory,
      latLonToSvg, svgToLatLon, korvyActive: start.korvy ?? false, klarGaller: start.klarGaller ?? false, visaKvitto: s.visaKvitto, symbolNamn: (t: string) => ({ highstump: 'Högstubbe', landing: 'Avlägg', firewood: 'Ved', eternitytree: 'Evighetsträd', odlingsrose: 'Odlingsröse' } as any)[t] ?? t,
      korvyEgnaMarkorRef: egna, startaAvlaggVagkontroll: s.startaAvlaggVagkontroll, klarHook: { spara: s.spara }, klarFalt: { ved: {} },
      setInfoMarkagareVed: s.setInfoMarkagareVed, setKlarStartMedVed: s.setKlarStartMedVed, setInfoStartVy: s.setInfoStartVy, setTraktOversiktOpen: s.setTraktOversiktOpen,
      setAntalPrompt: s.setAntalPrompt, setKodPrompt: s.setKodPrompt, objektListaVal: start.objektListaVal ?? false, setRecentSymbols: s.setRecentSymbols,
      klarAterAvlagg: start.klarAterAvlagg ?? false, setKlarAterAvlagg: s.setKlarAterAvlagg, noteraPlus: s.noteraPlus, placeraSymbolRef: ref,
    });
    sat.st = { markers };
    return null;
  };
  act(() => root.render(<C />));
  return { sat, s, ref, egna };
}

describe('placera symbol', () => {
  it('EN väg: placeraSymbolRef pekar på placeraSymbol, markören får x/y ur trycket, läget släpps och användningen noteras', () => {
    const { sat, s, ref, egna } = korPlacering({ selected: 'highstump', korvy: true });
    expect(ref.current).toBe(sat.api.placeraSymbol);
    act(() => sat.api.placeraSymbol('highstump', 56.1, 14.2));
    expect(sat.st.markers).toHaveLength(1);
    expect(sat.st.markers[0]).toMatchObject({ type: 'highstump', isMarker: true, x: 14200, y: 56100 });
    expect(egna.current.has(String(sat.st.markers[0].id))).toBe(true);
    expect(s.setSelectedSymbol).toHaveBeenCalledWith(null);
    expect(s.noteraPlus).toHaveBeenCalledWith({ typ: 'symbol', id: 'highstump' });
    expect(s.visaKvitto).toHaveBeenCalledWith('Högstubbe satt', 'ok', sat.st.markers[0].id);
    expect(s.saveToHistory).not.toHaveBeenCalled();   // körvyn sparar ingen historik
  });

  it('planeringen sparar historik och frågar antal för räknade typer; osäker position syns i kvittot', () => {
    const { sat, s } = korPlacering({ selected: 'eternitytree', klarGaller: true });
    act(() => sat.api.placeraSymbol('eternitytree', 56.1, 14.2, 12));
    expect(s.saveToHistory).toHaveBeenCalledTimes(1);
    expect(s.setAntalPrompt).toHaveBeenCalledWith({ markerId: String(sat.st.markers[0].id), type: 'eternitytree' });
    expect(s.visaKvitto).toHaveBeenCalledWith('Evighetsträd satt · osäker ±12 m', 'ok', sat.st.markers[0].id);
  });

  it('dubbeltryck: samma typ på samma punkt inom 3 s är EN symbol, och kvittot med Ångra går till den som redan sattes', () => {
    const { sat, s } = korPlacering({ selected: 'highstump', korvy: true });
    act(() => { sat.api.placeraSymbol('highstump', 56.1, 14.2); sat.api.placeraSymbol('highstump', 56.1, 14.2); });
    expect(sat.st.markers).toHaveLength(1);
    expect(loggaHamtning).toHaveBeenCalledWith('markering:dubbeltryck', 0, expect.objectContaining({ typ: 'highstump' }));
    expect(s.visaKvitto).toHaveBeenLastCalledWith('Högstubbe satt', 'ok', sat.st.markers[0].id);
    // en annan typ på samma punkt är ingen dubblett
    act(() => sat.api.placeraSymbol('warning', 56.1, 14.2));
    expect(sat.st.markers).toHaveLength(2);
  });

  it('avlägg startar vägkontrollen med den nya markeringens id; ved sparar platsen i klarfälten och öppnar Klar med trakten på vedvyn', () => {
    const { sat, s } = korPlacering({ selected: 'landing', korvy: true, klarAterAvlagg: true });
    act(() => sat.api.placeraSymbol('landing', 56.1, 14.2));
    expect(sat.st.markers[0].roadCheck).toEqual({ status: 'loading', tillstand: 'ej_sokt' });
    expect(s.startaAvlaggVagkontroll).toHaveBeenCalledWith(sat.st.markers[0].id, 56.1, 14.2);
    expect(s.setKlarAterAvlagg).toHaveBeenCalledWith(false);   // tillbaka till Klar med trakten?
    expect(s.setInfoStartVy).toHaveBeenCalledWith('klar');

    const v = korPlacering({ selected: 'firewood', klarGaller: true });
    act(() => v.sat.api.placeraSymbol('firewood', 56.2, 14.3));
    expect(v.s.spara).toHaveBeenCalledWith({ ved: { plats: 'karta', lat: 56.2, lng: 14.3, markeringId: String(v.sat.st.markers[0].id) } });
    expect(v.s.setKlarStartMedVed).toHaveBeenCalledWith(true);
    expect(v.s.setInfoMarkagareVed).toHaveBeenCalledWith(true);
    expect(v.s.setInfoStartVy).toHaveBeenCalledWith('klar');
    expect(v.s.setTraktOversiktOpen).toHaveBeenCalledWith(true);
    expect(v.s.noteraPlus).not.toHaveBeenCalled();   // ved är ingen verktygssymbol
    expect(v.s.setRecentSymbols).not.toHaveBeenCalled();
  });

  it('odlingsröse: läget ligger kvar (flera i rad) och ↩ tar bort det senaste ur listan och databasen', () => {
    const { sat, s } = korPlacering({ selected: 'odlingsrose', korvy: true });
    vi.useFakeTimers();   // id = Date.now(): två tryck i samma millisekund skulle få samma id
    vi.setSystemTime(new Date('2026-12-01T10:00:00Z'));
    act(() => sat.api.placeraSymbol('odlingsrose', 56.1, 14.2));
    vi.setSystemTime(new Date('2026-12-01T10:00:05Z'));
    act(() => sat.api.placeraSymbol('odlingsrose', 56.2, 14.3));
    expect(sat.api.roseSatta).toHaveLength(2);
    expect(s.setSelectedSymbol).not.toHaveBeenCalled();
    const senaste = sat.st.markers[1].id;
    act(() => sat.api.angraRose());
    expect(sat.api.roseSatta).toHaveLength(1);
    expect(sat.st.markers).toHaveLength(1);
    expect(s.deleteMarkerFromDb).toHaveBeenCalledWith(senaste);
  });
});

describe('placera symbol — lägen', () => {
  it('antalsfrågan hör till planeringen: i körvyn frågas inget, i planeringen frågas antal', () => {
    const k = korPlacering({ selected: 'eternitytree', korvy: true });
    act(() => k.sat.api.placeraSymbol('eternitytree', 56.1, 14.2));
    expect(k.s.setAntalPrompt).not.toHaveBeenCalled();
    const p = korPlacering({ selected: 'eternitytree', korvy: false });
    act(() => p.sat.api.placeraSymbol('eternitytree', 56.1, 14.2));
    expect(p.s.setAntalPrompt).toHaveBeenCalledTimes(1);
  });

  it('hänglåskoden frågas bara i planeringsläget (objektlistan), aldrig i maskinen', () => {
    const p = korPlacering({ selected: GRIND_TYP, objektListaVal: true });
    act(() => p.sat.api.placeraSymbol(GRIND_TYP, 56.1, 14.2));
    expect(p.s.setKodPrompt).toHaveBeenCalledWith(String(p.sat.st.markers[0].id));
    const m = korPlacering({ selected: GRIND_TYP, objektListaVal: false });
    act(() => m.sat.api.placeraSymbol(GRIND_TYP, 56.1, 14.2));
    expect(m.s.setKodPrompt).not.toHaveBeenCalled();
  });

  it('rösena nollas när läget släpps (symbolen bortvald)', () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-01T10:00:00Z'));
    const { sat } = korPlacering({ selected: 'odlingsrose', korvy: true });
    act(() => sat.api.placeraSymbol('odlingsrose', 56.1, 14.2));
    expect(sat.api.roseSatta).toHaveLength(1);
    act(() => sat.setSelected(null));
    expect(sat.api.roseSatta).toHaveLength(0);
  });
});
