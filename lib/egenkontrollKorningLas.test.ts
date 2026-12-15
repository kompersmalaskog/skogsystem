import { describe, expect, it } from 'vitest';
import { lasKorning } from './egenkontrollKorningLas';

type Tabeller = Record<string, Record<string, unknown>[]>;

// Minimal kedjebar fake: eq/in filtrerar, order/range/limit sorterar inte (ordningen spelar ingen roll här).
function fake(t: Tabeller, fel: Record<string, string> = {}) {
  const fragor: { tabell: string; in?: [string, unknown[]] }[] = [];
  const from = (tabell: string) => {
    let rader = [...(t[tabell] ?? [])];
    const f: { tabell: string; in?: [string, unknown[]] } = { tabell };
    fragor.push(f);
    const svar = () => (fel[tabell] ? { data: null, error: { message: fel[tabell] } } : { data: rader, error: null });
    const b: any = {
      select: () => b,
      eq: (k: string, v: unknown) => { rader = rader.filter((r) => r[k] === v); return b; },
      in: (k: string, v: unknown[]) => { f.in = [k, v]; rader = rader.filter((r) => v.includes(r[k])); return b; },
      order: () => b,
      range: async (a: number, z: number) => { const s = svar(); return s.data ? { data: s.data.slice(a, z + 1), error: null } : s; },
      maybeSingle: async () => { const s = svar(); return s.data ? { data: s.data[0] ?? null, error: null } : s; },
      then: (res: (v: unknown) => unknown) => Promise.resolve(svar()).then(res),
    };
    return b;
  };
  return { klient: { from } as never, fragor };
}

const bas: Tabeller = {
  objekt: [{ id: 'o1', vo_nummer: '111', dim_objekt_id: null }],
  objekt_alt_nummer: [{ objekt_id: 'o1', nummer: '222', maskin_id: null }],
  dim_objekt: [{ objekt_id: '111', vo_nummer: '111' }, { objekt_id: 'A030353_9', vo_nummer: '111' }, { objekt_id: 'annan', vo_nummer: '999' }],
  fakt_produktion: [
    { id: 1, datum: '2026-12-01', maskin_id: 'G', volym_m3sub: 10, objekt_id: '111' },
    { id: 2, datum: '2026-12-01', maskin_id: 'G', volym_m3sub: 5, objekt_id: '222' },
    { id: 3, datum: '2026-12-01', maskin_id: 'G', volym_m3sub: 99, objekt_id: 'annan' },
  ],
  helikopter_lass: [{ datum: '2026-12-02', maskin_id: 'E', volym_m3sub: 20, objekt_id: 'A030353_9', skapad_tid: 'x' }],
  dim_maskin: [{ maskin_id: 'G', visningsnamn: 'Giant' }, { maskin_id: 'E', visningsnamn: 'Elefant 26' }],
};

describe('lasKorning', () => {
  it('läser under alla objektets nummer: VO, extra nummer och maskinobjekt med samma VO — aldrig andras', async () => {
    const { klient } = fake(bas);
    const u = await lasKorning(klient, 'o1');
    expect(u.skordat.map((r) => r.volym).sort()).toEqual([10, 5].sort());
    expect(u.skotat).toEqual([{ datum: '2026-12-02', maskin_id: 'E', volym: 20 }]);
    expect(u.namn.get('G')).toBe('Giant');
  });

  it('ett läsfel kastar — aldrig en halv lista', async () => {
    await expect(lasKorning(fake(bas, { helikopter_lass: 'nej' }).klient, 'o1')).rejects.toThrow(/skotarens lass/);
    await expect(lasKorning(fake(bas, { fakt_produktion: 'nej' }).klient, 'o1')).rejects.toThrow(/skördarens produktion/);
    await expect(lasKorning(fake(bas, { objekt: 'nej' }).klient, 'o1')).rejects.toThrow(/objektet/);
  });
});
