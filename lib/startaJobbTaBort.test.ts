import { describe, it, expect } from 'vitest';
import { kanTaBort, taBortJobb } from './startaJobbTaBort';

/** Fejk: select(head) → { count }, delete().eq().select() → { data }. */
function fejk(antal: Record<string, number>, borttagen: any[] | null = [{ id: 'o' }], fel?: { message: string; code?: string }) {
  const anrop: string[] = [];
  const klient: any = {
    from: (t: string) => {
      let tar = false;
      const b: any = {
        delete: () => { tar = true; anrop.push(`delete:${t}`); return b; },
        eq: () => b,
        select: (_k: string, o?: { head?: boolean }) => {
          if (o?.head) { const p = Promise.resolve({ count: antal[t] ?? 0, error: null }); return Object.assign(b, { then: p.then.bind(p) }); }
          return Promise.resolve(tar ? { data: fel ? null : borttagen, error: fel ?? null } : { data: [], error: null });
        },
      };
      return b;
    },
  };
  return { klient, anrop };
}

describe('kanTaBort', () => {
  it('bara admin, bara en planeringsrad, bara utan maskindata', () => {
    const tom = { jobbId: 'o', dimIds: [], maskiner: [] };
    expect(kanTaBort(tom, true)).toBe(true);
    expect(kanTaBort(tom, false)).toBe(false);
    expect(kanTaBort({ ...tom, jobbId: null }, true)).toBe(false);
    expect(kanTaBort({ ...tom, dimIds: ['A'] }, true)).toBe(false);
    expect(kanTaBort({ ...tom, maskiner: [{}] }, true)).toBe(false);
  });
});

describe('taBortJobb', () => {
  it('inget hänger på jobbet → tas bort', async () => {
    const { klient, anrop } = fejk({});
    expect(await taBortJobb(klient, { jobbId: 'o', dimIds: [] })).toEqual({ ok: true });
    expect(anrop).toEqual(['delete:objekt']);
  });
  it('körspår eller lass på jobbet → säger vad, tar inte bort', async () => {
    const { klient, anrop } = fejk({ hyttspar: 3, skotar_lass: 1 });
    const r = await taBortJobb(klient, { jobbId: 'o', dimIds: [] });
    expect(r).toEqual({ ok: false, fel: expect.stringContaining('körspår från 3 dagar, 1 lass') });
    expect(anrop).toEqual([]);
  });
  it('maskindata → tas aldrig bort', async () => {
    const { klient, anrop } = fejk({});
    expect((await taBortJobb(klient, { jobbId: 'o', dimIds: ['A'] })).ok).toBe(false);
    expect(anrop).toEqual([]);
  });
  it('noll rader borttagna (RLS) är ett fel, aldrig ett tyst "borttaget"', async () => {
    const { klient } = fejk({}, []);
    expect((await taBortJobb(klient, { jobbId: 'o', dimIds: [] })).ok).toBe(false);
  });
  it('främmande nyckel som stoppar → begripligt fel', async () => {
    const { klient } = fejk({}, null, { message: 'fk', code: '23503' });
    expect(await taBortJobb(klient, { jobbId: 'o', dimIds: [] })).toEqual({ ok: false, fel: expect.stringContaining('hänger på jobbet') });
  });
});
