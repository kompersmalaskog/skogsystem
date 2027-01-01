// @vitest-environment jsdom
// useKartBas (steg 4N-1 del 1, flyttat ordagrant ur components/planering/PlannerKarna.tsx): returnerar det sidan förut deklarerade själv, anropar sina
// hooks i samma ordning, läser SMHI-brandrisken bara när lagret är på, och kopplar kartinstansen till useKartBasSynk.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';

const ordning: string[] = [];
let overlaysVarde: Record<string, any> = {};
const setOverlays = vi.fn();
const setMapType = vi.fn();
vi.mock('./useKartlager', () => ({ useKartlager: () => { ordning.push('useKartlager'); return ['satellite', setMapType]; } }));
vi.mock('./useKartReglage', () => ({ useKartReglage: () => { ordning.push('useKartReglage'); return { styrkor: {}, lagerOp: {} }; } }));
vi.mock('./useMapLayers', () => ({ useMapLayers: () => { ordning.push('useMapLayers'); return [overlaysVarde, setOverlays]; } }));
const synkAnrop: any[] = [];
const ragangAnrop: any[] = []; const etikettAnrop: any[] = [];
vi.mock('../fastighetsgrans', () => ({ byggRagang: (g: any) => { const r = { g, rad: ragangAnrop.length }; ragangAnrop.push(r); return r; } }));
vi.mock('../ytaEtikett', () => ({ vidaEtikettPunkter: (g: any) => { const r = { g, rad: etikettAnrop.length }; etikettAnrop.push(r); return r; } }));
vi.mock('./useKartBasSynk', () => ({ useKartBasSynk: (p: any) => { ordning.push('useKartBasSynk'); synkAnrop.push(p); return { kartMoveRenderRef: { current: true } }; } }));

import { useKartBas } from './useKartBas';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let rot: Root; let el: HTMLElement; let ut: ReturnType<typeof useKartBas>;
function Prov({ valt }: { valt: any }) { ut = useKartBas({ valtObjekt: valt }); return null; }

const fetchMock = vi.fn();
beforeEach(() => {
  ordning.length = 0; synkAnrop.length = 0; ragangAnrop.length = 0; etikettAnrop.length = 0; fetchMock.mockReset(); overlaysVarde = {};
  fetchMock.mockResolvedValue({ json: async () => ({ timeSeries: [{ validTime: '2026-12-28T12:00:00Z', parameters: [{ name: 'fwiindex', values: [3] }, { name: 'grassfire', values: [2] }, { name: 'fwi', values: [11] }] }] }) });
  vi.stubGlobal('fetch', fetchMock);
  el = document.createElement('div'); document.body.appendChild(el); rot = createRoot(el);
});
afterEach(() => { act(() => rot.unmount()); el.remove(); vi.unstubAllGlobals(); });

describe('useKartBas', () => {
  it('returnerar allt sidan tar emot, med kartans startvärden som förut', async () => {
    await act(async () => { rot.render(<Prov valt={null} />); });
    expect(Object.keys(ut).sort()).toEqual([
      'brandriskData', 'geoKategorier', 'geoTyper', 'kartMoveRenderRef', 'kartReglage', 'lagerTick', 'mapCenter', 'mapInstanceRef', 'mapLibreReady', 'mapStyleConfig',
      'mapType', 'mapZoom', 'overlays', 'ragang', 'ragangRef', 'setGeoKategorier', 'setGeoTyper', 'setLagerTick', 'setMapCenter', 'setMapLibreReady', 'setMapType', 'setMapZoom',
      'setOverlays', 'setShowMap', 'setTraktGeo', 'showMap', 'traktGeo', 'vidaEtiketter',
    ]);
    expect(ut.mapCenter).toEqual({ lat: 57.1052, lng: 14.8261 });
    expect(ut.mapZoom).toBe(16); expect(ut.showMap).toBe(true); expect(ut.lagerTick).toBe(0); expect(ut.mapLibreReady).toBe(false);
    expect(ut.mapType).toBe('satellite'); expect(ut.setMapType).toBe(setMapType); expect(ut.overlays).toBe(overlaysVarde); expect(ut.setOverlays).toBe(setOverlays);
    expect(ut.mapInstanceRef.current).toBeNull(); expect(ut.traktGeo).toBeNull(); expect((ut.ragang as any).g).toBeNull();
    expect(ut.geoTyper.size).toBe(0); expect(ut.geoKategorier.size).toBe(0); expect(ut.brandriskData).toBeNull();
    expect(ut.ragangRef.current).toBe(ut.ragang);
  });

  it('anropar hooks i samma ordning som sidan gjorde: kartlager → reglage → överlägg → bassynk', async () => {
    await act(async () => { rot.render(<Prov valt={null} />); });
    expect(ordning.slice(0, 4)).toEqual(['useKartlager', 'useKartReglage', 'useMapLayers', 'useKartBasSynk']);
  });

  it('skickar sin kartinstans, mapLibreReady, mapType, objektet och överläggen till useKartBasSynk', async () => {
    const valt = { id: 'o1' };
    await act(async () => { rot.render(<Prov valt={valt} />); });
    const p = synkAnrop[synkAnrop.length - 1];
    expect(p.mapInstanceRef).toBe(ut.mapInstanceRef); expect(p.valtObjekt).toBe(valt); expect(p.overlays).toBe(overlaysVarde);
    expect(p.mapType).toBe('satellite'); expect(p.mapLibreReady).toBe(false);
    expect(ut.kartMoveRenderRef.current).toBe(true);
    await act(async () => { ut.setMapLibreReady(true); });
    expect(synkAnrop[synkAnrop.length - 1].mapLibreReady).toBe(true);
  });

  it('SMHI-brandrisken läses bara när lagret är på, på kartans mittpunkt avrundad till en decimal, och töms när lagret släcks', async () => {
    await act(async () => { rot.render(<Prov valt={null} />); });
    expect(fetchMock).not.toHaveBeenCalled();
    overlaysVarde = { brandrisk: true };
    await act(async () => { rot.render(<Prov valt={null} />); });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain('/lon/14.8/lat/57.1/data.json');
    expect(ut.brandriskData).toEqual({ fwiindex: 3, grassfire: 2, fwi: 11, date: '2026-12-28T12:00:00Z' });
    overlaysVarde = { brandrisk: false };
    await act(async () => { rot.render(<Prov valt={null} />); });
    expect(ut.brandriskData).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('ett fel i SMHI-anropet ger null, aldrig ett påhittat värde', async () => {
    fetchMock.mockRejectedValue(new Error('nät'));
    overlaysVarde = { brandrisk: true };
    await act(async () => { rot.render(<Prov valt={null} />); });
    expect(ut.brandriskData).toBeNull();
  });

  it('ändrad mittpunkt (till ny decimal) läser om, och setMapCenter/setMapZoom/setShowMap/setLagerTick verkar', async () => {
    overlaysVarde = { brandrisk: true };
    await act(async () => { rot.render(<Prov valt={null} />); });
    await act(async () => { ut.setMapCenter({ lat: 58.3, lng: 15.2 }); ut.setMapZoom(12); ut.setShowMap(false); ut.setLagerTick((t: number) => t + 1); });
    expect(ut.mapCenter).toEqual({ lat: 58.3, lng: 15.2 }); expect(ut.mapZoom).toBe(12); expect(ut.showMap).toBe(false); expect(ut.lagerTick).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[1][0])).toContain('/lon/15.2/lat/58.3/');
  });

  it('ragang och vidaEtiketter räknas om bara när traktGeo ändras, och ragangRef följer ragang vid varje rendering', async () => {
    await act(async () => { rot.render(<Prov valt={null} />); });
    const r1 = ut.ragang; const e1 = ut.vidaEtiketter;
    expect(ragangAnrop.length).toBe(1); expect(etikettAnrop.length).toBe(1);
    await act(async () => { rot.render(<Prov valt={null} />); });
    expect(ut.ragang).toBe(r1); expect(ut.vidaEtiketter).toBe(e1);
    expect(ragangAnrop.length).toBe(1); expect(etikettAnrop.length).toBe(1);
    const geo = { type: 'FeatureCollection', features: [] };
    await act(async () => { ut.setTraktGeo(geo); });
    expect(ragangAnrop.length).toBe(2); expect(etikettAnrop.length).toBe(2);
    expect((ut.ragang as any).g).toBe(geo); expect((ut.vidaEtiketter as any).g).toBe(geo);
    expect(ut.ragang).not.toBe(r1); expect(ut.vidaEtiketter).not.toBe(e1);
    expect(ut.ragangRef.current).toBe(ut.ragang);
  });

  it('brandriskens saknade värden blir −1 (index, gräsbrand) respektive 0 (fwi) — inget påhittat tal', async () => {
    fetchMock.mockResolvedValue({ json: async () => ({ timeSeries: [{ validTime: 'd', parameters: [] }] }) });
    overlaysVarde = { brandrisk: true };
    await act(async () => { rot.render(<Prov valt={null} />); });
    expect(ut.brandriskData).toEqual({ fwiindex: -1, grassfire: -1, fwi: 0, date: 'd' });
  });
});
