import { describe, expect, it } from 'vitest';
import { farligtVader, lasPrognos, niva, svenskTimme, VIND_HARD_MS, type Prognos } from './vader';

// 2026-12-21 13:20 svensk tid (vintertid, UTC+1).
const NU = Date.parse('2026-12-21T12:20:00Z');
const timmar = (fran: number, antal: number, dag = '2026-12-21') =>
  Array.from({ length: antal }, (_, k) => `${dag}T${String(fran + k).padStart(2, '0')}:00`);

function prognos(byar: number[], kod: number[] = byar.map(() => 3)): Prognos {
  // Timmarna 10:00 … , så index 3 = 13:00 = nu.
  return { tider: timmar(10, byar.length), byar, kod };
}

describe('svenskTimme', () => {
  it('räknar i svensk tid', () => {
    expect(svenskTimme(NU)).toBe('2026-12-21T13:00');
    expect(svenskTimme(Date.parse('2026-07-01T22:30:00Z'))).toBe('2026-07-02T00:00');
  });
});

describe('farligtVader', () => {
  it('lugnt när byarna aldrig når gränsen', () => {
    expect(farligtVader(prognos([8, 9, 10, 11, 14, 12]), NU)).toEqual({ lage: 'lugnt' });
  });

  it('hård vind när byarna når 15 m/s den här timmen, med fönstret', () => {
    const v = farligtVader(prognos([8, 10, 14, 16, 19, 17, 12]), NU);
    expect(v).toEqual({ lage: 'hard_vind', byarNu: 16, byarMax: 19, fran: '13:00', till: '16:00' });
  });

  it('exakt på gränsen räknas', () => {
    expect(farligtVader(prognos([0, 0, 0, VIND_HARD_MS, 0]), NU).lage).toBe('hard_vind');
  });

  it('blåsigt idag när det blåser upp senare men inte nu', () => {
    expect(farligtVader(prognos([5, 6, 7, 9, 12, 16, 18, 15, 10]), NU))
      .toEqual({ lage: 'blasigt', byarMax: 18, fran: '15:00', till: '18:00' });
  });

  it('byar som redan passerat i förmiddags räknas inte', () => {
    expect(farligtVader(prognos([20, 18, 12, 9, 8]), NU).lage).toBe('lugnt');
  });

  it('morgondagen räknas inte till idag', () => {
    const p: Prognos = { tider: [...timmar(13, 11), '2026-12-22T00:00'], byar: [...Array(11).fill(5), 25], kod: Array(12).fill(1) };
    expect(farligtVader(p, NU).lage).toBe('lugnt');
  });

  it('åska nu eller nästa timme går före vinden', () => {
    expect(farligtVader(prognos([9, 9, 9, 18, 9], [1, 1, 1, 95, 1]), NU)).toEqual({ lage: 'aska', fran: '13:00' });
    expect(farligtVader(prognos([9, 9, 9, 9, 9], [1, 1, 1, 3, 99]), NU)).toEqual({ lage: 'aska', fran: '14:00' });
    expect(farligtVader(prognos([9, 9, 9, 9, 9, 9], [1, 1, 1, 3, 3, 95]), NU).lage).toBe('lugnt');
  });

  it('timmen saknas i prognosen: lugnt (aldrig en gissning)', () => {
    expect(farligtVader({ tider: timmar(0, 5), byar: [30, 30, 30, 30, 30], kod: [95, 95, 95, 95, 95] }, NU)).toEqual({ lage: 'lugnt' });
  });

  it('nivån stiger med faran', () => {
    expect([{ lage: 'lugnt' } as const, farligtVader(prognos([0, 0, 0, 9, 16]), NU), farligtVader(prognos([0, 0, 0, 16]), NU),
      farligtVader(prognos([0, 0, 0, 0], [0, 0, 0, 95]), NU)].map(niva)).toEqual([0, 1, 2, 3]);
  });
});

describe('lasPrognos', () => {
  it('läser Open-Meteos hourly och tål null', () => {
    expect(lasPrognos({ hourly: { time: ['a', 'b'], wind_gusts_10m: [12.3, null], weather_code: [3, 95] } }))
      .toEqual({ tider: ['a', 'b'], byar: [12.3, null], kod: [3, 95] });
  });
  it('trasigt svar är null', () => {
    expect(lasPrognos({ error: true, reason: 'limit' })).toBeNull();
    expect(lasPrognos({ hourly: { time: ['a'], wind_gusts_10m: [], weather_code: [1] } })).toBeNull();
    expect(lasPrognos(null)).toBeNull();
  });
});
