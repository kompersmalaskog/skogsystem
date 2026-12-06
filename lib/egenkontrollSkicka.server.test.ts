import { describe, expect, it, vi } from 'vitest';
vi.mock('web-push', () => ({ default: { setVapidDetails: vi.fn(), sendNotification: vi.fn() } }));
vi.mock('@/lib/push/vapid', () => ({ VAPID_PUBLIC_KEY: 'k', VAPID_SUBJECT: 's', vapidPrivatNyckel: () => null }));
import { lasSkickaIn, skickaFotoTillForare } from './egenkontrollSkicka.server';

const PUNKT = '11111111-1111-1111-1111-111111111111';
type Opt = { punkt?: unknown; traffar?: unknown[]; forare?: string | null; insertFel?: { code: string; message: string } };

function fake(o: Opt) {
  const inserts: unknown[] = [];
  const tabell = (namn: string) => {
    const q: any = {
      select: () => q, eq: () => q, in: () => q, is: () => q, order: () => q, limit: () => q, delete: () => q,
      maybeSingle: async () => {
        if (namn === 'egenkontroll_punkt') return { data: o.punkt ?? null, error: null };
        if (namn === 'egenkontroll') return { data: { objekt_id: 'obj' }, error: null };
        if (namn === 'dim_maskin') return { data: { visningsnamn: 'Elefant 26' }, error: null };
        if (namn === 'objekt') return { data: { namn: 'Brokamåla 1:5' }, error: null };
        return { data: null, error: null };
      },
      insert: (r: unknown) => { inserts.push(r); return { select: () => ({ single: async () => o.insertFel ? { data: null, error: o.insertFel } : { data: { id: 'ny' }, error: null } }) }; },
      then: (f: (v: unknown) => unknown) => f({ data: namn === 'medarbetare' ? [{ id: 'daniel', namn: 'Daniel Svensson', roll: 'forare' }, { id: 'martin', namn: 'Martin L', roll: 'admin' }] : [], error: null }),
    };
    return q;
  };
  const sb: any = {
    from: tabell,
    rpc: async (fn: string) => {
      if (fn === 'avvikelse_korspar_fore') return { data: { traffar: o.traffar ?? [] }, error: null };
      if (fn === 'forare_for_maskin') return { data: [{ forare_id: o.forare ?? null }], error: null };
      if (fn === 'egenkontroll_orsak_kontext') return { data: { maskiner: [], regn: { datum: '2026-11-05', mm: 18 } }, error: null };
      return { data: null, error: null };
    },
  };
  return { sb, inserts };
}

const punkt = { egenkontroll_id: 'r', kalla: 'observation', status: 'avvikelse', lat: 56.5, lng: 14.6, besvarad: '2026-12-06T10:00:00Z' };
const traff = { roll: 'skotare', maskin_id: 'A130743', senaste: '2026-11-06T13:00:00Z' };
const inn = { punktId: PUNKT, maskinId: 'A130743', text: 'Djupt spår' };

describe('skicka bilden till föraren — servern avgör', () => {
  it('fotot ligger kvar i telefonens kö → 409, inget skrivs', async () => {
    const { sb, inserts } = fake({});
    expect(await skickaFotoTillForare(sb, inn, 'martin')).toMatchObject({ ok: false, status: 409 });
    expect(inserts).toHaveLength(0);
  });
  it('maskinen körde inte här → 400', async () => {
    const { sb, inserts } = fake({ punkt, traffar: [], forare: 'daniel' });
    expect(await skickaFotoTillForare(sb, inn, 'martin')).toMatchObject({ ok: false, status: 400 });
    expect(inserts).toHaveLength(0);
  });
  it('okänd förare → 422', async () => {
    const { sb } = fake({ punkt, traffar: [traff], forare: null });
    expect(await skickaFotoTillForare(sb, inn, 'martin')).toMatchObject({ ok: false, status: 422 });
  });
  it('den som skickar körde själv → 400', async () => {
    const { sb } = fake({ punkt, traffar: [traff], forare: 'martin' });
    expect(await skickaFotoTillForare(sb, inn, 'martin')).toMatchObject({ ok: false, status: 400 });
  });
  it('redan skickad → 409 med namnet', async () => {
    const { sb } = fake({ punkt, traffar: [traff], forare: 'daniel', insertFel: { code: '23505', message: 'dup' } });
    expect(await skickaFotoTillForare(sb, inn, 'martin')).toEqual({ ok: false, status: 409, fel: 'Bilden är redan skickad till Daniel.' });
  });
  it('ok: föraren ur körspåret, dagen i svensk tid, regnet och trakten på raden', async () => {
    const { sb, inserts } = fake({ punkt, traffar: [traff], forare: 'daniel' });
    expect(await skickaFotoTillForare(sb, inn, 'martin')).toEqual({ ok: true, id: 'ny', forare: 'Daniel', notiser: 0 });
    expect(inserts[0]).toMatchObject({ forare_id: 'daniel', maskin_id: 'A130743', maskin_namn: 'Elefant 26', korde_datum: '2026-11-06', regn_mm: 18, objekt_namn: 'Brokamåla 1:5', omdome: 'avvikelse', text: 'Djupt spår', skickad_av: 'martin' });
  });
});

describe('indata', () => {
  it('tom rad och fel id avvisas', () => {
    expect(lasSkickaIn({ punktId: PUNKT, maskinId: 'A', text: ' ' })).toBeNull();
    expect(lasSkickaIn({ punktId: 'x', maskinId: 'A', text: 't' })).toBeNull();
    expect(lasSkickaIn({ punktId: PUNKT, maskinId: 'A', text: 't' })).toEqual({ punktId: PUNKT, maskinId: 'A', text: 't' });
  });
});
