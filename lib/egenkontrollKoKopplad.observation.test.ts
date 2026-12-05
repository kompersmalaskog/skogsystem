// Fotoflödet i kön: observationens rad skapas med appens id (23505 = kom fram förra gången), och ett foto vars punkt inte finns än
// (23503, observationen väntar fortfarande) försöker IGEN — det får aldrig ge upp och kasta bilden.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const svar = { insert: { data: null as unknown, error: null as null | { code: string; message: string } } };
const insert = vi.fn();
vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: () => ({ insert: (rad: unknown) => { insert(rad); return { select: () => ({ maybeSingle: async () => svar.insert }) }; } }),
    storage: { from: () => ({ upload: async () => ({ error: null }) }) },
  },
}));

import { skicka } from './egenkontrollKoKopplad';
import type { KoPost } from './egenkontrollKo';

const bas = { nyckel: 'n', seq: 1, rundaId: 'r', skapad: 0, forsok: 0, nastaForsok: 0, fel: null };
const obs: KoPost = { ...bas, typ: 'observation', punktId: 'p1', ton: 'avvikelse', obsTyp: 'grans', kommentar: null, lat: 56, lng: 14, tid: '2026-12-03T10:00:00Z' };
const foto: KoPost = { ...bas, typ: 'foto', fotoId: 'f1', punktId: 'p1', sokvag: 'r/p1.jpg', buf: new ArrayBuffer(2), mime: 'image/jpeg', lat: 56, lng: 14, tagen: 't', uppladdad: false };

beforeEach(() => { insert.mockClear(); svar.insert = { data: { id: 'p1' }, error: null }; });

describe('observationen', () => {
  it('skrivs som en observation med appens id', async () => {
    expect((await skicka(obs)).typ).toBe('ok');
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ id: 'p1', kalla: 'observation', del: 'observation', status: 'avvikelse', avvikelse_typ: 'grans', ordning: 0 }));
  });
  it('23505 = raden finns redan: ok', async () => {
    svar.insert = { data: null, error: { code: '23505', message: 'duplicate' } };
    expect((await skicka(obs)).typ).toBe('ok');
  });
  it('låset (rundan avslutad) ger upp', async () => {
    svar.insert = { data: null, error: { code: '23514', message: 'Egenkontrollen ar avslutad' } };
    expect(await skicka(obs)).toEqual({ typ: 'ge_upp', fel: 'Rundan är avslutad och går inte att ändra.' });
  });
});

describe('fotot på en observation som inte nått servern', () => {
  it('23503 försöker igen och minns att bilden redan är uppe', async () => {
    svar.insert = { data: null, error: { code: '23503', message: 'violates foreign key constraint' } };
    expect(await skicka(foto)).toEqual({ typ: 'igen', orsak: 'punkten är inte sparad än', uppladdad: true });
  });
});

describe('en notering ritad på fotot innan det sparades', () => {
  const not: KoPost = {
    ...bas, typ: 'notering', noteringId: 'n1', fotoId: 'f1', ntyp: 'linje', pil: true, etikett: 'Körskada', avsikt: 'blev',
    koordinater: [[0.1, 0.1], [0.4, 0.4]], dx: 0.05, dy: 0.02,
  };
  it('skrivs med appens id på fotot', async () => {
    expect((await skicka(not)).typ).toBe('ok');
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ id: 'n1', underlag: 'foto', foto_id: 'f1', typ: 'linje', pil: true, etikett_dx: 0.05 }));
  });
  it('fotots rad finns inte än (låstriggern) försöker igen', async () => {
    svar.insert = { data: null, error: { code: '23514', message: 'Fotot hor inte till den har rundan' } };
    expect((await skicka(not)).typ).toBe('igen');
  });
  it('23505 = redan sparad', async () => {
    svar.insert = { data: null, error: { code: '23505', message: 'duplicate' } };
    expect((await skicka(not)).typ).toBe('ok');
  });
  it('avslutad runda ger upp', async () => {
    svar.insert = { data: null, error: { code: '23514', message: 'Egenkontrollen ar avslutad och noteringarna kan inte andras' } };
    expect((await skicka(not)).typ).toBe('ge_upp');
  });
});
