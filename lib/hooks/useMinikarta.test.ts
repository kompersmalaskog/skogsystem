import { describe, it, expect } from 'vitest';
import { avstandTillGeom, avstandTillGrans, varnKallor, viktigtKallor } from './useMinikarta';

const P = { lat: 56.3, lon: 14.47 };
const grader = (m: number) => m / 111_320;   // meter → grader latitud

describe('avstandTillGeom', () => {
  it('punkt, linje och yta (0 = inne)', () => {
    expect(avstandTillGeom(P, { type: 'Point', coordinates: [P.lon, P.lat + grader(30)] })).toBeGreaterThan(28);
    expect(avstandTillGeom(P, { type: 'Point', coordinates: [P.lon, P.lat + grader(30)] })).toBeLessThan(32);
    const ruta = [[[P.lon - 0.001, P.lat - 0.001], [P.lon + 0.001, P.lat - 0.001], [P.lon + 0.001, P.lat + 0.001], [P.lon - 0.001, P.lat + 0.001], [P.lon - 0.001, P.lat - 0.001]]];
    expect(avstandTillGeom(P, { type: 'Polygon', coordinates: ruta })).toBe(0);
    expect(avstandTillGeom(P, { type: 'LineString', coordinates: [[P.lon - 0.01, P.lat + grader(40)], [P.lon + 0.01, P.lat + grader(40)]] })).toBeGreaterThan(38);
  });
  it('okänd eller saknad geometri = oändligt (varnar aldrig)', () => {
    expect(avstandTillGeom(P, null)).toBe(Infinity);
    expect(avstandTillGeom(P, { type: 'Foo', coordinates: [] })).toBe(Infinity);
  });
});

describe('avstandTillGrans', () => {
  it('närmaste kant, både inne och ute; ingen gräns = oändligt', () => {
    const ring = [{ lat: P.lat - 0.001, lon: P.lon - 0.001 }, { lat: P.lat - 0.001, lon: P.lon + 0.001 }, { lat: P.lat + grader(20), lon: P.lon + 0.001 }, { lat: P.lat + grader(20), lon: P.lon - 0.001 }];
    const d = avstandTillGrans(P, [ring]);
    expect(d).toBeGreaterThan(18); expect(d).toBeLessThan(22);
    expect(avstandTillGrans(P, [])).toBe(Infinity);
  });
});

const obj = (o: any) => ({ id: 'x', kalla: 'symbol', grupp: 'fara', namn: 'N', hash: 'h', avstandM: 30, ...o });
const nu = (os: any[], geom: Record<string, any> = {}) => ({ objekt: new Map(os.map((o) => [o.id, o])), geom: new Map(Object.entries(geom)) }) as any;

describe('varnKallor', () => {
  it('fara och kultur med sitt avstånd; undantagna (förarens egna prickar) varnar aldrig', () => {
    const k = varnKallor(P, nu([obj({ id: 'a', grupp: 'fara', avstandM: 30 }), obj({ id: 'b', grupp: 'kultur', avstandM: 45 }), obj({ id: 'c', grupp: 'fara', undantagen: true }), obj({ id: 'd', grupp: 'natur' })]), []);
    expect(k.map((x) => [x.id, x.typ, x.avstandM])).toEqual([['a', 'fara', 30], ['b', 'kultur', 45]]);
  });
  it('hänsynsyta: bara när man är inne; traktgräns som egen källa', () => {
    const ring = [[{ lat: P.lat - 0.001, lon: P.lon - 0.001 }, { lat: P.lat - 0.001, lon: P.lon + 0.001 }, { lat: P.lat + 0.001, lon: P.lon + 0.001 }, { lat: P.lat + 0.001, lon: P.lon - 0.001 }]];
    const k = varnKallor(P, nu([obj({ id: 'h1', kalla: 'yta', grupp: 'natur', forbjuden: true, inne: true, avstandM: null }), obj({ id: 'h2', kalla: 'yta', grupp: 'natur', forbjuden: true, inne: false, avstandM: null })]), ring);
    expect(k.find((x) => x.id === 'h1')).toMatchObject({ typ: 'hansyn', avstandM: 0 });
    expect(k.find((x) => x.id === 'h2')).toMatchObject({ typ: 'hansyn', avstandM: Infinity });
    expect(k.find((x) => x.id === 'grans')?.typ).toBe('grans');
  });
  it('tom larmlista och ingen gräns ger inga källor', () => {
    expect(varnKallor(P, null, [])).toEqual([]);
  });
});

describe('viktigtKallor', () => {
  it('bara markeringar som har en Viktigt-rad, med texten', () => {
    const viktigt = new Map([['marker:77', 'Rotvälta – kör inte här']]);
    const k = viktigtKallor(P, nu([obj({ id: '77', avstandM: 40 }), obj({ id: '78', avstandM: 10 })]), viktigt, undefined);
    expect(k).toHaveLength(1);
    expect(k[0]).toMatchObject({ id: 'viktigt:77', typ: 'viktigt', avstandM: 40, text: 'Rotvälta – kör inte här' });
  });
  it('utan Viktigt eller utan larmlista: inget', () => {
    expect(viktigtKallor(P, null, new Map([['marker:1', 'x']]), undefined)).toEqual([]);
    expect(viktigtKallor(P, nu([obj({ id: '1' })]), new Map(), undefined)).toEqual([]);
  });
});
