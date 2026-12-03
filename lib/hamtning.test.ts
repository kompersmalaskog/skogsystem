import { beforeEach, describe, expect, it } from 'vitest';
import { arPermanentDbFel, felText, HAMTNING_BACKOFF_MS, hamtaMedBackoff, hamtningBackoffMs, markeringarSaknasText } from './hamtning';
import { taAllt } from './fart/fartLogg';

const ABORT = { name: 'AbortError', message: 'signal is aborted without reason' };
const NAT = { message: 'Failed to fetch' };
/** Väntan som aldrig kan hänga ett test: efter 30 försök kastas ett fel (en mutant som försöker för evigt blir då röd i stället för att hänga). */
const begransadSov = () => { let n = 0; return async () => { if (++n > 30) throw new Error('för många försök'); }; };
const rader = () => taAllt().map((r) => ({ namn: r.namn, d: r.detalj ?? {} }));
beforeEach(() => { taAllt(); });

describe('backoff', () => {
  it('1, 2, 4, 8, 15, 30, 60 s och sedan var 60:e', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 50].map(hamtningBackoffMs)).toEqual([1000, 2000, 4000, 8000, 15000, 30000, 60000, 60000, 60000]);
    expect(HAMTNING_BACKOFF_MS.length).toBe(7);
  });
  it('felet som text utan innehåll, högst 120 tecken', () => {
    expect(felText(ABORT)).toBe('AbortError: signal is aborted without reason');
    expect(felText({ code: 'PGRST301', message: 'JWT expired' })).toBe('PGRST301: JWT expired');
    expect(felText({ message: 'x'.repeat(500) }).length).toBe(120);
    expect(felText(null)).toBe('');
  });
  it('saknad funktion/tabell och behörighet går inte över', () => {
    expect(arPermanentDbFel({ code: 'PGRST202' })).toBe(true);
    expect(arPermanentDbFel({ code: '42501' })).toBe(true);
    expect(arPermanentDbFel(ABORT)).toBe(false);
    expect(arPermanentDbFel(NAT)).toBe(false);
  });
  it('raden för markeringar säger vad som är fallet', () => {
    expect(markeringarSaknasText(false)).toBe('Symbolerna laddas inte – kontrollera täckningen');
    expect(markeringarSaknasText(true)).toContain('inaktuella');
  });
});

describe('hamtaMedBackoff', () => {
  it('lyckas direkt: inget loggas (om inte loggaOk)', async () => {
    const r = await hamtaMedBackoff('x', async () => ({ data: [1], error: null }), { sov: async () => {} });
    expect(r).toMatchObject({ data: [1], error: null, forsok: 0 });
    expect(rader()).toEqual([]);
  });
  it('ett fel tas om med växande väntetid tills det lyckas, och varje försök + återhämtningen loggas', async () => {
    let n = 0; const vantade: number[] = [];
    const r = await hamtaMedBackoff('markeringar', async () => (++n <= 3 ? { data: null as any, error: NAT } : { data: ['ok'], error: null }), { sov: async (ms) => { vantade.push(ms); } });
    expect(r).toMatchObject({ data: ['ok'], forsok: 3 });
    expect(vantade).toEqual([1000, 2000, 4000]);
    const l = rader();
    expect(l.map((x) => x.namn)).toEqual(['hamtning:markeringar:fel', 'hamtning:markeringar:fel', 'hamtning:markeringar:fel', 'hamtning:markeringar:ok-efter-retry']);
    expect(l[0].d).toMatchObject({ fel: 'Failed to fetch', forsok: 1, abort: 0 });
    expect(l[3].d).toMatchObject({ forsok: 3 });
  });
  it('en auth-lås-abort tas om direkt (inga väntetider, inget loggat fel)', async () => {
    let n = 0; const vantade: number[] = [];
    const r = await hamtaMedBackoff('x', async () => (++n === 1 ? { data: null as any, error: ABORT } : { data: 1, error: null }), { sov: async (ms) => { vantade.push(ms); } });
    expect(r).toMatchObject({ data: 1, forsok: 0 });
    expect(vantade).toEqual([]);
    expect(rader()).toEqual([]);
  });
  it('en abort som aldrig går över loggas som abort och tas om med väntetid', async () => {
    let n = 0;
    const r = await hamtaMedBackoff('x', async () => (++n <= 3 ? { data: null as any, error: ABORT } : { data: 1, error: null }), { sov: async () => {} });
    expect(r).toMatchObject({ data: 1, forsok: 1 });
    expect(rader()[0].d).toMatchObject({ abort: 1, forsok: 1 });
  });
  it('en kastad fråga räknas som fel, inte som krasch', async () => {
    let n = 0;
    const r = await hamtaMedBackoff('x', async () => { if (++n === 1) throw new Error('nätet dog'); return { data: 'ok', error: null }; }, { sov: async () => {} });
    expect(r).toMatchObject({ data: 'ok', forsok: 1 });
  });
  it('avbruten stoppar försöken (objektet byttes)', async () => {
    let n = 0; let stopp = false;
    const r = await hamtaMedBackoff('x', async () => { n++; return { data: null as any, error: NAT }; }, { avbruten: () => stopp, sov: async () => { stopp = true; } });
    expect(r).toMatchObject({ avbruten: true });
    expect(n).toBe(1);
  });
  it('maxForsok och permanent fel ger upp (och säger felet)', async () => {
    let n = 0;
    const a = await hamtaMedBackoff('x', async () => { n++; return { data: null as any, error: NAT }; }, { maxForsok: 3, sov: begransadSov() });
    expect(a).toMatchObject({ data: null, forsok: 3, avbruten: false }); expect(n).toBe(3);
    n = 0;
    const b = await hamtaMedBackoff('x', async () => { n++; return { data: null as any, error: { code: 'PGRST202' } }; }, { permanent: arPermanentDbFel, sov: begransadSov() });
    expect(b).toMatchObject({ data: null, forsok: 1 }); expect(n).toBe(1);
  });
  it('loggaOk skriver en rad även utan tidigare fel', async () => {
    await hamtaMedBackoff('x', async () => ({ data: 1, error: null }), { loggaOk: true, sov: async () => {}, detalj: { antal: 5 } });
    expect(rader()).toEqual([{ namn: 'hamtning:x:ok', d: { forsok: 0, antal: 5 } }]);
  });
});
