import { describe, expect, it } from 'vitest';
import { PULS_HALV_M, PULS_MAX_MS, PULS_OM_MS, PULS_PERIOD_MS, PULS_YTTERLAGEN, andasNu, markeraAndats, pulsData, pulsFas, pulsGeometri, pulsLagerSpecar, pulsLeg, pulsPaint } from './pulsKarta';
import { PulsDrivning } from './pulsDrivning';
import { afterEach, beforeEach, vi } from 'vitest';
import { avstandPunktM } from './geo';

const O = { lat: 56.5, lon: 14.7 };
const M_LAT = 1 / 111320, M_LON = 1 / (111320 * Math.cos(56.5 * Math.PI / 180));
const c = (ost: number, nord: number): [number, number] => [O.lon + ost * M_LON, O.lat + nord * M_LAT];

describe('pulsGeometri', () => {
  it('en linje pulserar bara sträckan närmast maskinen (~40 m åt varje håll), inte hela linjen', () => {
    const g = pulsGeometri({ type: 'LineString', coordinates: [c(-300, 15), c(300, 15)] }, O)!;
    expect(g.type).toBe('LineString');
    const k = g.coordinates as [number, number][];
    const m = (a: [number, number], b: [number, number]) => avstandPunktM({ lat: a[1], lon: a[0] }, { lat: b[1], lon: b[0] });
    let l = 0; for (let i = 0; i < k.length - 1; i++) l += m(k[i], k[i + 1]);
    expect(l).toBeCloseTo(2 * PULS_HALV_M, 0);
  });
  it('MultiLineString: den del som ligger närmast pulserar', () => {
    const g = pulsGeometri({ type: 'MultiLineString', coordinates: [[c(-500, 300), c(500, 300)], [c(-100, 10), c(100, 10)]] }, O)!;
    const k = g.coordinates as [number, number][];
    expect(Math.max(...k.map((q) => Math.abs((q[1] - O.lat) / M_LAT)))).toBeLessThan(15);   // den nära (10 m), inte den på 300 m
  });
  it('en symbol och en yta pulserar helt (orörda)', () => {
    const punkt = { type: 'Point' as const, coordinates: c(5, 5) };
    const yta = { type: 'Polygon' as const, coordinates: [[c(0, 0), c(10, 0), c(10, 10), c(0, 0)]] };
    expect(pulsGeometri(punkt, O)).toBe(punkt);
    expect(pulsGeometri(yta, O)).toBe(yta);
    expect(pulsGeometri(null, O)).toBeNull();
  });
});

describe('pulsData och pulsens lager', () => {
  it('bara det STORA larmets objekt, i dess gruppfärg; ingen puls = tom samling', () => {
    const d = pulsData({ id: 'k1', farg: '#FF453A', geometri: { type: 'Point', coordinates: c(5, 5) } }, O);
    expect(d.features).toHaveLength(1);
    expect(d.features[0].properties).toEqual({ id: 'k1', farg: '#FF453A' });
    expect(pulsData(null, O).features).toEqual([]);
    // Utan position: en linje kan inte klippas till sträckan närmast maskinen (ingen puls), men en yta/punkt pulserar helt (ⓘ-listans "flyg till ytan" utan GPS).
    expect(pulsData({ id: 'x', farg: '#fff', geometri: { type: 'LineString', coordinates: [c(0, 0), c(10, 0)] } }, null).features).toEqual([]);
    expect(pulsData({ id: 'x', farg: '#fff', geometri: { type: 'Point', coordinates: c(0, 0) } }, null).features).toHaveLength(1);
    expect(pulsData({ id: 'y', farg: '#fff', geometri: { type: 'Polygon', coordinates: [[c(0, 0), c(10, 0), c(10, 10), c(0, 0)]] } }, null).features).toHaveLength(1);
  });
  it('lagren har prefixet larm- (körvyns lager-whitelist) och färgen kommer ur featuren, aldrig en egen', () => {
    for (const l of pulsLagerSpecar()) {
      expect(l.id.startsWith('larm-')).toBe(true);
      expect(JSON.stringify(l.paint)).toContain("'farg'".replace(/'/g, '"'));
    }
  });
});

describe('pulsFas och pulsPaint — mjuk andning', () => {
  it('0 → 1 → 0 över en period, mjukt (cosinus)', () => {
    expect(pulsFas(0)).toBeCloseTo(0);
    expect(pulsFas(PULS_PERIOD_MS / 2)).toBeCloseTo(1);
    expect(pulsFas(PULS_PERIOD_MS)).toBeCloseTo(0);
    expect(pulsFas(PULS_PERIOD_MS / 4)).toBeCloseTo(0.5);
  });
  it('minskad rörelse: stilla på mitten', () => expect(pulsFas(12345, true)).toBe(0.5));
  it('paint växer med fasen: opacitet och storlek', () => {
    const a = pulsPaint(0), b = pulsPaint(1);
    expect(b['larm-puls-glod']['line-opacity']).toBeGreaterThan(a['larm-puls-glod']['line-opacity']);
    expect(b['larm-puls-punkt']['circle-radius']).toBeGreaterThan(a['larm-puls-punkt']['circle-radius']);
    expect(Object.keys(a).sort()).toEqual(pulsLagerSpecar().map((l) => l.id).sort());
  });
});

describe('andningen utan klocka (pulsLeg, PulsDrivning)', () => {
  it('pulsPaint: samma ytterlägen som förut (fas 0 och 1) och en mjuk mitt', () => {
    expect(pulsPaint(0)).toEqual({ 'larm-puls-fill': { 'fill-opacity': 0.06 }, 'larm-puls-glod': { 'line-width': 10, 'line-opacity': 0.2 }, 'larm-puls-punkt': { 'circle-radius': 26, 'circle-opacity': 0.12 } });
    expect(pulsPaint(1)).toEqual({ 'larm-puls-fill': { 'fill-opacity': 0.28 }, 'larm-puls-glod': { 'line-width': 22, 'line-opacity': 0.6 }, 'larm-puls-punkt': { 'circle-radius': 44, 'circle-opacity': 0.4 } });
    expect(pulsPaint(0.5)['larm-puls-glod']['line-width']).toBe(16);
  });
  it('pulsLeg: första halvan av perioden på väg upp (mot 1), andra på väg ner (mot 0), alltid tills nästa ytterläge', () => {
    expect(pulsLeg(0)).toEqual({ mot: 1, ms: PULS_PERIOD_MS / 2 });
    expect(pulsLeg(300)).toEqual({ mot: 1, ms: PULS_PERIOD_MS / 2 - 300 });
    expect(pulsLeg(PULS_PERIOD_MS / 2)).toEqual({ mot: 0, ms: PULS_PERIOD_MS / 2 });
    expect(pulsLeg(PULS_PERIOD_MS - 100)).toEqual({ mot: 0, ms: 100 });
    expect(pulsLeg(PULS_PERIOD_MS * 7 + 400)).toEqual({ mot: 1, ms: PULS_PERIOD_MS / 2 - 400 });
    // samma håll som pulsFas: stigande där fasen stiger
    for (const t of [10, 400, 790, 810, 1200, 1590]) { const nu = pulsFas(t), strax = pulsFas(t + 5); expect(strax > nu).toBe(pulsLeg(t).mot === 1); }
  });
  describe('PulsDrivning', () => {
    beforeEach(() => { vi.useFakeTimers(); });
    afterEach(() => { vi.useRealTimers(); });
    const lagerIds = Object.keys(PULS_YTTERLAGEN);
    function karta(saknas: string[] = []) {
      const skrivningar: Array<{ lager: string; egenskap: string; varde: any }> = [];
      return { skrivningar, k: { getLayer: (id: string) => (saknas.includes(id) ? undefined : {}), setPaintProperty: (lager: string, egenskap: string, varde: any) => { skrivningar.push({ lager, egenskap, varde }); } } };
    }
    it('två skrivningsomgångar per period — inte en klocka som skriver var 100 ms', () => {
      const { k, skrivningar } = karta();
      const d = new PulsDrivning(k, () => Date.now());
      vi.setSystemTime(0);
      d.start();
      const efterStart = skrivningar.length;
      expect(efterStart).toBeGreaterThan(0);
      vi.advanceTimersByTime(PULS_PERIOD_MS * 10);   // tio hela perioder
      const omgangar = (skrivningar.length - efterStart) / efterStart;
      expect(omgangar).toBeGreaterThanOrEqual(19);   // 2 per period (± en)
      expect(omgangar).toBeLessThanOrEqual(21);
      // gamla klockan: 5 egenskaper var 100 ms = 160 skrivningar per period; nu 10 egenskaper-skrivningar × 2 (värde + övergång) × 2 omgångar
      expect(skrivningar.length / 10).toBeLessThan(45);
      d.stop();
    });
    it('varje omgång sätter ytterläget (hi/lo) som mål med en övergång som varar tills dess', () => {
      const { k, skrivningar } = karta();
      vi.setSystemTime(300);
      const d = new PulsDrivning(k, () => Date.now());
      d.start();
      const upp = skrivningar.find((s) => s.lager === 'larm-puls-glod' && s.egenskap === 'line-width')!;
      expect(upp.varde).toBe(22);   // t=300 → på väg upp
      const ovg = skrivningar.find((s) => s.lager === 'larm-puls-glod' && s.egenskap === 'line-width-transition')!;
      expect(ovg.varde).toEqual({ duration: PULS_PERIOD_MS / 2 - 300, delay: 0 });
      skrivningar.length = 0;
      vi.advanceTimersByTime(PULS_PERIOD_MS / 2 - 300 + 1);
      expect(skrivningar.find((s) => s.lager === 'larm-puls-glod' && s.egenskap === 'line-width')!.varde).toBe(10);   // nästa omgång: ner
      d.stop();
    });
    it('stop avbryter timern och sätter tillbaka kartans förvalda övergång (300 ms) på alla egenskaper', () => {
      const { k, skrivningar } = karta();
      const d = new PulsDrivning(k, () => Date.now());
      d.start(); skrivningar.length = 0;
      d.stop();
      const ovg = skrivningar.filter((s) => s.egenskap.endsWith('-transition'));
      expect(ovg.length).toBe(5);
      for (const s of ovg) expect(s.varde).toEqual({ duration: 300, delay: 0 });
      skrivningar.length = 0;
      vi.advanceTimersByTime(PULS_PERIOD_MS * 3);
      expect(skrivningar.length).toBe(0);
    });
    it('med maxMs andas den högst så länge (till nästa ytterläge), sätter sedan mitten med kartans förvalda övergång och skriver aldrig mer', () => {
      const { k, skrivningar } = karta();
      vi.setSystemTime(0);
      const slut: Array<[number, string]> = []; let start = 0;
      const d = new PulsDrivning(k, () => Date.now(), { maxMs: PULS_MAX_MS, vidStart: () => { start++; }, vidKlar: (ms, orsak) => slut.push([ms, orsak]) });
      d.start();
      expect(start).toBe(1);
      vi.advanceTimersByTime(PULS_MAX_MS - 1);
      expect(slut).toEqual([]);
      vi.advanceTimersByTime(PULS_PERIOD_MS);   // nästa ytterläge ligger högst en halvperiod bort
      expect(slut.length).toBe(1);
      expect(slut[0][1]).toBe('tid');
      expect(slut[0][0]).toBeGreaterThanOrEqual(PULS_MAX_MS);
      expect(slut[0][0]).toBeLessThanOrEqual(PULS_MAX_MS + PULS_PERIOD_MS / 2);
      const glod = skrivningar.filter((s) => s.lager === 'larm-puls-glod');
      const sist = (egenskap: string) => [...glod].reverse().find((s) => s.egenskap === egenskap)!.varde;
      expect(sist('line-width')).toBe((10 + 22) / 2);
      expect(sist('line-opacity')).toBeCloseTo((0.2 + 0.6) / 2, 10);
      expect(sist('line-width-transition')).toEqual({ duration: 300, delay: 0 });
      const n = skrivningar.length;
      vi.advanceTimersByTime(PULS_PERIOD_MS * 20);
      expect(skrivningar.length, 'efter tiden: ingen timer, ingen skrivning, ingen övergång som kan hålla kartan vaken').toBe(n);
      d.stop();   // stopp efter att den redan slutat meddelar inte "klar" en andra gång
      expect(slut.length).toBe(1);
    });
    it('stop medan den andas meddelar hur länge den andades (orsak stopp)', () => {
      const { k } = karta();
      vi.setSystemTime(0);
      const slut: Array<[number, string]> = [];
      const d = new PulsDrivning(k, () => Date.now(), { maxMs: PULS_MAX_MS, vidKlar: (ms, orsak) => slut.push([ms, orsak]) });
      d.start();
      vi.advanceTimersByTime(2000);
      d.stop();
      expect(slut).toEqual([[2000, 'stopp']]);
      d.stop();
      expect(slut.length).toBe(1);
    });
    it('utan maxMs andas den tills stop (som före 2026-12-15) — den gamla klockan är kvar för dem som vill ha den', () => {
      const { k, skrivningar } = karta();
      vi.setSystemTime(0);
      const d = new PulsDrivning(k, () => Date.now());
      d.start();
      vi.advanceTimersByTime(PULS_PERIOD_MS * 30);
      const n = skrivningar.length;
      vi.advanceTimersByTime(PULS_PERIOD_MS * 2);
      expect(skrivningar.length).toBeGreaterThan(n);
      d.stop();
    });
    it('lager som inte finns hoppas över och start två gånger startar inte två klockor', () => {
      const { k, skrivningar } = karta(['larm-puls-fill', 'larm-puls-punkt']);
      vi.setSystemTime(0);   // nästa omgång räknas ur klockan: utan fast tid kan två hinna gå i fönstret
      const d = new PulsDrivning(k, () => Date.now());
      d.start(); d.start();
      expect(new Set(skrivningar.map((s) => s.lager))).toEqual(new Set(['larm-puls-glod']));
      const n = skrivningar.length;
      vi.advanceTimersByTime(PULS_PERIOD_MS / 2 + 1);
      expect(skrivningar.length).toBe(n * 2);   // en omgång till, inte två
      d.stop();
      void lagerIds;
    });
  });
});

describe('andasNu / markeraAndats — samma objekt blinkar inte om och om igen', () => {
  it('första gången och efter PULS_OM_MS: ja; däremellan nej; en andning kortare än PULS_SEDD_MS räknas inte (Reacts dubbelkörning)', () => {
    const minne = new Map<string, number>();
    expect(andasNu(minne, 'a', 1000)).toBe(true);
    markeraAndats(minne, 'a', 1010, 10);
    expect(andasNu(minne, 'a', 1020)).toBe(true);
    markeraAndats(minne, 'a', 6500, 6400);
    expect(andasNu(minne, 'a', 6600)).toBe(false);
    expect(andasNu(minne, 'a', 6500 + PULS_OM_MS - 1)).toBe(false);
    expect(andasNu(minne, 'a', 6500 + PULS_OM_MS)).toBe(true);
    expect(andasNu(minne, 'b', 6600)).toBe(true);
  });
});

