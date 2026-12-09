// Det sista som skrevs direkt mot servern (2026-12-09): ändrad/borttagen observation, provyta, stubbe och ändrad/borttagen notering
// skickas nu av kön. Här prövas att varje post blir RÄTT skrivning, att ett omförsök är ofarligt och att felen klassas rätt
// (nät = försök igen, låset = ge upp och säg det).
import { describe, it, expect, vi, beforeEach } from 'vitest';

type Anrop = { tabell: string; op: string; varden?: unknown; filter: [string, string, unknown][] };
const logg: Anrop[] = [];
const uppladdat: string[] = [];
const borttagnaFiler: string[][] = [];
// Svar per "tabell.op", t.ex. 'egenkontroll_punkt.update'. Saknas ett svar: { data: {}, error: null }.
let svar: Record<string, { data: unknown; error: null | { code?: string; message: string } }> = {};
let uppladdningsFel: null | { statusCode?: string | number; message: string } = null;

function byggare(tabell: string) {
  const a: Anrop = { tabell, op: 'select', filter: [] };
  logg.push(a);
  const b: any = {
    select: () => b,
    insert: (v: unknown) => { a.op = 'insert'; a.varden = v; return b; },
    update: (v: unknown) => { a.op = 'update'; a.varden = v; return b; },
    delete: () => { a.op = 'delete'; return b; },
    eq: (k: string, v: unknown) => { a.filter.push(['eq', k, v]); return b; },
    not: (k: string, o: string, v: unknown) => { a.filter.push(['not', k, `${o} ${v}`]); return b; },
    maybeSingle: () => b,
    then: (ok: (v: unknown) => unknown, fel?: (e: unknown) => unknown) =>
      Promise.resolve(svar[`${tabell}.${a.op}`] ?? { data: {}, error: null }).then(ok, fel),
  };
  return b;
}

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: (t: string) => byggare(t),
    storage: { from: () => ({
      upload: async (s: string) => { uppladdat.push(s); return { error: uppladdningsFel }; },
      remove: async (s: string[]) => { borttagnaFiler.push(s); return { error: null }; },
    }) },
  },
}));

import { skicka } from './egenkontrollKoKopplad';
import type { KoPost } from './egenkontrollKo';

const bas = { nyckel: 'n', seq: 1, rundaId: 'r', skapad: 0, forsok: 0, nastaForsok: 0, fel: null };
const LAST = { code: '23514', message: 'Egenkontrollen ar avslutad och kan inte andras' };
const NAT = { message: 'TypeError: Failed to fetch' };

beforeEach(() => { logg.length = 0; uppladdat.length = 0; borttagnaFiler.length = 0; svar = {}; uppladdningsFel = null; });
const skrivningar = () => logg.filter((a) => a.op !== 'select');

describe('ändrad observation', () => {
  const p: KoPost = { ...bas, typ: 'obsandra', punktId: 'o1', ton: 'battre', obsTyp: 'korspar', kommentar: 'ny' };
  it('UPDATE bara på EN observation — aldrig en planpunkt', async () => {
    svar['egenkontroll_punkt.update'] = { data: { id: 'o1' }, error: null };
    expect((await skicka(p)).typ).toBe('ok');
    const [u] = skrivningar();
    expect(u).toMatchObject({ tabell: 'egenkontroll_punkt', op: 'update', varden: { status: 'battre', avvikelse_typ: 'korspar', kommentar: 'ny' } });
    expect(u.filter).toEqual([['eq', 'id', 'o1'], ['eq', 'kalla', 'observation']]);
  });
  it('låset ger upp, nätet försöker igen', async () => {
    svar['egenkontroll_punkt.update'] = { data: null, error: LAST };
    expect(await skicka(p)).toEqual({ typ: 'ge_upp', fel: 'Rundan är avslutad och går inte att ändra.' });
    svar['egenkontroll_punkt.update'] = { data: null, error: NAT };
    expect((await skicka(p)).typ).toBe('igen');
  });
});

describe('borttagen observation', () => {
  const p: KoPost = { ...bas, typ: 'obsbort', punktId: 'o1' };
  it('raden först, sedan filerna; noll rader (redan borta) räknas som klart', async () => {
    svar['egenkontroll_foto.select'] = { data: [{ sokvag: 'r/o1-a.jpg' }], error: null };
    svar['egenkontroll_punkt.delete'] = { data: [], error: null };
    expect((await skicka(p)).typ).toBe('ok');
    const d = skrivningar().find((a) => a.op === 'delete')!;
    expect(d.filter).toEqual([['eq', 'id', 'o1'], ['eq', 'kalla', 'observation']]);
    expect(borttagnaFiler).toEqual([['r/o1-a.jpg']]);
  });
  it('vägrar servern tas inga filer bort', async () => {
    svar['egenkontroll_foto.select'] = { data: [{ sokvag: 'r/o1-a.jpg' }], error: null };
    svar['egenkontroll_punkt.delete'] = { data: null, error: LAST };
    expect((await skicka(p)).typ).toBe('ge_upp');
    expect(borttagnaFiler).toEqual([]);
  });
});

describe('provytan', () => {
  const p: KoPost = {
    ...bas, typ: 'provyta', provytaId: 'y1', tid: '2026-12-09T10:00:00Z',
    matning: { antalFrisk: 12, antalSkadad: 2, stickvagsbreddM: 4, stickvagsavstandM: 20, grundytaM2Ha: null, markessnitslad: true, noggrannhetM: 6, kommentar: null },
  };
  it('mätningen skrivs på provytan med mättiden från telefonen', async () => {
    svar['egenkontroll_provyta.update'] = { data: { id: 'y1' }, error: null };
    expect((await skicka(p)).typ).toBe('ok');
    const [u] = skrivningar();
    expect(u).toMatchObject({ tabell: 'egenkontroll_provyta', varden: { antal_frisk: 12, antal_skadad: 2, markt_i_falt: true, overhoppad: false, matt: '2026-12-09T10:00:00Z' } });
    expect(u.filter).toEqual([['eq', 'id', 'y1']]);
  });
  it('hoppa över skriver skälet som kommentar', async () => {
    svar['egenkontroll_provyta.update'] = { data: { id: 'y1' }, error: null };
    expect((await skicka({ ...bas, typ: 'provytahopp', provytaId: 'y1', skal: 'Blött', tid: 't' })).typ).toBe('ok');
    expect(skrivningar()[0].varden).toEqual({ overhoppad: true, kommentar: 'Blött', matt: 't' });
  });
  it('provytan finns inte (noll rader) ger upp och säger det', async () => {
    svar['egenkontroll_provyta.update'] = { data: null, error: null };
    expect(await skicka(p)).toEqual({ typ: 'ge_upp', fel: 'Provytan finns inte längre i rundan.' });
  });
});

describe('stubben', () => {
  const p: KoPost = {
    ...bas, typ: 'stubbe', punktId: 'm1', fotoId: 'f1', sokvag: 'r/m1-f1.jpg', buf: new ArrayBuffer(2), mime: 'image/jpeg',
    tackningsgrad: 80, lat: null, lng: null, tagen: '2026-12-09T10:00:00Z', uppladdad: false,
  };
  it('bilden, fotoraden med värdet, och punktens medel ur ALLA stubbfoton — avrundat till närmaste 5', async () => {
    svar['egenkontroll_foto.select'] = { data: [{ tackningsgrad: 80 }, { tackningsgrad: 91 }], error: null };
    svar['egenkontroll_punkt.update'] = { data: { id: 'm1' }, error: null };
    expect((await skicka(p)).typ).toBe('ok');
    expect(uppladdat).toEqual(['r/m1-f1.jpg']);
    expect(skrivningar().find((a) => a.tabell === 'egenkontroll_foto')!.varden).toMatchObject({ id: 'f1', punkt_id: 'm1', tackningsgrad: 80 });
    const u = skrivningar().find((a) => a.tabell === 'egenkontroll_punkt')!;
    expect((u.varden as any).varde_bekraftat).toBe(85);
    expect(u.filter).toEqual([['eq', 'id', 'm1'], ['eq', 'del', 'matning']]);
  });
  it('fotoraden finns redan (23505, förra försöket): räknar bara om medlet', async () => {
    svar['egenkontroll_foto.insert'] = { data: null, error: { code: '23505', message: 'duplicate' } };
    svar['egenkontroll_foto.select'] = { data: [{ tackningsgrad: 80 }], error: null };
    svar['egenkontroll_punkt.update'] = { data: { id: 'm1' }, error: null };
    expect((await skicka({ ...p, uppladdad: true })).typ).toBe('ok');
    expect(uppladdat).toEqual([]); // bilden laddas inte upp igen
  });
  it('utan nät efter uppladdningen minns kön att bilden är uppe', async () => {
    svar['egenkontroll_foto.insert'] = { data: null, error: NAT };
    expect(await skicka(p)).toMatchObject({ typ: 'igen', uppladdad: true });
  });
});

describe('ändrad och borttagen notering', () => {
  it('ändringen skriver bara text och avsikt — förskjutningen bara när den följer med', async () => {
    svar['egenkontroll_notering.update'] = { data: { id: 'n1' }, error: null };
    await skicka({ ...bas, typ: 'noteringandra', noteringId: 'n1', fotoId: null, etikett: 'Ny', avsikt: 'blev', dx: null, dy: null });
    expect(skrivningar()[0].varden).toEqual({ etikett: 'Ny', avsikt: 'blev' });
    logg.length = 0;
    await skicka({ ...bas, typ: 'noteringandra', noteringId: 'n1', fotoId: 'f1', etikett: 'Ny', avsikt: 'blev', dx: 0.1, dy: -0.2 });
    expect(skrivningar()[0].varden).toEqual({ etikett: 'Ny', avsikt: 'blev', etikett_dx: 0.1, etikett_dy: -0.2 });
  });
  it('borttagen: redan borta är klart, låset ger upp', async () => {
    svar['egenkontroll_notering.delete'] = { data: [], error: null };
    expect((await skicka({ ...bas, typ: 'noteringbort', noteringId: 'n1', fotoId: null })).typ).toBe('ok');
    svar['egenkontroll_notering.delete'] = { data: null, error: LAST };
    expect((await skicka({ ...bas, typ: 'noteringbort', noteringId: 'n1', fotoId: null })).typ).toBe('ge_upp');
  });
});

describe('foto på en provyta', () => {
  it('fotoraden pekar på provytan, inte på en punkt', async () => {
    svar['egenkontroll_foto.insert'] = { data: { id: 'f1' }, error: null };
    const p: KoPost = { ...bas, typ: 'foto', fotoId: 'f1', punktId: null, provytaId: 'y1', sokvag: 'r/y1.jpg', buf: new ArrayBuffer(1), mime: 'image/jpeg', lat: null, lng: null, tagen: 't', uppladdad: false };
    expect((await skicka(p)).typ).toBe('ok');
    const v = skrivningar().find((a) => a.tabell === 'egenkontroll_foto')!.varden as any;
    expect(v.provyta_id).toBe('y1');
    expect(v.punkt_id ?? null).toBeNull();
  });
});
