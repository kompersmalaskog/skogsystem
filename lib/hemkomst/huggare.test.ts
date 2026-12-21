import { describe, expect, it } from 'vitest';
import { HUGGARE_NARA_M, huggareForMaskin, huggareNara, huggareTyst, huggareText, maskinerForHuggare, type HuggareRad } from './huggare';

const NU = Date.parse('2026-12-21T09:00:00Z');
const maskin = { lat: 56.7, lng: 15.5 };
/** Punkt `m` meter norr om maskinen. */
const norr = (m: number) => ({ lat: 56.7 + m / 111_195, lng: 15.5 });
const rad = (m: number, sekSedan = 10, orsak: string | null = 'motorsag'): HuggareRad => ({
  ...norr(m), senaste_pos_tid: new Date(NU - sekSedan * 1000).toISOString(), kontroll_orsak: orsak,
});

describe('huggareForMaskin', () => {
  it('visar en huggare med motorsåg 45 m bort', () => {
    const l = huggareForMaskin(maskin, [rad(45)], NU);
    expect(l).toHaveLength(1);
    expect(l[0].avstand_m).toBe(45);
    expect(l[0].hors).toBe(true);
  });
  it('bara Farligt jobb och Motorsåg — inte den som bara gått från maskinen', () => {
    expect(huggareForMaskin(maskin, [rad(45, 10, 'borta'), rad(45, 10, null)], NU)).toHaveLength(0);
    expect(huggareForMaskin(maskin, [rad(45, 10, 'riskjobb')], NU)).toHaveLength(1);
  });
  it('alla maskiner i trakten: syns inom 1 km, inte längre bort', () => {
    expect(huggareForMaskin(maskin, [rad(990)], NU)).toHaveLength(1);
    expect(huggareForMaskin(maskin, [rad(1010)], NU)).toHaveLength(0);
  });
  it('tyst i mer än 2 min = hörs inte; mer än 30 min = visas inte', () => {
    expect(huggareForMaskin(maskin, [rad(45, 119)], NU)[0].hors).toBe(true);
    expect(huggareForMaskin(maskin, [rad(45, 121)], NU)[0].hors).toBe(false);
    expect(huggareForMaskin(maskin, [rad(45, 31 * 60)], NU)).toHaveLength(0);
  });
  it('utan position eller med trasig tid visas ingen', () => {
    expect(huggareForMaskin(maskin, [{ lat: null, lng: null, senaste_pos_tid: null, kontroll_orsak: 'motorsag' }], NU)).toHaveLength(0);
    expect(huggareForMaskin(maskin, [{ ...norr(10), senaste_pos_tid: 'nej', kontroll_orsak: 'motorsag' }], NU)).toHaveLength(0);
  });
  it('närmast först', () => {
    expect(huggareForMaskin(maskin, [rad(300), rad(40), rad(120)], NU).map((h) => h.avstand_m)).toEqual([40, 120, 300]);
  });
});

describe('huggareNara', () => {
  it('varnar inom 70 m, inte utanför', () => {
    expect(huggareNara(huggareForMaskin(maskin, [rad(HUGGARE_NARA_M)], NU))).not.toBeNull();
    expect(huggareNara(huggareForMaskin(maskin, [rad(HUGGARE_NARA_M + 2)], NU))).toBeNull();
  });
  it('en huggare som inte hörs varnar aldrig, men nästa som hörs gör det', () => {
    const l = huggareForMaskin(maskin, [rad(20, 600), rad(60, 5)], NU);
    expect(huggareNara(l)?.avstand_m).toBe(60);
    expect(huggareNara(huggareForMaskin(maskin, [rad(20, 600)], NU))).toBeNull();
  });
});

describe('maskinerForHuggare', () => {
  const sig = (id: string, m: number, sekSedan: number) => ({ maskin_id: id, namn: id, ...norr(m), tid: new Date(NU - sekSedan * 1000).toISOString() });
  it('färska maskiner inom 1 km, närmast först', () => {
    const l = maskinerForHuggare(maskin, [sig('A', 300, 10), sig('B', 45, 30), sig('C', 1200, 5), sig('D', 20, 300)], NU);
    expect(l.map((m) => [m.maskin_id, m.avstand_m])).toEqual([['B', 45], ['A', 300]]);
  });
});

describe('huggareText', () => {
  it('avrundar till 5 m och säger aldrig 0', () => {
    expect(huggareText(43)).toBe('Huggare 45 m');
    expect(huggareText(1)).toBe('Huggare 5 m');
  });
});

describe('huggareTyst', () => {
  it('hörs inte på 3 min och senast 120 m bort → grå rad', () => {
    expect(huggareTyst(huggareForMaskin(maskin, [rad(120, 180)], NU))?.avstand_m).toBe(120);
  });
  it('ingen grå rad längre bort än 200 m, och aldrig när någon som hörs är nära', () => {
    expect(huggareTyst(huggareForMaskin(maskin, [rad(250, 180)], NU))).toBeNull();
    expect(huggareTyst(huggareForMaskin(maskin, [rad(120, 180), rad(50, 5)], NU))).toBeNull();
  });
});
