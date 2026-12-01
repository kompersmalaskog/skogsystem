// Platsminnet i minikartans fönster: logiken med en låtsasversion av PiP-fönstret, där vi styr hur Chrome beter sig (lyder moveTo, ignorerar det, kastar, lyder bara med gest).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { lasPipPlats, sparaPipPlats, arRimligPlats } from './pa';
import { PlatsMinne, PLATS_KONTROLL_MS, PLATS_POLL_MS, type PlatsBehov, type PlatsFonster } from './plats';

type Beteende = 'lyder' | 'ignorerar' | 'kastar' | 'bara-med-gest';

function bygg(start: { x: number; y: number }, beteende: Beteende, sparad: { x: number; y: number } | null) {
  const dok = new EventTarget();
  const w = {
    screenX: start.x, screenY: start.y, innerWidth: 360, innerHeight: 300,
    moveTo: vi.fn((x: number, y: number) => {
      if (beteende === 'kastar') throw new DOMException('nej', 'NotAllowedError');
      if (beteende === 'lyder' || (beteende === 'bara-med-gest' && w.__gest)) { w.screenX = x; w.screenY = y; }
    }),
    document: dok,
    setTimeout: (f: () => void, ms: number) => globalThis.setTimeout(f, ms) as unknown as number,
    clearTimeout: (id: number) => globalThis.clearTimeout(id),
    setInterval: (f: () => void, ms: number) => globalThis.setInterval(f, ms) as unknown as number,
    clearInterval: (id: number) => globalThis.clearInterval(id),
    __gest: false,
  };
  const spar: Array<{ x: number; y: number }> = [];
  const logg: string[] = []; const fart: Array<{ h: string; ms: number; d?: Record<string, unknown> }> = [];
  const behov: PlatsBehov = { las: () => sparad, spara: (p) => spar.push(p), logg: (t) => logg.push(t), fart: (h, ms, d) => fart.push({ h, ms, d }) };
  const m = new PlatsMinne(w as unknown as PlatsFonster, behov);
  return { w, m, spar, logg, fart, dok };
}
const vanta = (ms: number) => vi.advanceTimersByTimeAsync(ms);

describe('platsminnet', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('ingen sparad plats: inget moveTo, Chromes plats sparas aldrig, men en flytt av föraren sparas när fönstret ligger still', async () => {
    const t = bygg({ x: 1214, y: 644 }, 'lyder', null);
    t.m.start();
    await vanta(PLATS_KONTROLL_MS + PLATS_POLL_MS * 3);
    expect(t.w.moveTo).not.toHaveBeenCalled();
    expect(t.spar).toEqual([]);                      // Chromes egen plats är ingen flytt
    t.w.screenX = 400; t.w.screenY = 250;            // föraren drar fönstret
    await vanta(PLATS_POLL_MS);                      // första avläsningen: kanske fortfarande på väg
    expect(t.spar).toEqual([]);
    await vanta(PLATS_POLL_MS);                      // stilla två avläsningar i rad
    expect(t.spar).toEqual([{ x: 400, y: 250 }]);
    await vanta(PLATS_POLL_MS * 5);
    expect(t.spar).toHaveLength(1);                  // inte om och om igen
    expect(t.fart.find((f) => f.h === 'plats')?.d?.utfall).toBe('ingen-sparad');
  });

  it('en flytt som fortfarande pågår (rör sig mellan avläsningarna) sparas inte förrän den står still', async () => {
    const t = bygg({ x: 100, y: 100 }, 'lyder', null);
    t.m.start(); await vanta(PLATS_KONTROLL_MS + 100);
    for (const x of [200, 300, 400, 500]) { t.w.screenX = x; await vanta(PLATS_POLL_MS); }
    expect(t.spar).toEqual([]);
    await vanta(PLATS_POLL_MS); await vanta(PLATS_POLL_MS);
    expect(t.spar).toEqual([{ x: 500, y: 100 }]);
  });

  it('sparad plats och Chrome lyder: fönstret läggs dit, det loggas FUNGERADE och platsen skrivs inte över', async () => {
    const t = bygg({ x: 1214, y: 644 }, 'lyder', { x: 300, y: 200 });
    t.m.start(); await vanta(PLATS_KONTROLL_MS + PLATS_POLL_MS * 4);
    expect(t.w.moveTo).toHaveBeenCalledWith(300, 200);
    expect(t.w.moveTo).toHaveBeenCalledTimes(1);
    expect(t.logg.some((l) => l.includes('FUNGERADE'))).toBe(true);
    expect(t.fart.find((f) => f.h === 'plats')).toMatchObject({ ms: 1, d: { utfall: 'fungerade', gest: 0 } });
    expect(t.spar).toEqual([]);
    t.w.screenX = 600; t.w.screenY = 100; await vanta(PLATS_POLL_MS * 3);     // föraren flyttar igen → ny plats
    expect(t.spar).toEqual([{ x: 600, y: 100 }]);
  });

  it('Chrome ignorerar moveTo: det loggas, Chromes standardplats skriver INTE över förarens sparade plats, ett försök görs vid första trycket och sedan inga fler', async () => {
    const t = bygg({ x: 1214, y: 644 }, 'ignorerar', { x: 300, y: 200 });
    t.m.start(); await vanta(PLATS_KONTROLL_MS + PLATS_POLL_MS * 5);
    expect(t.logg.some((l) => l.includes('IGNORERAS') && l.includes('provar igen vid första trycket'))).toBe(true);
    expect(t.spar).toEqual([]);                                               // aldrig Chromes standard
    expect(t.w.moveTo).toHaveBeenCalledTimes(1);
    t.dok.dispatchEvent(new Event('pointerdown'));                            // första trycket i fönstret
    expect(t.w.moveTo).toHaveBeenCalledTimes(2);
    t.dok.dispatchEvent(new Event('pointerdown')); t.dok.dispatchEvent(new Event('pointerdown'));
    expect(t.w.moveTo).toHaveBeenCalledTimes(2);                              // bara ETT försök med gest
    await vanta(1000);
    expect(t.logg.some((l) => l.includes('med gest') && l.includes('IGNORERAS'))).toBe(true);
    expect(t.fart.filter((f) => f.h === 'plats').map((f) => f.d?.gest)).toEqual([0, 1]);
    expect(t.spar).toEqual([]);
  });

  it('Chrome lyder bara med gest: utan gest ignoreras det, första trycket lägger fönstret på platsen', async () => {
    const t = bygg({ x: 1214, y: 644 }, 'bara-med-gest', { x: 300, y: 200 });
    t.m.start(); await vanta(PLATS_KONTROLL_MS + 100);
    expect(t.w.screenX).toBe(1214);
    t.w.__gest = true; t.dok.dispatchEvent(new Event('pointerdown'));
    await vanta(1000);
    expect([t.w.screenX, t.w.screenY]).toEqual([300, 200]);
    expect(t.logg.some((l) => l.includes('med gest') && l.includes('FUNGERADE'))).toBe(true);
    await vanta(PLATS_POLL_MS * 4);
    expect(t.spar).toEqual([]);                      // vår egen flytt är ingen förarens flytt
  });

  it('moveTo som kastar fångas och loggas, och fönstret öppnas ändå', async () => {
    const t = bygg({ x: 50, y: 50 }, 'kastar', { x: 300, y: 200 });
    expect(() => t.m.start()).not.toThrow();
    await vanta(PLATS_KONTROLL_MS + 100);
    expect(t.logg.some((l) => l.includes('KASTADE NotAllowedError'))).toBe(true);
    expect(t.fart.find((f) => f.h === 'plats')?.d).toMatchObject({ utfall: 'kastade', fel: 'NotAllowedError' });
  });

  it('stängning sparar en flytt som gjordes alldeles före, men aldrig ett tömt fönster (Chrome nollar måtten) eller en orimlig plats', async () => {
    const a = bygg({ x: 100, y: 100 }, 'lyder', null);
    a.m.start(); await vanta(PLATS_KONTROLL_MS + 100);
    a.w.screenX = 640; a.w.screenY = 480; a.m.stopp();
    expect(a.spar).toEqual([{ x: 640, y: 480 }]);

    const b = bygg({ x: 100, y: 100 }, 'lyder', null);
    b.m.start(); await vanta(PLATS_KONTROLL_MS + 100);
    b.w.screenX = 0; b.w.screenY = 0; b.w.innerWidth = 0; b.w.innerHeight = 0; b.m.stopp();
    expect(b.spar).toEqual([]);

    const c = bygg({ x: 100, y: 100 }, 'lyder', null);
    c.m.start(); await vanta(PLATS_KONTROLL_MS + 100);
    c.w.screenX = -32000; c.w.screenY = -32000; c.m.stopp();                  // Windows: minimerat
    await vanta(PLATS_POLL_MS * 4);
    expect(c.spar).toEqual([]);
  });

  it('efter stopp händer inget mer (inga timers, ingen lyssnare)', async () => {
    const t = bygg({ x: 1214, y: 644 }, 'ignorerar', { x: 300, y: 200 });
    t.m.start(); await vanta(PLATS_KONTROLL_MS + 100);
    t.m.stopp();
    t.dok.dispatchEvent(new Event('pointerdown'));
    expect(t.w.moveTo).toHaveBeenCalledTimes(1);
    t.w.screenX = 500; await vanta(PLATS_POLL_MS * 5);
    expect(t.spar).toEqual([]);
  });

  it('egen storleksändring (Stora kartan / Visa karta): en flytt som Chrome gör själv sparas inte som förarens, men en senare flytt av föraren gör det', async () => {
    const t = bygg({ x: 100, y: 80 }, 'lyder', null);
    t.m.start();
    await vanta(PLATS_KONTROLL_MS + 50);
    t.m.egenRorelse(900);
    t.w.screenX = 700; t.w.screenY = 500;                  // Chrome förankrar det krympta fönstret i ett annat hörn
    await vanta(PLATS_POLL_MS * 3);
    expect(t.spar).toEqual([]);                            // inget sparades under vår egen ändring
    t.w.screenX = 130; t.w.screenY = 110;                  // föraren drar fönstret efteråt
    await vanta(PLATS_POLL_MS * 3);
    expect(t.spar).toEqual([{ x: 130, y: 110 }]);
    t.m.stopp();
  });
});

describe('platsen i enhetens minne', () => {
  const minne = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }; };
  it('sparas per maskin, rundas av och läses tillbaka; ett trasigt eller orimligt värde ger ingen plats', () => {
    const m = minne();
    expect(lasPipPlats('R64428', m)).toBeNull();
    sparaPipPlats('R64428', { x: 300.4, y: 199.6 }, m);
    expect(lasPipPlats('R64428', m)).toEqual({ x: 300, y: 200 });
    expect(lasPipPlats('PONS20SDJAA270231', m)).toBeNull();
    sparaPipPlats('R64428', { x: -32000, y: -32000 }, m);                    // minimerat sparas aldrig
    expect(lasPipPlats('R64428', m)).toEqual({ x: 300, y: 200 });
    m.setItem('minikarta_plats_v1:R64428', 'inte json'); expect(lasPipPlats('R64428', m)).toBeNull();
    m.setItem('minikarta_plats_v1:R64428', JSON.stringify({ x: 'a', y: 1 })); expect(lasPipPlats('R64428', m)).toBeNull();
  });
  it('negativa platser (en skärm till vänster om huvudskärmen) är rimliga', () => {
    expect(arRimligPlats({ x: -1500, y: 40 })).toBe(true);
    expect(arRimligPlats({ x: NaN, y: 0 })).toBe(false);
  });
});
