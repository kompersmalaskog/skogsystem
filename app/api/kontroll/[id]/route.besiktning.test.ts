// PATCH /api/kontroll/[id]: besiktningens datum följer samma regel som när fordonet läggs in, och ett datum som
// inte kan sparas säger det — det skrivs aldrig tyst över av ett uträknat.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ nuv: {} as any, uppdaterad: null as any }));

vi.mock('@/lib/resurs-auth', () => ({
  autentisera: async () => ({ user: { email: 'a@b.se' }, roll: 'admin' }),
  kanRedigera: () => true,
  supaService: () => ({
    from: () => ({
      select: () => ({ eq: () => ({ single: async () => ({ data: db.nuv, error: null }) }) }),
      update: (rad: any) => { db.uppdaterad = rad; return { eq: () => ({ select: () => ({ single: async () => ({ data: { ...db.nuv, ...rad }, error: null }) }) }) }; },
    }),
  }),
}));

import { PATCH } from './route';

const anropa = (body: any) => PATCH(new Request('http://x/api/kontroll/k1', { method: 'PATCH', body: JSON.stringify(body) }) as any, { params: Promise.resolve({ id: 'k1' }) });
const kontroll = (over: any = {}) => ({ id: 'k1', typ: 'besiktning', intervall_manader: 12, intervall_timmar: null, intervall_km: null,
  senast_utford: null, senast_matarstallning: null, nasta_forfall: null, nasta_matarvarde: null, ...over });

beforeEach(() => { db.nuv = kontroll(); db.uppdaterad = null; });

describe('PATCH /api/kontroll — besiktningens datum', () => {
  it('ett giltigt datum sparas som nasta_forfall', async () => {
    const res = await anropa({ nasta_forfall: '2027-03-31' });
    expect(res.status).toBe(200);
    expect(db.uppdaterad.nasta_forfall).toBe('2027-03-31');
  });

  it.each(['2027-02-30', 'imorgon', '1999-12-31', '2099-01-01', '31/03/2027'])('ogiltigt datum %s: 400, inget skrivs', async (d) => {
    const res = await anropa({ nasta_forfall: d });
    expect(res.status).toBe(400);
    expect(db.uppdaterad).toBeNull();
  });

  it('ett passerat datum går bra', async () => {
    expect((await anropa({ nasta_forfall: '2026-09-01' })).status).toBe(200);
  });

  it('en besiktning med registrerad senaste utförd räknar fram datumet själv: 409, ingen tyst överskrivning', async () => {
    db.nuv = kontroll({ senast_utford: '2026-03-01', nasta_forfall: '2027-03-01' });
    const res = await anropa({ nasta_forfall: '2028-01-01' });
    expect(res.status).toBe(409);
    expect((await res.json()).ok).toBe(false);
    expect(db.uppdaterad).toBeNull();
  });

  it('samma datum som det uträknade är inget fel', async () => {
    db.nuv = kontroll({ senast_utford: '2026-03-01', nasta_forfall: '2027-03-01' });
    expect((await anropa({ nasta_forfall: '2027-03-01' })).status).toBe(200);
  });

  it('ändringar som inte rör nasta_forfall påverkas inte', async () => {
    db.nuv = kontroll({ senast_utford: '2026-03-01', nasta_forfall: '2027-03-01' });
    expect((await anropa({ anteckning: 'x' })).status).toBe(200);
    expect(db.uppdaterad.nasta_forfall).toBe('2027-03-01');
  });
});
