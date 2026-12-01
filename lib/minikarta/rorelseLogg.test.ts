import { describe, expect, it } from 'vitest';
import { nyRorelse, RORELSE, stegaRorelse, type RorelseState } from './rorelse';
import { Logg, LOGG_NYCKEL, LOGG_MAX } from './logg';

// Rörelse- och loggreglerna används av minikartan i drift (pipKarta.ts, useMinikarta.ts).
// De låg förut i minikarta.test.ts tillsammans med steg 1-motorns tester (borttagna 2026-12-01).

describe('rörelse (kör / står still med fördröjning)', () => {
  const kor = (s: RorelseState, fart: number, fran: number, till: number) => { let x = s; for (let t = fran; t <= till; t += 1000) x = stegaRorelse(x, fart, t); return x; };
  it('står still först efter 20 s — ett kort stopp krymper inte', () => {
    let s = nyRorelse('kor', 0);
    s = kor(s, 0, 0, 19_000); expect(s.lage).toBe('kor');
    s = kor(s, 0, 20_000, 20_000); expect(s.lage).toBe('still');
  });
  it('ett stopp på 10 s avbryts när maskinen rör sig igen', () => {
    let s = nyRorelse('kor', 0);
    s = kor(s, 0, 0, 10_000); s = kor(s, 3, 11_000, 14_000);
    expect(s.lage).toBe('kor'); expect(s.kandidat).toBeNull();
    s = kor(s, 0, 15_000, 30_000); expect(s.lage).toBe('kor');   // klockan startar om från 15 s
    s = kor(s, 0, 31_000, 36_000); expect(s.lage).toBe('still');
  });
  it('kör först efter 5 s över 1 km/h', () => {
    let s = nyRorelse('still', 0);
    s = kor(s, 3, 0, 4_000); expect(s.lage).toBe('still');
    s = kor(s, 3, 5_000, 5_000); expect(s.lage).toBe('kor');
  });
  it('GPS-brus under 1 km/h räknas som stilla och en fart över räknas som kör', () => {
    expect(RORELSE.korFartKmh).toBe(1);
    const a = kor(nyRorelse('kor', 0), 0.8, 0, 21_000); expect(a.lage).toBe('still');
    const b = kor(nyRorelse('still', 0), 1.2, 0, 6_000); expect(b.lage).toBe('kor');
  });
  it('okänd fart ändrar ingenting', () => {
    const s = nyRorelse('kor', 0);
    expect(stegaRorelse(s, null, 99_999)).toBe(s);
    expect(stegaRorelse(s, NaN, 99_999)).toBe(s);
  });
});

describe('logg', () => {
  const minne = () => { const d: Record<string, string> = {}; return { getItem: (k: string) => d[k] ?? null, setItem: (k: string, v: string) => { d[k] = v; }, removeItem: (k: string) => { delete d[k]; }, d }; };
  it('sparas i minnet och läses tillbaka av nästa körning', () => {
    const mn = minne();
    const a = new Logg(mn); a.start([]); a.add('hej', 1000); a.add('då', 2000);
    const b = new Logg(mn); const fore = b.laddaFran();
    expect(fore.map((r) => r.text)).toEqual(['hej', 'då']);
  });
  it('håller högst LOGG_MAX rader och tål trasig lagring', () => {
    const mn = minne(); const l = new Logg(mn); l.start([]);
    for (let i = 0; i < LOGG_MAX + 25; i++) l.add(`r${i}`, i);
    expect(l.rader().length).toBe(LOGG_MAX); expect(l.rader()[0].text).toBe('r25');
    mn.d[LOGG_NYCKEL] = '{trasig'; expect(new Logg(mn).laddaFran()).toEqual([]);
    expect(() => new Logg({ getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); }, removeItem() { throw new Error('x'); } }).add('ok')).not.toThrow();
  });
});
