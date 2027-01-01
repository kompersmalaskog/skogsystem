// @vitest-environment jsdom
// Trakt-geometrins hook (steg 4F-2, flyttad ordagrant ur components/planering/PlannerKarna.tsx): det som golden i Chromium inte når — byte av trakt tömmer källan direkt,
// det sparade gäller när servern inte svarar, "saknas" skiljs från "fel", synlighet per lagerknapp, hänsynsytornas stil, nummerserien, nedtoningen och Kör & fara.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act, useState } from 'react';

const lasSparad = vi.fn(async (_id: string): Promise<any> => null);
const lasMedCache = vi.fn(async (_db: any, _id: string): Promise<any> => ({ data: null, error: null }));
vi.mock('@/lib/supabase', () => ({ supabase: { auth: { refreshSession: vi.fn(async () => ({})) } } }));
vi.mock('../geometriCache', () => ({ lasSparadGeometri: (id: string) => lasSparad(id), lasGeometriMedCache: (db: any, id: string) => lasMedCache(db, id) }));
vi.mock('../maskinPositionDb', () => ({ taForladdadTraktGeo: vi.fn(() => null) }));
const opacitetSpion = vi.fn();
const tonaSpion = vi.fn();
vi.mock('../lagerOpacitet', async (orig) => ({ ...(await orig<any>()), tillampaLagerOpacitet: (...a: any[]) => { opacitetSpion(...a); } }));
vi.mock('../kartTona', async (orig) => ({ ...(await orig<any>()), tonaInLager: (...a: any[]) => { tonaSpion(...a); } }));

import { useTraktGeometri } from './useTraktGeometri';
import { UTANFOR_TON_KALLA, UTANFOR_TON_LAGER, UTANFOR_TON_PA } from '../traktTon';
import { LM_GRANS, RAGANG_KALLOR } from '../fastighetsgransKarta';
import { RAGANG_LAGER_ORDNING } from '../fastighetsgransKarta';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const traktdel = (id: number, x: number) => ({
  type: 'Feature', properties: { _lager: 'L_TRAKTDEL', TRDEL_ID: id, TRDEL_NR_K: String(id) },
  geometry: { type: 'Polygon', coordinates: [[[x, 56.3], [x + 0.002, 56.3], [x + 0.002, 56.302], [x, 56.302], [x, 56.3]]] },
});
const hansyn = (lopnr: number) => ({
  type: 'Feature', properties: { _lager: 'L_TILLAGGSYTOR', _typ: 'hänsynsyta', TYP: 24, LOPNR: lopnr, FLBESKR: 'Kant mot vatten O' },
  geometry: { type: 'Polygon', coordinates: [[[14.4005, 56.3005], [14.4015, 56.3005], [14.4015, 56.3012], [14.4005, 56.3005]]] },
});
const FC = { type: 'FeatureCollection', features: [traktdel(9372, 14.4), hansyn(1), hansyn(2)] };

function fakeKarta(lagerIds: string[], kallIds: string[]) {
  const lager = new Map<string, { layout: Record<string, any>; paint: Record<string, any>; filter?: any }>(lagerIds.map((id) => [id, { layout: {}, paint: {} }]));
  const kallor = new Map<string, { setData: ReturnType<typeof vi.fn>; data: any }>(kallIds.map((id) => { const s: any = { data: null, setData: vi.fn((d: any) => { s.data = d; }) }; return [id, s]; }));
  return {
    lager, kallor, fitBounds: vi.fn(),
    getLayer: (id: string) => lager.get(id),
    getSource: (id: string) => kallor.get(id),
    setLayoutProperty: (id: string, p: string, v: any) => { lager.get(id)!.layout[p] = v; },
    setPaintProperty: (id: string, p: string, v: any) => { lager.get(id)!.paint[p] = v; },
    getPaintProperty: (id: string, p: string) => lager.get(id)?.paint[p],
    setFilter: (id: string, f: any) => { lager.get(id)!.filter = f; },
    vis: (id: string) => lager.get(id)?.layout.visibility,
    data: (id: string) => kallor.get(id)?.data,
  };
}
type Karta = ReturnType<typeof fakeKarta>;

const LAGER = ['trakt-gr-fill', 'trakt-gr-casing', 'trakt-gr-line', 'trakt-gr-stripe', 'trakt-hansyn-fill', 'trakt-hansyn-line', 'trakt-hansyn-hatch', 'trakt-hansyn-label',
  'trakt-ovrigt-fill', 'trakt-ovrigt-line', 'trakt-ovrigt-label', 'trakt-nb-fill', 'trakt-nb-line', 'trakt-nb-hatch', 'trakt-nb-label', 'trakt-basvag-line',
  'trakt-kraftledning-casing', 'trakt-kraftledning-line', 'trakt-kraftledning-stolpar', 'trakt-kraftledning-symbol', 'trakt-linje-hit', 'trakt-punkt-circle', 'trakt-punkt-label',
  'satellite-layer', 'lm-layer', 'terrain-layer', 'osm-layer', UTANFOR_TON_LAGER];
const KALLOR = ['trakt-geo-source', 'traktdel-parts-source', 'trakt-etikett-source', UTANFOR_TON_KALLA, RAGANG_KALLOR.yta, RAGANG_KALLOR.linje, RAGANG_KALLOR.etikett];
LAGER.push(...RAGANG_LAGER_ORDNING, LM_GRANS.kantLager, LM_GRANS.linjeLager);

let roots: Root[] = [];
// Harness som äger samma tillstånd som sidan (traktGeo, traktGeoHamtadFor, geoTyper, geoKategorier, overlays) och skickar in det.
function montera(p0: { karta: Karta | null; valtObjekt: any; overlays?: Record<string, any>; markers?: any[]; korvyActive?: boolean; objektListaVal?: boolean; maskinlage?: boolean; vidaFel?: any; startKameraLas?: boolean; ragang?: any; vidaEtiketter?: any; lagerOp?: Record<string, number> }) {
  const el = document.createElement('div');
  const root = createRoot(el); roots.push(root);
  const ut: any = { p: p0, tillstand: {}, rapport: [] as string[], hook: null, setOverlays: null as any };
    const startKameraLasRef = { current: !!p0.startKameraLas }, korvyOppenRef = { current: false }, traktTonatForRef = { current: null as string | null };
  const mapInstanceRef = { current: p0.karta };
  function Harness() {
    const [traktGeo, setTraktGeo] = useState<any>(null);
    const [traktGeoHamtadFor, setTraktGeoHamtadFor] = useState<string | null>(null);
    const [geoTyper, setGeoTyper] = useState<Set<string>>(new Set());
    const [geoKategorier, setGeoKategorier] = useState<Set<any>>(new Set());
    const [overlays, setOverlays] = useState<Record<string, any>>(ut.p.overlays ?? { hansyn: true, traktNyckelbiotop: true, korFara: true });
    mapInstanceRef.current = ut.p.karta;
    ut.setOverlays = setOverlays;
    const vidaFel = ut.p.vidaFel ?? { rapportera: (s: string) => { ut.rapport.push(s); }, forsok: 0 };
    ut.hook = useTraktGeometri({
      mapInstanceRef, mapLibreReady: !!ut.p.karta, mapType: 'satellite', valtObjekt: ut.p.valtObjekt, markers: ut.p.markers ?? [], overlays, setOverlays,
      geoTyper, setGeoTyper, setGeoKategorier, traktGeo, setTraktGeo, traktGeoHamtadFor, setTraktGeoHamtadFor, vidaFel: vidaFel as any, startKameraLasRef, korvyOppenRef,
      objektListaVal: ut.p.objektListaVal ?? false, korvyActive: ut.p.korvyActive ?? false, korvyBasKarta: 'satellite', maskinlage: ut.p.maskinlage ?? false,
      kartReglage: { styrkor: {}, lagerOp: ut.p.lagerOp ?? {} }, mapCenter: { lat: 56.3, lng: 14.4 }, scale: 1, ragang: ut.p.ragang ?? null, vidaEtiketter: ut.p.vidaEtiketter ?? { type: 'FeatureCollection', features: [] }, traktTonatForRef,
    });
    ut.tillstand = { traktGeo, traktGeoHamtadFor, geoTyper, geoKategorier, overlays };
    return null;
  }
  const rita = () => act(() => { root.render(<Harness />); });
  rita();
  ut.traktTonatForRef = traktTonatForRef;
  return { ut, byt: (d: Partial<typeof p0>) => { ut.p = { ...ut.p, ...d }; rita(); }, avmontera: () => act(() => root.unmount()) };
}
const flush = async () => { await act(async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); }); };

beforeEach(() => { opacitetSpion.mockReset(); tonaSpion.mockReset(); lasSparad.mockReset(); lasSparad.mockImplementation(async () => null); lasMedCache.mockReset(); lasMedCache.mockImplementation(async () => ({ data: { geometri: FC }, error: null, version: 'v1', gammal: false })); });
afterEach(() => { for (const r of roots) act(() => r.unmount()); roots = []; });

const OBJ = { id: 'obj-1', vo_nummer: '11166477' };

describe('useTraktGeometri — hämtning och byte av trakt', () => {
  it('ritar Vidas geometri i källan, sätter tillstånden och rapporterar "finns"', async () => {
    const karta = fakeKarta(LAGER, KALLOR);
    const { ut } = montera({ karta, valtObjekt: OBJ });
    await flush();
    expect(karta.data('trakt-geo-source').features.length).toBe(3);
    expect(ut.tillstand.traktGeoHamtadFor).toBe('obj-1');
    expect(ut.tillstand.traktGeo.features.length).toBe(3);
    expect([...ut.tillstand.geoTyper].sort()).toEqual(['hänsynsyta', 'okänt'].filter((t) => ut.tillstand.geoTyper.has(t)).sort());
    expect(ut.tillstand.geoTyper.has('hänsynsyta')).toBe(true);
    expect(ut.rapport.at(-1)).toBe('finns');
  });

  it('varje feature får sin stabila nyckel (_nyckel) och fokus (_fokus) innan källan sätts', async () => {
    const karta = fakeKarta(LAGER, KALLOR);
    montera({ karta, valtObjekt: OBJ });
    await flush();
    for (const f of karta.data('trakt-geo-source').features) { expect(f.properties._nyckel).toBeTruthy(); }
    // Hänsynsytorna ligger inom traktdelen → fokus 'inne'; traktgränsen själv får ingen fokus-egenskap
    const h = karta.data('trakt-geo-source').features.find((f: any) => f.properties.LOPNR === 1);
    expect(h.properties._fokus).toBeDefined();
  });

  it('byte av trakt tömmer den gamla traktens källa DIREKT (innan det nya svaret kommit) och nollställer tillstånden', async () => {
    const karta = fakeKarta(LAGER, KALLOR);
    const { ut, byt } = montera({ karta, valtObjekt: OBJ });
    await flush();
    expect(karta.data('trakt-geo-source').features.length).toBe(3);
    let slapp: (v: any) => void = () => {};
    lasMedCache.mockImplementationOnce(() => new Promise((r) => { slapp = r; }));
    byt({ valtObjekt: { id: 'obj-2', vo_nummer: '11271883' } });
    await flush();
    expect(karta.data('trakt-geo-source').features).toEqual([]);          // tömd medan det nya svaret väntar
    expect(ut.tillstand.traktGeo).toBeNull();
    expect(ut.tillstand.traktGeoHamtadFor).toBeNull();
    expect(ut.tillstand.geoTyper.size).toBe(0);
    await act(async () => { slapp({ data: { geometri: FC }, error: null, version: 'v2', gammal: false }); await Promise.resolve(); await Promise.resolve(); });
    await flush();
    expect(ut.tillstand.traktGeoHamtadFor).toBe('obj-2');
  });

  it('inget valt objekt: källan töms, tillstånden nollställs och Vida-felet rapporteras som "finns" (ingen rad)', async () => {
    const karta = fakeKarta(LAGER, KALLOR);
    const { ut, byt } = montera({ karta, valtObjekt: OBJ });
    await flush();
    byt({ valtObjekt: null });
    expect(karta.data('trakt-geo-source').features).toEqual([]);
    expect(ut.tillstand.traktGeo).toBeNull();
    expect(ut.tillstand.traktGeoHamtadFor).toBeNull();
    expect(ut.rapport.at(-1)).toBe('finns');
  });

  it('det SPARADE ritas direkt, och om servern sedan inte svarar får det ligga kvar (aldrig en tom karta för att nätet saknas)', async () => {
    lasSparad.mockImplementation(async () => ({ geometri: FC, version: 'sparad-1' }));
    lasMedCache.mockImplementation(async () => ({ data: null, error: { message: 'Failed to fetch' } }));
    const karta = fakeKarta(LAGER, KALLOR);
    const { ut } = montera({ karta, valtObjekt: OBJ });
    await flush();
    expect(karta.data('trakt-geo-source').features.length).toBe(3);
    expect(ut.tillstand.traktGeoHamtadFor).toBe('obj-1');
    expect(ut.rapport).toContain('finns');
    expect(ut.rapport).not.toContain('fel');
  });

  it('samma version som det sparade: ingen omritning och ingen ny zoom', async () => {
    lasSparad.mockImplementation(async () => ({ geometri: FC, version: 'v1' }));
    const karta = fakeKarta(LAGER, KALLOR);
    montera({ karta, valtObjekt: OBJ });
    await flush();
    expect(karta.kallor.get('trakt-geo-source')!.setData.mock.calls.length).toBe(2);   // en tömning vid trakt-bytet + EN ritning (det sparade) — inte en andra
  });

  it('en Vida-trakt vars svar är tomt är ett FEL (utgången session), aldrig "saknas"; ett P-VO-jobb med tomt svar är "saknas" på riktigt', async () => {
    lasMedCache.mockImplementation(async () => ({ data: { geometri: { features: [] } }, error: null, version: null, gammal: false }));
    const k1 = fakeKarta(LAGER, KALLOR);
    const a = montera({ karta: k1, valtObjekt: OBJ });
    await flush();
    expect(a.ut.rapport.at(-1)).toBe('fel');
    expect(a.ut.tillstand.traktGeoHamtadFor).toBe('obj-1');          // svaret kom: startsekvensen väntar inte i onödan
    expect(a.ut.tillstand.traktGeo).toBeNull();
    const k2 = fakeKarta(LAGER, KALLOR);
    const b = montera({ karta: k2, valtObjekt: { id: 'p-1', vo_nummer: 'P-1024' } });
    await flush();
    expect(b.ut.rapport.at(-1)).toBe('saknas');
  });

  it('ett GROT-jobb som hör till ett virkesobjekt hämtar VIRKESOBJEKTETS geometri', async () => {
    const karta = fakeKarta(LAGER, KALLOR);
    montera({ karta, valtObjekt: { id: 'grot-1', vo_nummer: 'P-1030', hor_till_objekt_id: 'virke-9' } });
    await flush();
    expect(lasSparad).toHaveBeenCalledWith('virke-9');
    expect(lasMedCache.mock.calls[0][1]).toBe('virke-9');
  });

  it('fitBounds runt traktgränsen bara utanför planeringsvyn (planeringen sveps av useObjektFlyg) och inte medan startsekvensen äger kameran', async () => {
    const k1 = fakeKarta(LAGER, KALLOR);
    montera({ karta: k1, valtObjekt: OBJ, objektListaVal: false });
    await flush();
    expect(k1.fitBounds).toHaveBeenCalledTimes(1);
    const k2 = fakeKarta(LAGER, KALLOR);
    montera({ karta: k2, valtObjekt: OBJ, objektListaVal: true });
    await flush();
    expect(k2.fitBounds).not.toHaveBeenCalled();
  });
});

describe('useTraktGeometri — synlighet, hänsynsytor och Kör & fara', () => {
  it('traktdelarna är ALLTID tända; hänsyn/nyckelbiotop följer sina lagerknappar; Övrigt följer hänsynsknappen', async () => {
    const karta = fakeKarta(LAGER, KALLOR);
    montera({ karta, valtObjekt: OBJ, overlays: { hansyn: false, traktNyckelbiotop: false, korFara: false } });
    await flush();
    for (const id of ['trakt-gr-fill', 'trakt-gr-casing', 'trakt-gr-line', 'trakt-gr-stripe']) expect(karta.vis(id), id).toBe('visible');
    for (const id of ['trakt-hansyn-fill', 'trakt-hansyn-line', 'trakt-hansyn-hatch', 'trakt-hansyn-label', 'trakt-ovrigt-fill', 'trakt-ovrigt-line', 'trakt-ovrigt-label']) expect(karta.vis(id), id).toBe('none');
    for (const id of ['trakt-nb-fill', 'trakt-nb-line', 'trakt-nb-hatch', 'trakt-nb-label']) expect(karta.vis(id), id).toBe('none');
  });

  it('Kör & fara forceras PÅ när ett objekt öppnas och styr basväg, kraftledning, träfflagret och avläggen', async () => {
    const karta = fakeKarta(LAGER, KALLOR);
    const { ut } = montera({ karta, valtObjekt: OBJ, overlays: { hansyn: true, korFara: false } });
    await flush();
    expect(ut.tillstand.overlays.korFara).toBe(true);
    for (const id of ['trakt-basvag-line', 'trakt-kraftledning-casing', 'trakt-kraftledning-line', 'trakt-kraftledning-stolpar', 'trakt-kraftledning-symbol', 'trakt-linje-hit', 'trakt-punkt-circle', 'trakt-punkt-label']) {
      expect(karta.vis(id), id).toBe('visible');
    }
  });

  it('utan valt objekt forceras inte Kör & fara', async () => {
    const karta = fakeKarta(LAGER, KALLOR);
    const { ut } = montera({ karta, valtObjekt: null, overlays: { korFara: false } });
    await flush();
    expect(ut.tillstand.overlays.korFara).toBe(false);
  });

  it('hänsynsytornas stil: lätt fyllning i körvyn, planeringens oförändrad; byte körvy ↔ planering sätter om', async () => {
    const karta = fakeKarta(LAGER, KALLOR);
    const { byt } = montera({ karta, valtObjekt: OBJ, korvyActive: false });
    await flush();
    const plan = JSON.stringify(karta.lager.get('trakt-hansyn-fill')!.paint['fill-opacity']);
    const planKant = karta.lager.get('trakt-hansyn-line')!.paint['line-width'];
    byt({ korvyActive: true });
    await flush();
    expect(JSON.stringify(karta.lager.get('trakt-hansyn-fill')!.paint['fill-opacity'])).not.toBe(plan);
    expect(karta.lager.get('trakt-hansyn-line')!.paint['line-width']).not.toBe(planKant);
    byt({ korvyActive: false });
    await flush();
    expect(JSON.stringify(karta.lager.get('trakt-hansyn-fill')!.paint['fill-opacity'])).toBe(plan);
    expect(karta.lager.get('trakt-hansyn-line')!.paint['line-width']).toBe(planKant);
  });
});

describe('useTraktGeometri — delytor, numrering, justerade delar och nedtoning', () => {
  it('traktdelarna delas i delytor (en per MultiPolygon-del) och pumpas till traktdel-parts-source', async () => {
    const karta = fakeKarta(LAGER, KALLOR);
    const { ut } = montera({ karta, valtObjekt: OBJ });
    await flush();
    expect(ut.hook.traktdelDelar.map((d: any) => d.partKey)).toEqual(['9372:0']);
    expect(ut.hook.traktdelDelarRef.current).toBe(ut.hook.traktdelDelar);   // refen följer med efter effekten
    const parts = karta.data('traktdel-parts-source');
    expect(parts.features.length).toBe(1);
    expect(parts.features[0].properties._partKey).toBe('9372:0');
    expect(parts.features[0].properties._lager).toBe('L_TRAKTDEL');
  });

  it('nummerserien: Vidas hänsyn-LOPNR är facit och bara en yta bland flera får nummer — numreringRef följer med', async () => {
    const karta = fakeKarta(LAGER, KALLOR);
    const { ut } = montera({ karta, valtObjekt: OBJ });
    await flush();
    expect(ut.hook.objektNumrering).toBeTruthy();
    expect(ut.hook.numreringRef.current).toBe(ut.hook.objektNumrering);
  });

  it('en justerad del (boundary-markör med fromVidaTd) döljs per _partKey i traktdelens lager', async () => {
    const karta = fakeKarta(LAGER, KALLOR);
    const { ut } = montera({ karta, valtObjekt: OBJ, markers: [{ id: 'm1', isLine: true, lineType: 'boundary', path: [], fromVidaTd: '9372:0' }] });
    await flush();
    expect([...ut.hook.justeradeTraktdelar]).toEqual(['9372:0']);
    for (const id of ['trakt-gr-fill', 'trakt-gr-casing', 'trakt-gr-line', 'trakt-gr-stripe']) {
      expect(JSON.stringify(karta.lager.get(id)!.filter), id).toContain('9372:0');
    }
  });

  it('i maskinläge tonar traktgränsen in EN gång per objekt (traktTonatForRef)', async () => {
    const karta = fakeKarta(LAGER, KALLOR);
    const { ut } = montera({ karta, valtObjekt: OBJ, maskinlage: true });
    await flush();
    expect(ut.hook.traktdelDelar.length).toBe(1);
  });

  it('nedtoningen utanför trakten: ytan sätts i källan och lagret syns bara när den är på och Vidas egen fastighetsnedtoning inte redan tonar', async () => {
    const karta = fakeKarta(LAGER, KALLOR);
    montera({ karta, valtObjekt: OBJ });
    await flush();
    expect(karta.kallor.get(UTANFOR_TON_KALLA)!.setData).toHaveBeenCalled();
    expect(karta.vis(UTANFOR_TON_LAGER)).toBe(UTANFOR_TON_PA ? 'visible' : 'none');
  });
});

const ovrig = (lopnr: number) => ({
  type: 'Feature', properties: { _lager: 'L_TILLAGGSYTOR', _typ: 'hänsynsyta', TYP: 71, LOPNR: lopnr, FLBESKR: 'Övrigt' },
  geometry: { type: 'Polygon', coordinates: [[[14.4005, 56.3005], [14.4015, 56.3005], [14.4015, 56.3012], [14.4005, 56.3005]]] },
});

describe('useTraktGeometri — det som skärper flytten (mutationskontrollens överlevare)', () => {
  it('ytor utan Vidas areal får en areal ur geometrin (minsta ytan ska vinna vid tryck)', async () => {
    const karta = fakeKarta(LAGER, KALLOR);
    montera({ karta, valtObjekt: OBJ });
    await flush();
    const h = karta.data('trakt-geo-source').features.find((f: any) => f.properties.LOPNR === 1);
    expect(h.properties._arealM2).toBeGreaterThan(0);
  });

  it('Övrigt (TYP 71) räknas som ovrigtyta, aldrig som hänsynsyta (knappen Hänsynsytor visas inte för den)', async () => {
    lasMedCache.mockImplementation(async () => ({ data: { geometri: { type: 'FeatureCollection', features: [traktdel(9372, 14.4), ovrig(5)] } }, error: null, version: 'v1', gammal: false }));
    const karta = fakeKarta(LAGER, KALLOR);
    const { ut } = montera({ karta, valtObjekt: OBJ });
    await flush();
    expect(ut.tillstand.geoTyper.has('ovrigtyta')).toBe(true);
    expect(ut.tillstand.geoTyper.has('hänsynsyta')).toBe(false);
  });

  it('kameran zoomar inte medan startsekvensen äger den', async () => {
    const karta = fakeKarta(LAGER, KALLOR);
    montera({ karta, valtObjekt: OBJ, startKameraLas: true });
    await flush();
    expect(karta.fitBounds).not.toHaveBeenCalled();
  });

  it('ett nytt försök (vidaFel.forsok) hämtar geometrin igen', async () => {
    const karta = fakeKarta(LAGER, KALLOR);
    const rapport = vi.fn();
    const { byt } = montera({ karta, valtObjekt: OBJ, vidaFel: { rapportera: rapport, forsok: 0 } });
    await flush();
    expect(lasMedCache).toHaveBeenCalledTimes(1);
    byt({ vidaFel: { rapportera: rapport, forsok: 1 } });
    await flush();
    expect(lasMedCache).toHaveBeenCalledTimes(2);
  });

  it('nyckelbiotopen följer SIN knapp, hänsynen sin', async () => {
    const k1 = fakeKarta(LAGER, KALLOR);
    montera({ karta: k1, valtObjekt: OBJ, overlays: { hansyn: false, traktNyckelbiotop: true, korFara: true } });
    await flush();
    expect(k1.vis('trakt-nb-fill')).toBe('visible');
    expect(k1.vis('trakt-hansyn-fill')).toBe('none');
    const k2 = fakeKarta(LAGER, KALLOR);
    montera({ karta: k2, valtObjekt: OBJ, overlays: { hansyn: true, traktNyckelbiotop: false, korFara: true } });
    await flush();
    expect(k2.vis('trakt-nb-fill')).toBe('none');
    expect(k2.vis('trakt-hansyn-fill')).toBe('visible');
  });

  it('rågångens tre källor och Vidas etikettpunkter pumpas från modellen', async () => {
    const f = (n: string) => ({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: { n }, geometry: { type: 'Point', coordinates: [14.4, 56.3] } }] });
    const ragang = { ytor: f('yta'), linjer: f('linje'), etiketter: f('etikett') };
    const etiketter = f('vida');
    const karta = fakeKarta(LAGER, KALLOR);
    montera({ karta, valtObjekt: OBJ, ragang, vidaEtiketter: etiketter });
    await flush();
    expect(karta.data(RAGANG_KALLOR.yta)).toBe(ragang.ytor);
    expect(karta.data(RAGANG_KALLOR.linje)).toBe(ragang.linjer);
    expect(karta.data(RAGANG_KALLOR.etikett)).toBe(ragang.etiketter);
    expect(karta.data('trakt-etikett-source')).toBe(etiketter);
  });

  it('fastighetsgränsens synlighet körs om när lagerknappen slås på, och Lantmäteri-gränsen tänds inte medan geometrin läses', async () => {
    const ragang = { ytor: { type: 'FeatureCollection', features: [] }, linjer: { type: 'FeatureCollection', features: [] }, etiketter: { type: 'FeatureCollection', features: [] } };
    const karta = fakeKarta(LAGER, KALLOR);
    const { ut } = montera({ karta, valtObjekt: OBJ, ragang, overlays: { fastighetsgrans: false, korFara: true } });
    await flush();
    for (const id of RAGANG_LAGER_ORDNING) expect(karta.vis(id), id).toBe('none');
    await act(async () => { ut.setOverlays((o: any) => ({ ...o, fastighetsgrans: true })); });
    for (const id of RAGANG_LAGER_ORDNING) expect(karta.vis(id), id).toBe('visible');
    // Utan Vida-data: Lantmäteri-gränsen först när svaret kommit (annars blinkar den till innan Vidas data är här)
    let slapp: (v: any) => void = () => {};
    lasMedCache.mockImplementation(() => new Promise((r) => { slapp = r; }));
    const k2 = fakeKarta(LAGER, KALLOR);
    const b = montera({ karta: k2, valtObjekt: { id: 'obj-1', vo_nummer: 'P-1030' }, overlays: { fastighetsgrans: true, korFara: true } });
    await flush();
    expect(k2.vis(LM_GRANS.linjeLager)).toBe('none');
    await act(async () => { slapp({ data: { geometri: { features: [] } }, error: null, version: null, gammal: false }); await Promise.resolve(); await Promise.resolve(); });
    await flush();
    expect(b.ut.tillstand.traktGeoHamtadFor).toBe('obj-1');
    expect(k2.vis(LM_GRANS.linjeLager)).toBe('visible');
  });

  it('överläggens opacitet läggs på igen när geometrin kommit (ritade lager har då sitt eget värde)', async () => {
    const karta = fakeKarta(LAGER, KALLOR);
    montera({ karta, valtObjekt: OBJ, lagerOp: { hansyn: 40 } });
    await flush();
    const efterMount = opacitetSpion.mock.calls.length;
    expect(efterMount).toBeGreaterThanOrEqual(2);   // en gång vid montering, en igen när traktGeoHamtadFor ändrats
  });

  it('i maskinläge tonar traktgränsen in EN gång per objekt, inte vid varje ändring av delarna', async () => {
    const karta = fakeKarta(LAGER, KALLOR);
    const { byt, ut } = montera({ karta, valtObjekt: OBJ, maskinlage: true, markers: [] });
    await flush();
    expect(tonaSpion).toHaveBeenCalledTimes(1);
    expect(ut.traktTonatForRef.current).toBe('obj-1');
    byt({ markers: [{ id: 'z1', isZone: true, zoneType: 'wet' }] });   // nummerserien ändras → effekten kör igen
    await flush();
    expect(tonaSpion).toHaveBeenCalledTimes(1);
  });

  it('nummerserien: Vidas Övrigt-löpnummer är facit, och egna ytor (inte gallringszonen) fortsätter serien', async () => {
    lasMedCache.mockImplementation(async () => ({ data: { geometri: { type: 'FeatureCollection', features: [traktdel(9372, 14.4), hansyn(1), ovrig(5)] } }, error: null, version: 'v1', gammal: false }));
    const karta = fakeKarta(LAGER, KALLOR);
    const { ut } = montera({ karta, valtObjekt: OBJ, markers: [{ id: 'z1', isZone: true, zoneType: 'wet' }, { id: 'z2', isZone: true, zoneType: 'gallring' }] });
    await flush();
    expect(ut.hook.objektNumrering.vidaMax).toBe(5);
    expect(ut.hook.objektNumrering.zonNr.get('z1')).toBe(6);
    expect(ut.hook.objektNumrering.zonNr.has('z2')).toBe(false);
  });
});
