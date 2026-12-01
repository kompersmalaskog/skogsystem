import { describe, expect, it } from 'vitest';
import { linjerNaraNyckel, haversineM, NARA_LINJE_M } from './linjerNara';

const O = { lat: 56.5, lon: 14.7 };
const M_LAT = 1 / 111320, M_LON = 1 / (111320 * Math.cos(56.5 * Math.PI / 180));
const pt = (ost: number, nord: number): [number, number] => [O.lat + nord * M_LAT, O.lon + ost * M_LON];

describe('linjerNaraNyckel', () => {
  const linjer = [
    { id: 'a', pt: [pt(100, 0), pt(300, 0)] },        // 100 m bort
    { id: 'b', pt: [pt(500, 0), pt(900, 0)] },        // 500 m
    { id: 'c', pt: [pt(-150, 100), pt(-400, 100)] },  // ~180 m
    { id: 'd', pt: [pt(0, 199), pt(0, 900)] },        // 199 m
    { id: 'e', pt: [pt(0, 201), pt(0, 900)] },        // 201 m
  ];
  it('id:n på linjerna där någon punkt ligger inom 200 m, i ordning', () => {
    expect(linjerNaraNyckel(linjer, O)).toBe('a|c|d');
  });
  it('gränsen går vid exakt 200 m (199 är nära, 201 är det inte)', () => {
    expect(NARA_LINJE_M).toBe(200);
    expect(linjerNaraNyckel([linjer[3]], O)).toBe('d');
    expect(linjerNaraNyckel([linjer[4]], O)).toBe('');
  });
  it('utan position (eller utan lat/lon) är svaret tomt — aldrig "alla nära"', () => {
    expect(linjerNaraNyckel(linjer, null)).toBe('');
    expect(linjerNaraNyckel(linjer, { lat: null, lon: 14 })).toBe('');
  });
  it('linjer som redigeras räknas inte (samma urval som källan)', () => {
    expect(linjerNaraNyckel(linjer, O, ['a'])).toBe('c|d');
  });
  it('samma svar för en liten flytt = samma nyckel: kartan skrivs inte om', () => {
    const p1 = linjerNaraNyckel(linjer, O);
    const p2 = linjerNaraNyckel(linjer, { lat: O.lat + 0.3 * M_LAT, lon: O.lon + 0.3 * M_LON });
    expect(p2).toBe(p1);
  });
  it('haversine: 1 m nord är ~1 m', () => { expect(haversineM(56, 14, 56 + M_LAT, 14)).toBeCloseTo(1, 1); });
});
