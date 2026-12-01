import { describe, expect, it } from 'vitest';
import { lasTraktRader, lasTrakter } from './larmVisadeLas';

/** Låtsasdatabas som minns tabellerna och sidindelar som PostgREST (range). */
function db(tabeller: Record<string, any[]>, fel: Record<string, any> = {}) {
  return {
    from: (t: string) => {
      let rader = [...(tabeller[t] ?? [])]; let a = 0; let b = Infinity;
      const q: any = {
        select: () => q, order: () => q, limit: () => q,
        eq: (k: string, v: any) => { rader = rader.filter((r) => r[k] === v); return q; },
        in: (k: string, v: any[]) => { rader = rader.filter((r) => v.includes(r[k])); return q; },
        range: (x: number, y: number) => { a = x; b = y; return q; },
        then: (res: any, rej: any) => Promise.resolve(fel[t] ? { data: null, error: fel[t] } : { data: rader.slice(a, b === Infinity ? undefined : b + 1), error: null }).then(res, rej),
      };
      return q;
    },
    rpc: async () => ({ data: [{ id: 'm', namn: 'Martin' }], error: null }),
  };
}
const rad = (i: number, o = 'o1') => ({ id: `id${i}`, objekt_id: o, visad_at: `2026-12-01T08:${String(i % 60).padStart(2, '0')}:00Z`, sett_at: null, forare_id: 'k', forare_namn: 'H8E -26', utford_av: 'm', maskin_id: 'R64428', marker_type: 'steep', marker_name: 'Brant', grupp: 'fara', avstand_m: null });

describe('Admin larm visade: läsning', () => {
  it('trakter: läser alla sidor (över 1 000 rader) och sätter namnen', async () => {
    const d = db({ larm_visat: Array.from({ length: 2300 }, (_, i) => rad(i)), objekt: [{ id: 'o1', namn: 'Brokamåla' }] });
    const { trakter, fel } = await lasTrakter(d);
    expect(fel).toBeNull(); expect(trakter).toHaveLength(1); expect(trakter[0]).toMatchObject({ namn: 'Brokamåla', visade: 2300 });
  });
  it('ett läsfel är ett fel, aldrig "inga larm"', async () => {
    const r = await lasTrakter(db({}, { larm_visat: { code: '42501' } }));
    expect(r.fel).toBe('Kunde inte läsa larmen'); expect(r.trakter).toEqual([]);
    const t = await lasTraktRader(db({}, { larm_visat: { code: '42501' } }), 'o1');
    expect(t.fel).toBe('Kunde inte läsa larmen');
  });
  it('en trakts rader: bara den traktens, med förarnamn och maskinnamn', async () => {
    const d = db({ larm_visat: [rad(1), rad(2, 'o2')], objekt: [{ id: 'o1', namn: 'Brokamåla' }], dim_maskin: [{ maskin_id: 'R64428', visningsnamn: 'H8E -26', modell: 'H8E', tillverkare: 'Rottne', maskin_typ: 'Harvester' }] });
    const t = await lasTraktRader(d, 'o1');
    expect(t.rader).toHaveLength(1); expect(t.objektNamn).toBe('Brokamåla'); expect(t.namn.get('m')).toBe('Martin'); expect(t.maskiner.R64428).toBeTruthy();
  });
});
