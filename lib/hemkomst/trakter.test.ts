import { describe, expect, it } from 'vitest';
import { avstandKm, egnaMarkeringar, tunna, vidasGeometri, type Ll } from './trakter';
import { svgToLatLon } from '@/lib/kartkoordinater';

const origo = { lat: 56.7, lng: 15.5, zoom: 16 };

describe('tunna', () => {
  it('tar bort upprepade punkter', () => expect(tunna([[1, 1], [1, 1], [2, 2]])).toEqual([[1, 1], [2, 2]]));
  it('tunnar ut men behåller första och sista', () => {
    const p: Ll[] = Array.from({ length: 1000 }, (_, i) => [i, i]);
    const t = tunna(p, 10);
    expect(t).toHaveLength(10);
    expect(t[0]).toEqual([0, 0]);
    expect(t[9]).toEqual([999, 999]);
  });
});

describe('egnaMarkeringar', () => {
  const linje = (lineType: string, extra = {}) => ({ typ: 'linje', data: { lineType, path: [{ x: 0, y: 0 }, { x: 100, y: -50 }], ...extra } });
  it('räknar om x/y med samma origo som planeringen', () => {
    const e = egnaMarkeringar([linje('boundary')], origo);
    const q = svgToLatLon(100, -50, origo);
    expect(e.linjer[0].slag).toBe('grans');
    expect(e.linjer[0].punkter[1][0]).toBeCloseTo(q.lat, 6);
    expect(e.linjer[0].punkter[1][1]).toBeCloseTo(q.lng, 6);
  });
  it('stickvägar och basväg får sin snitselfärg', () => {
    const e = egnaMarkeringar([linje('sideRoadYellow'), linje('mainRoad', { farg: 'red' })], origo);
    expect(e.linjer.map((l) => l.slag)).toEqual(['stickvag', 'basvag']);
    expect(e.linjer[0].farg).not.toBe(e.linjer[1].farg);
  });
  it('hänsynsyta i appens gröna färg', () => {
    const e = egnaMarkeringar([{ typ: 'zon', data: { zoneType: 'protected', path: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }] } }], origo);
    expect(e.ytor[0]).toMatchObject({ namn: 'Hänsyn', farg: '#30D158' });
  });
  it('högstubbar och info tas inte med, fara gör det', () => {
    const sym = (type: string) => ({ typ: 'symbol', data: { type, x: 5, y: 5 } });
    const e = egnaMarkeringar([sym('highstump'), sym('note'), sym('warning')], origo);
    expect(e.punkter).toHaveLength(1);
    expect(e.punkter[0].farg).toBe('#FF453A');
  });
  it('linje utan punkter hoppas över', () => expect(egnaMarkeringar([{ typ: 'linje', data: { lineType: 'boundary', path: [] } }], origo).linjer).toEqual([]));
});

describe('vidasGeometri', () => {
  it('traktgränsen som linje i lat/lng-ordning', () => {
    const v = vidasGeometri({ typ: 'ok', gran: [[56, 15], [57, 16]], ringar: [[[15.1, 56.1], [15.2, 56.2]]] });
    expect(v.linjer[0]).toMatchObject({ slag: 'grans', punkter: [[56.1, 15.1], [56.2, 15.2]] });
  });
  it('ingen geometri = inget', () => expect(vidasGeometri({ typ: 'saknas' })).toEqual({ linjer: [], ytor: [], punkter: [] }));
  it('fornlämning som är en punkt (RAÄ) blir en punkt, inte en yta', () => {
    const v = vidasGeometri({ typ: 'ok', gran: [[56, 15], [57, 16]], ytor: [{ properties: { _lager: 'L_RAA_POINT_101', _typ: 'fornlämning' }, geometry: { type: 'Point', coordinates: [14.9, 56.5] } }] });
    expect(v.ytor).toEqual([]);
    expect(v.punkter[0]).toMatchObject({ namn: 'Fornlämning (RAÄ)', lat: 56.5, lng: 14.9 });
  });
  it('hänsynsyta ur Vidas tilläggsytor', () => {
    const v = vidasGeometri({ typ: 'ok', gran: [[56, 15], [57, 16]], ytor: [{ properties: { _lager: 'L_TILLAGGSYTOR' }, geometry: { type: 'Polygon', coordinates: [[[15, 56], [15.1, 56], [15.1, 56.1]]] } }] });
    expect(v.ytor[0].namn).toBe('Hänsyn');
  });
});

it('avstandKm', () => expect(avstandKm({ lat: 56, lng: 15 }, { lat: 57, lng: 15 })).toBeCloseTo(111.2, 0));
