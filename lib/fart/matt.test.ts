import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mt, mattPa, rakna, registreraVaxer, registreraVaxerGrupp, sattMatt, taMinut, tid, tidKlar, tidsText } from './matt';

beforeEach(() => { sattMatt(false); });
afterEach(() => { sattMatt(false); vi.useRealTimers(); });

describe('H8-mätningen: lib/fart/matt', () => {
  it('är AV från början: ingenting räknas, inget tas tid på, funktionen körs rakt av', async () => {
    expect(mattPa()).toBe(false);
    rakna('react', 5); tidKlar('larm', 12);
    expect(tid('x', () => 42)).toBe(42);
    const e = vi.fn(() => 'ut'); expect(mt('y', e)()).toBe('ut');
    const m = await taMinut();
    expect(m.n).toEqual({}); expect(m.tid).toEqual({});
  });

  it('PÅ: räknar, summerar tider (antal, summa, längsta) och nollar vid varje minut', async () => {
    sattMatt(true);
    rakna('react'); rakna('react'); rakna('fixIn', 3);
    tidKlar('larm', 10); tidKlar('larm', 30); tid('syncMarkers', () => { /* ~0 ms */ });
    const m = await taMinut();
    expect(m.n).toEqual({ react: 2, fixIn: 3 });
    expect(m.tid.larm).toEqual([2, 40, 30]);
    expect(m.tid.syncMarkers[0]).toBe(1);
    const igen = await taMinut();
    expect(igen.n).toEqual({}); expect(igen.tid).toEqual({});   // nollat
  });

  it('mt() lindar en effekt: returnerar dess städfunktion orörd och mäter uppsättningen', async () => {
    sattMatt(true);
    const stad = vi.fn();
    const eff = mt('folj', () => stad);
    expect(eff()).toBe(stad);
    expect((await taMinut()).tid.folj[0]).toBe(1);
  });

  it('tid() räknar tiden även när funktionen kastar, och kastar vidare', async () => {
    sattMatt(true);
    expect(() => tid('fel', () => { throw new Error('x'); })).toThrow('x');
    expect((await taMinut()).tid.fel[0]).toBe(1);
  });

  it('av igen = allt töms (inget läcker mellan två öppningar av minifönstret)', async () => {
    sattMatt(true); rakna('react', 9); tidKlar('larm', 5);
    sattMatt(false);
    sattMatt(true);
    const m = await taMinut();
    expect(m.n).toEqual({}); expect(m.tid).toEqual({});
  });

  it('växer-räknare: lästa (inte nollade), asynkrona väntas in, grupper får prefix, en som kastar eller hänger fäller inte raden', async () => {
    vi.useFakeTimers();
    sattMatt(true);
    let pkt = 100;
    const av = [
      registreraVaxer('spar_pkt', () => pkt),
      registreraVaxer('ko_markering', async () => 7),
      registreraVaxer('kastar', () => { throw new Error('nej'); }),
      registreraVaxer('hanger', () => new Promise<number>(() => { /* aldrig klar */ })),
      registreraVaxer('nan', () => NaN),
      registreraVaxer('text', () => 'x'.repeat(200)),
      registreraVaxerGrupp('karta', () => ({ kallor: 3, punkter: 9000, tom: undefined, k_lines: 1200 })),
    ];
    const p = taMinut();
    await vi.advanceTimersByTimeAsync(1000);   // taket för en hängande getter (800 ms)
    const m = await p;
    expect(m.vaxer.spar_pkt).toBe(100);
    expect(m.vaxer.ko_markering).toBe(7);
    expect(m.vaxer.kastar).toBeUndefined(); expect(m.vaxer.hanger).toBeUndefined(); expect(m.vaxer.nan).toBeUndefined();
    expect((m.vaxer.text as string).length).toBe(80);   // klipps
    expect(m.vaxer.karta_kallor).toBe(3); expect(m.vaxer.karta_punkter).toBe(9000); expect(m.vaxer.karta_k_lines).toBe(1200);
    expect(m.vaxer.karta_tom).toBeUndefined();
    pkt = 250;
    const p2 = taMinut(); await vi.advanceTimersByTimeAsync(1000);
    expect((await p2).vaxer.spar_pkt).toBe(250);   // läses igen, nollas aldrig
    av.forEach((f) => f());
    const p3 = taMinut(); await vi.advanceTimersByTimeAsync(1000);
    expect((await p3).vaxer).toEqual({});   // avregistrerade
  });

  it('en ny registrering med samma namn ersätter den gamla, och den gamla städningen tar inte bort den nya', async () => {
    sattMatt(true);
    const a = registreraVaxer('x', () => 1);
    const b = registreraVaxer('x', () => 2);
    a();
    expect((await taMinut()).vaxer.x).toBe(2);
    b();
    expect((await taMinut()).vaxer.x).toBeUndefined();
  });

  it('tidsText: de största först, som "namn summa ms×antal (max ms)"', () => {
    expect(tidsText({ a: [2, 10, 8], b: [58, 412, 31], c: [1, 5, 5] }, 2)).toBe('b 412ms×58 (max 31) · a 10ms×2 (max 8)');
  });

  it('billigt: 100 000 anrop tar några millisekunder av och inom tak på', () => {
    const t0 = performance.now(); for (let i = 0; i < 100_000; i++) rakna('react'); const av = performance.now() - t0;
    sattMatt(true);
    const t1 = performance.now(); for (let i = 0; i < 100_000; i++) rakna('react'); const pa = performance.now() - t1;
    expect(av).toBeLessThan(50);
    expect(pa).toBeLessThan(200);
  });
});
