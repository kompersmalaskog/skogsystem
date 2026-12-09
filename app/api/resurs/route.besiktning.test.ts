// POST /api/resurs: ett fordon på hjul läggs in med en besiktning — ett datum, eller ett uttryckligt "vet inte".
// En tyst tom ruta är inget svar: då skapas inget fordon alls. Datumet blir nasta_forfall på den auto-skapade besiktningskontrollen.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ resursInsert: [] as any[], kontrollInsert: [] as any[] }));

vi.mock('@/lib/resurs-auth', () => ({
  autentisera: async () => ({ user: { email: 'a@b.se' }, roll: 'admin' }),
  kanRedigera: () => true,
  ekonomiUtanRatt: () => false,
  selectResurs: () => 'id',
  supaService: () => ({
    from: (tabell: string) => ({
      insert: (rad: any) => {
        if (tabell === 'resurs') {
          db.resursInsert.push(rad);
          return { select: () => ({ single: async () => ({ data: { id: 'ny', typ: rad.typ }, error: null }) }) };
        }
        db.kontrollInsert.push(...rad);
        return Promise.resolve({ error: null });
      },
      select: () => ({ eq: () => ({ single: async () => ({ data: { id: 'ny' }, error: null }) }) }),
    }),
  }),
}));

import { POST } from './route';

const anropa = (body: any) => POST(new Request('http://x/api/resurs', { method: 'POST', body: JSON.stringify(body) }) as any);
const besiktning = () => db.kontrollInsert.find(k => k.typ === 'besiktning');

beforeEach(() => { db.resursInsert = []; db.kontrollInsert = []; });

describe('POST /api/resurs — besiktning', () => {
  it.each(['bil', 'lastbil', 'slap'])('%s utan svar: 400 och inget fordon skapas', async (typ) => {
    const res = await anropa({ namn: 'X', typ });
    expect(res.status).toBe(400);
    expect(db.resursInsert).toHaveLength(0);
    expect(db.kontrollInsert).toHaveLength(0);
  });

  it('besiktning_vet_inte: false eller en tom sträng räknas inte som ett svar', async () => {
    expect((await anropa({ namn: 'X', typ: 'bil', besiktning_vet_inte: false })).status).toBe(400);
    expect((await anropa({ namn: 'X', typ: 'bil', besiktning_forfall: '' })).status).toBe(400);
    expect(db.resursInsert).toHaveLength(0);
  });

  it('ett datum blir nasta_forfall på besiktningen — och besiktningen är då den enda kontrollen', async () => {
    const res = await anropa({ namn: 'Volvo', typ: 'lastbil', besiktning_forfall: '2027-03-31' });
    expect(res.status).toBe(200);
    expect(besiktning().nasta_forfall).toBe('2027-03-31');
    expect(besiktning().intervall_manader).toBe(12);
    expect(db.kontrollInsert.map(k => k.typ)).toEqual(['besiktning']);
  });

  it.each(['bil', 'lastbil', 'slap'])('%s får varken försäkring eller brandskydd — bara tomma rader som döljer besiktningar som saknar datum', async (typ) => {
    await anropa({ namn: 'X', typ, besiktning_vet_inte: true });
    expect(db.kontrollInsert.map(k => k.typ)).toEqual(['besiktning']);
  });

  it('maskin får bara brandskydd, tank bara cisternkontroll och brandskydd — aldrig försäkring', async () => {
    await anropa({ namn: 'Wisent', typ: 'maskin' });
    expect(db.kontrollInsert.map(k => k.typ)).toEqual(['brandskydd']);
    db.kontrollInsert = [];
    await anropa({ namn: 'Tanken', typ: 'cistern' });
    expect(db.kontrollInsert.map(k => k.typ).sort()).toEqual(['brandskydd', 'cisternkontroll']);
  });

  it('"vet inte": besiktningen skapas utan datum (= "Datum saknas")', async () => {
    const res = await anropa({ namn: 'Släp', typ: 'slap', besiktning_vet_inte: true });
    expect(res.status).toBe(200);
    expect(besiktning()).toBeTruthy();
    expect('nasta_forfall' in besiktning()).toBe(false);
  });

  it('fältet som skickades in sparas aldrig på resursen', async () => {
    await anropa({ namn: 'Volvo', typ: 'bil', besiktning_forfall: '2027-03-31' });
    expect('besiktning_forfall' in db.resursInsert[0]).toBe(false);
    expect('besiktning_vet_inte' in db.resursInsert[0]).toBe(false);
  });

  it.each(['2027-02-30', '31/03/2027', 'imorgon', '1999-12-31', '2099-01-01'])('ogiltigt datum %s: 400, inget fordon', async (d) => {
    const res = await anropa({ namn: 'X', typ: 'bil', besiktning_forfall: d });
    expect(res.status).toBe(400);
    expect(db.resursInsert).toHaveLength(0);
  });

  it('ett passerat datum är giltigt (fordonet är då försenat)', async () => {
    expect((await anropa({ namn: 'X', typ: 'bil', besiktning_forfall: '2026-09-01' })).status).toBe(200);
  });

  it('maskin och tank kräver ingen besiktning, och får ingen', async () => {
    expect((await anropa({ namn: 'Wisent', typ: 'maskin' })).status).toBe(200);
    expect((await anropa({ namn: 'Tanken', typ: 'cistern' })).status).toBe(200);
    expect(db.kontrollInsert.some(k => k.typ === 'besiktning')).toBe(false);
  });
});
