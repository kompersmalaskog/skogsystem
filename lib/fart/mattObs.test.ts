import { afterEach, describe, expect, it, vi } from 'vitest';
import { LoafSamlare, skriptNamn, startaHamtningsRaknare } from './mattObs';
import { sattMatt, taMinut } from './matt';

afterEach(() => { sattMatt(false); vi.unstubAllGlobals(); });

describe('skriptNamn — fil, funktion och position kortade till en rad', () => {
  it('funktion@fil:position, utan frågedel och med högst 34 tecken av filnamnet', () => {
    expect(skriptNamn({ sourceURL: 'https://skogsystem.vercel.app/_next/static/chunks/app/planering/page-ab12cd34.js?x=1', sourceFunctionName: 'syncMarkersToMapLibre', sourceCharPosition: 48213 })).toBe('syncMarkersToMapLibre@page-ab12cd34.js:48213');
  });
  it('utan funktionsnamn: händelselyssnare eller anropstypen', () => {
    expect(skriptNamn({ sourceURL: 'https://x/a.js', invokerType: 'event-listener', invoker: 'IMG#kart.onload' })).toBe('on:IMG#kart.onload@a.js');
    expect(skriptNamn({ sourceURL: 'https://x/a.js', invokerType: 'user-callback' })).toBe('user-callback@a.js');
    expect(skriptNamn({})).toBe('?@');
  });
});

describe('LoafSamlare', () => {
  const entry = (duration: number, scripts: Array<{ duration: number; fn: string; pos?: number }>, extra: object = {}) => ({
    duration, startTime: 1000, blockingDuration: duration - 50, ...extra,
    scripts: scripts.map((s) => ({ duration: s.duration, sourceURL: 'https://x/page.js', sourceFunctionName: s.fn, sourceCharPosition: s.pos ?? 0 })),
  });

  it('summerar antal, tid, blockering, skripttid, och de tre skript som tog mest', () => {
    const l = new LoafSamlare();
    l.mata(entry(300, [{ duration: 200, fn: 'larm' }, { duration: 40, fn: 'spar' }]));
    l.mata(entry(120, [{ duration: 90, fn: 'larm' }, { duration: 10, fn: 'liten' }, { duration: 15, fn: 'tre' }]));
    l.mata(entry(80, [{ duration: 5, fn: 'fyra' }]));
    const m = l.taMinut();
    expect(m).toMatchObject({ n: 3, ms: 500, blockMs: 250 + 70 + 30, skriptMs: 360, maxMs: 300 });
    expect(m.topp).toEqual(['larm@page.js:0 290ms×2', 'spar@page.js:0 40ms×1', 'tre@page.js:0 15ms×1']);
  });

  it('stil/layout-tid räknas från styleAndLayoutStart till slutet av ramen', () => {
    const l = new LoafSamlare();
    l.mata({ duration: 200, startTime: 1000, styleAndLayoutStart: 1150, scripts: [] });
    expect(l.taMinut().stilMs).toBe(50);
  });

  it('nollas vid varje minut', () => {
    const l = new LoafSamlare();
    l.mata(entry(100, [{ duration: 60, fn: 'x' }]));
    l.taMinut();
    expect(l.taMinut()).toEqual({ n: 0, ms: 0, blockMs: 0, skriptMs: 0, stilMs: 0, maxMs: 0, topp: [] });
  });

  it('minnet begränsas av antalet olika skript (120), inte av tiden', () => {
    const l = new LoafSamlare();
    for (let i = 0; i < 1000; i++) l.mata(entry(60, [{ duration: 1, fn: 'f' + i }]));
    const m = l.taMinut(500);
    expect(m.topp.length).toBe(120);
    expect(m.n).toBe(1000);
  });

  it('webbläsare utan LoAF: start() ger false och ingenting kastas', () => {
    vi.stubGlobal('PerformanceObserver', class { static supportedEntryTypes = ['longtask']; observe() {} disconnect() {} });
    expect(new LoafSamlare().start()).toBe(false);
  });

  it('webbläsare med LoAF: observatören matar samlaren', () => {
    let cb: (l: { getEntries: () => unknown[] }) => void = () => {};
    vi.stubGlobal('PerformanceObserver', class { static supportedEntryTypes = ['long-animation-frame']; constructor(f: typeof cb) { cb = f; } observe() {} disconnect() {} });
    const l = new LoafSamlare();
    expect(l.start()).toBe(true);
    cb({ getEntries: () => [entry(100, [{ duration: 60, fn: 'x' }])] });
    expect(l.taMinut().n).toBe(1);
    l.stop();
  });
});

describe('startaHamtningsRaknare — passiv räkning av databas-/serveranrop', () => {
  it('db och rpc → hamtDb, /api → hamtApi, lagring → hamtLagring, annat → hamtOvr; kartrutor, egna filer och mätningens egen tabell räknas inte', async () => {
    let cb: (l: { getEntries: () => unknown[] }) => void = () => {};
    vi.stubGlobal('PerformanceObserver', class { constructor(f: typeof cb) { cb = f; } observe() {} disconnect() {} });
    sattMatt(true);
    const stopp = startaHamtningsRaknare('https://app.test');
    const r = (name: string, initiatorType = 'fetch') => ({ name, initiatorType });
    cb({ getEntries: () => [
      r('https://x.supabase.co/rest/v1/objekt?select=*'), r('https://x.supabase.co/rest/v1/rpc/maskin_senaste_position'), r('https://x.supabase.co/rest/v1/fart_logg'),
      r('https://app.test/api/lon/arbetstid'), r('https://x.supabase.co/storage/v1/object/foto'), r('https://api.smhi.se/x'),
      r('https://app.test/_next/static/chunks/a.js'), r('https://app.test/api/forarkarta?layer=ortofoto&z=16&x=1&y=2'), r('https://x.supabase.co/rest/v1/objekt', 'img'),
    ] });
    const m = await taMinut();
    expect(m.n).toEqual({ hamtDb: 2, hamtApi: 1, hamtLagring: 1, hamtOvr: 1 });
    stopp();
  });

  it('ingen PerformanceObserver: ger en städfunktion som inte gör något', () => {
    vi.stubGlobal('PerformanceObserver', undefined);
    expect(() => startaHamtningsRaknare('https://app.test')()).not.toThrow();
  });
});
