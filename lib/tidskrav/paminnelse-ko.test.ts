import { describe, it, expect } from 'vitest';
import { koaTidskravPaminnelser } from './paminnelse-ko';

// Fejk-klient: tabellerna i minnet; upsert med ignoreDuplicates på (typ, mottagare_id, dedup_nyckel) som det unika indexet.
function db(start: { krav?: any[]; objekt?: any[]; medarbetare?: any[]; kravFel?: boolean } = {}) {
  const kö: any[] = [];
  const t: Record<string, any[]> = { markagare_tidskrav: start.krav ?? [], objekt: start.objekt ?? [], medarbetare: start.medarbetare ?? [], 'notis_kö': kö };
  const fraga = (tabell: string) => {
    const f: ((r: any) => boolean)[] = []; let upsert: any[] | null = null;
    const q: any = {
      select: () => q, order: () => q, range: () => q,
      eq: (k: string, v: any) => { f.push((r) => r[k] === v); return q; },
      in: (k: string, v: any[]) => { f.push((r) => v.includes(r[k])); return q; },
      upsert: (rader: any[]) => { upsert = rader; return q; },
      then: (ok: any) => {
        if (tabell === 'markagare_tidskrav' && start.kravFel) return ok({ data: null, error: { code: '500', message: 'nät' } });
        if (upsert) {
          const nya = upsert.filter((r) => !kö.some((x) => x.typ === r.typ && x.mottagare_id === r.mottagare_id && x.dedup_nyckel === r.dedup_nyckel));
          kö.push(...nya); return ok({ data: nya, error: null });
        }
        return ok({ data: t[tabell].filter((r) => f.every((g) => g(r))), error: null });
      },
    };
    return q;
  };
  return { sb: { from: fraga }, kö };
}
const KRAV = { id: 'k1', objekt_id: 'b', markagare: 'Anna Berg', plats_text: 'Bondeskog', lat: null, lng: null, vad: 'slutavverkning', nar_typ: 'senast', datum: '2027-01-15', anteckning: null, skapad_av: null, skapad_at: '2026-12-01T00:00:00Z', klar_at: null };
const OBJ = { id: 'b', namn: 'Bondeskog', status: 'planerad', typ: 'slutavverkning' };
const ADMIN = [{ id: 'm1', namn: 'Martin', roll: 'admin', aktiv: true }, { id: 'm2', namn: 'Joacim', roll: 'admin', aktiv: true }, { id: 'm3', namn: 'Gammal', roll: 'admin', aktiv: false }];

describe('kön för påminnelserna', () => {
  it('en rad per aktiv admin; samma steg köas aldrig två gånger', async () => {
    const { sb, kö } = db({ krav: [KRAV], objekt: [OBJ], medarbetare: ADMIN });
    const r = await koaTidskravPaminnelser(sb, { idag: '2027-01-01', dry: false, nu: new Date('2027-01-01T05:05:00Z') });
    expect(r.ok).toBe(true);
    expect(kö.map((x) => [x.mottagare_id, x.typ, x.dedup_nyckel])).toEqual([['m1', 'tidskrav', 'k1|2027-01-15|14'], ['m2', 'tidskrav', 'k1|2027-01-15|14']]);
    expect(kö[0].payload).toMatchObject({ namn: 'Bondeskog', steg: 14, dagar_kvar: 14, paborjat: false, markagare: 'Anna Berg' });
    const igen = await koaTidskravPaminnelser(sb, { idag: '2027-01-02', dry: false });
    expect(igen.koade).toEqual([]); expect(igen.redanKoade).toEqual(['k1|2027-01-15|14']); expect(kö).toHaveLength(2);
  });
  it('torrkörning skriver inget', async () => {
    const { sb, kö } = db({ krav: [KRAV], objekt: [OBJ], medarbetare: ADMIN });
    const r = await koaTidskravPaminnelser(sb, { idag: '2027-01-01', dry: true });
    expect(r.kandidater).toHaveLength(1); expect(kö).toHaveLength(0);
  });
  it('larm ska larma: ingen admin eller oläsbara krav = fel, aldrig "inget att göra"', async () => {
    expect((await koaTidskravPaminnelser(db({ krav: [KRAV], objekt: [OBJ], medarbetare: [] }).sb, { idag: '2027-01-01', dry: false })).ok).toBe(false);
    expect((await koaTidskravPaminnelser(db({ kravFel: true, medarbetare: ADMIN }).sb, { idag: '2027-01-01', dry: false })).ok).toBe(false);
  });
});
