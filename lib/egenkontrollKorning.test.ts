import { describe, expect, it } from 'vitest';
import { byggKorning, dagEtikett, tempText, vaderText, MAX_KALENDERDAGAR, type KorningDygn } from './egenkontrollKorning';
import type { VaderSnapshot } from './egenkontrollvader';

// Brokamåla 1:5 V-H -26, prod 2026-12-08 (fakt_produktion och helikopter_lass, summa per dag).
const GIANT = 'PONS20SDJAA270231';
const ELEFANT = 'A130743';
const skordat: KorningDygn[] = [
  ['2026-11-23', 2.4], ['2026-11-24', 176.9], ['2026-11-25', 63.0], ['2026-11-26', 104.4], ['2026-11-27', 101.3],
  ['2026-11-30', 134.3], ['2026-12-01', 277.5], ['2026-12-02', 262.4], ['2026-12-03', 269.2], ['2026-12-04', 262.8],
  ['2026-12-07', 261.0], ['2026-12-08', 183.0],
].map(([datum, volym]) => ({ datum: datum as string, maskin_id: GIANT, volym: volym as number }));
const skotat: KorningDygn[] = [
  ['2026-12-04', 54], ['2026-12-07', 74], ['2026-12-08', 73],
].map(([datum, volym]) => ({ datum: datum as string, maskin_id: ELEFANT, volym: volym as number }));
const namn = new Map([[GIANT, 'Giant'], [ELEFANT, 'Elefant 26']]);

function vader(dygn: VaderSnapshot['dygn']): VaderSnapshot {
  return {
    status: 'ok', fel: null, kalla: 'test', hamtad: '2026-12-08',
    skord_start: null, skord_slut: null, skot_start: null, skot_slut: null, skord_kalla: null, skot_kalla: null,
    dygn, mm_fore: null, mm_under: null, min_temp: null, frostnatter: null, tjale: null,
  };
}

describe('byggKorning', () => {
  it('Brokamåla: rutorna summerar de avrundade dagarna och räknar körda dagar', () => {
    const k = byggKorning(skordat, skotat, namn, null)!;
    const s = k.roller.find((r) => r.roll === 'skordare')!;
    const t = k.roller.find((r) => r.roll === 'skotare')!;
    // 2+177+63+104+101+134+278+262+269+263+261+183 = 2097
    expect(s).toEqual({ roll: 'skordare', maskiner: ['Giant'], m3: 2097, dagar: 12 });
    expect(t).toEqual({ roll: 'skotare', maskiner: ['Elefant 26'], m3: 201, dagar: 3 });
    expect(k.fran).toBe('2026-11-23');
    expect(k.till).toBe('2026-12-08');
    // Alla kalenderdagar i perioden, också helgerna utan körning.
    expect(k.dagar).toHaveLength(16);
    expect(k.dagar.find((d) => d.datum === '2026-11-28')).toMatchObject({ skord: 0, skot: 0 });
    expect(k.maxDag).toBe(278);
    expect(k.dagar.reduce((a, d) => a + d.skord, 0)).toBe(s.m3);
  });

  it('ingen körning alls = null, aldrig en tom vy med nollor', () => {
    expect(byggKorning([], [], namn, null)).toBeNull();
    expect(byggKorning([{ datum: '2026-12-01', maskin_id: GIANT, volym: 0 }], [], namn, null)).toBeNull();
  });

  it('vädret kommer ur rundans sparade väder; dagar utan väder har harVader false', () => {
    const k = byggKorning(skordat, skotat, namn, vader([
      { datum: '2026-12-04', nederbord_mm: 6.4, min_temp: -2.3 },
      { datum: '2026-12-07', nederbord_mm: 0.2, min_temp: 1.6 },
    ]))!;
    const d4 = k.dagar.find((d) => d.datum === '2026-12-04')!;
    const d7 = k.dagar.find((d) => d.datum === '2026-12-07')!;
    const d8 = k.dagar.find((d) => d.datum === '2026-12-08')!;
    expect(vaderText(d4)).toBe('Regn 6 mm');
    expect(tempText(d4)).toBe('−2°');
    expect(vaderText(d7)).toBe('Uppehåll');
    expect(tempText(d7)).toBe('+2°');
    expect(vaderText(d8)).toBe('–');
    expect(tempText(d8)).toBeNull();
  });

  it('väder som inte är ok används aldrig', () => {
    const v = { ...vader([{ datum: '2026-12-04', nederbord_mm: 6, min_temp: 0 }]), status: 'api_fel' as const };
    const k = byggKorning(skordat, skotat, namn, v)!;
    expect(k.dagar.every((d) => !d.harVader)).toBe(true);
  });

  it(`lång period (> ${MAX_KALENDERDAGAR} dagar) visar bara dagarna med körning`, () => {
    const k = byggKorning(
      [{ datum: '2026-07-18', maskin_id: GIANT, volym: 278 }],
      [{ datum: '2026-12-04', maskin_id: ELEFANT, volym: 54 }],
      namn, null,
    )!;
    expect(k.baraKordaDagar).toBe(true);
    expect(k.dagar.map((d) => d.datum)).toEqual(['2026-07-18', '2026-12-04']);
  });

  it('flera maskiner i samma roll: flest m³ först, okänd maskin heter Okänd maskin', () => {
    const k = byggKorning(
      [{ datum: '2026-12-01', maskin_id: 'X', volym: 10 }, { datum: '2026-12-01', maskin_id: GIANT, volym: 50 }],
      [], namn, null,
    )!;
    expect(k.roller[0].maskiner).toEqual(['Giant', 'Okänd maskin']);
    expect(k.roller).toHaveLength(1);
  });

  it('dagEtikett', () => {
    expect(dagEtikett('2026-11-03')).toBe('tis 3');
    expect(dagEtikett('2026-12-07')).toBe('mån 7');
  });
});
