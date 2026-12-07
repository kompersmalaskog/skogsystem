// Minutraden (H8-mätningen 2026-12-02) i RIKTIG Chromium: ett riktigt andra fönster som stand-in för Picture-in-Picture, en låtsaskarta med riktig DOM-behållare,
// riktiga PerformanceObserver (Long Animation Frames, resource timing) och riktig `performance.memory`. Bevisar att raden bär uppdelningen (kartbilder huvud/mini, React,
// fixar in/sida/behandlade, hämtningar, tid per del, LoAF med skript, växer-räknare) — och att mätningen är av innan fönstret öppnats och av igen när det stängts.
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { hittaChromium } from '../testStod/chromium';

const CHROMIUM = hittaChromium();

function bunta(): string {
  const mapp = fs.mkdtempSync(path.join(os.tmpdir(), 'minutrad-'));
  const ingang = path.join(mapp, 'entry.ts');
  const r = (p: string) => JSON.stringify(path.join(process.cwd(), p));
  fs.writeFileSync(ingang, `export * from ${r('lib/minikarta/pipKarta')}; export * from ${r('lib/fart/matt')}; export * from ${r('lib/fart/mattVaxer')};`);
  const ut = path.join(mapp, 'lib.js');
  createRequire(import.meta.url)('esbuild').buildSync({ entryPoints: [ingang], bundle: true, format: 'iife', globalName: 'lib', outfile: ut, logLevel: 'error' });
  return ut;
}

async function med(fn: (pg: any) => Promise<void>): Promise<void> {
  const b = await CHROMIUM!.launch({});
  try {
    const ctx = await b.newContext({ viewport: { width: 700, height: 600 } });
    await ctx.route('http://pip.test/**', (r: any) => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><html><body><div id="forald"><div id="kont" style="width:300px;height:200px"></div></div></body></html>' }));
    const pg = await ctx.newPage();
    await pg.goto('http://pip.test/');
    await pg.addScriptTag({ path: bunta() });
    await fn(pg);
  } finally { await b.close(); }
}

const SATT_UPP = `
  window.__fart = []; window.__lyss = {};
  const kont = document.getElementById('kont');
  const linje = (n) => ({ type: 'Feature', geometry: { type: 'LineString', coordinates: Array.from({ length: n }, (_, i) => [i, i]) }, properties: {} });
  window.__karta = {
    getContainer: () => kont, resize: () => {}, getPitch: () => 50, setPitch: () => {},
    doubleClickZoom: { isEnabled: () => true, disable: () => {}, enable: () => {} },
    on: (t, f) => { (window.__lyss[t] = window.__lyss[t] || []).push(f); }, off: (t, f) => { window.__lyss[t] = (window.__lyss[t] || []).filter((x) => x !== f); },
    style: { _order: new Array(300).fill('l'), tileManagers: {
      'hyttspar-egen-source': { getSource: () => ({ _data: { geojson: { type: 'FeatureCollection', features: Array.from({ length: 3000 }, () => linje(2)) } } }) },
      'markers-source': { getSource: () => ({ _data: { geojson: { type: 'FeatureCollection', features: Array.from({ length: 3000 }, () => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [1, 2] }, properties: {} })) } } }) },
    } },
  };
  window.__fire = (t) => (window.__lyss[t] || []).slice().forEach((f) => f());
  window.__f = new lib.MiniFonster({
    karta: () => window.__karta, maskinId: 'TEST', logg: { add: () => {} }, fartLogg: (h, ms, d) => window.__fart.push({ h, ms, d }),
    paOppnad: () => {}, paStangd: () => {}, paKartaByte: () => {}, flaggor: () => {},
    api: () => ({ requestWindow: async () => window.open('about:blank', 'pip', 'popup,width=360,height=300,left=80,top=60') }),
  });
`;
const vanta = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROMIUM)('Minutraden — uppdelningen av vad som tog tiden (riktig Chromium)', () => {
  it('bär kartbilder huvud/mini, React, fixar in/sida/behandlade, hämtningar, tid per del, LoAF-skript och växer-räknare; nollas per minut; av före öppning och efter stängning', async () => {
    await med(async (pg) => {
      await pg.evaluate(SATT_UPP);
      // Före öppningen är mätningen av: inget räknas.
      await pg.evaluate(`lib.rakna('react', 99); lib.tidKlar('larm', 99);`);
      expect(await pg.evaluate(() => (window as any).lib.mattPa())).toBe(false);

      expect(await pg.evaluate(`window.__f.oppna('alltid')`)).toBe(true);
      expect(await pg.evaluate(() => (window as any).lib.mattPa())).toBe(true);
      await vanta(400);
      await pg.evaluate(`
        lib.registreraVaxer('spar_pkt', () => 1234);
        lib.registreraVaxerGrupp('karta', () => lib.kartaStorlek(window.__karta));
        lib.rakna('react', 7); lib.rakna('fixIn', 5); lib.rakna('fixSida', 4); lib.rakna('fixTagen', 2); lib.rakna('fixSlappt', 1); lib.rakna('fixDubblett', 1); lib.rakna('foljAnimation', 3); lib.tidKlar('larm', 12); lib.tidKlar('larm', 20);
        for (let i = 0; i < 3; i++) window.__fire('render');            // kartan ligger i minifönstret
        window.__fire('styledata');
        window.__f.vaxlaKarta();                                         // → stora fönstret
        for (let i = 0; i < 2; i++) window.__fire('render');
        for (let i = 0; i < 4; i++) window.__f.paFix(null);
      `);
      // Riktiga anrop (resource timing, passivt): två databasanrop (tabell + rpc), ett eget /api-anrop; kartruta och sidans egen fil räknas inte.
      await pg.evaluate(`Promise.all([fetch('/rest/v1/objekt?select=*'), fetch('/rest/v1/rpc/maskin_senaste_position', { method: 'POST' }), fetch('/api/lon/arbetstid'), fetch('/api/forarkarta?layer=ortofoto&z=16&x=1&y=2'), fetch('/_next/static/chunks/a.js')])`);
      await vanta(600);
      // En lång bildruta (150 ms skript i en bildrutecallback) → Long Animation Frame med skriptattribution.
      await pg.evaluate(`new Promise((r) => requestAnimationFrame(() => { const t = performance.now(); while (performance.now() - t < 150) {} r(); }))`);
      await vanta(500);

      const kostnad: number = await pg.evaluate(`(async () => { const t = performance.now(); await window.__f.minutNu(); return performance.now() - t; })()`);
      const rad = await pg.evaluate(`window.__fart.filter((x) => x.h === 'minut').pop()`);
      const d = rad.d;
      console.log(`minutRad: ${kostnad.toFixed(1)} ms · ${JSON.stringify(d)}`);

      expect(rad).toBeTruthy();
      expect(d).toMatchObject({ kartaMini: 3, kartaHuvud: 2, styledata: 1, react: 7, fixIn: 5, fixSida: 4, fixTagen: 2, fixSlappt: 1, fixDubblett: 1, foljAnimation: 3, fixar: 4, hamtDb: 2, hamtApi: 1, hamtOvr: 0, hamtLagring: 0, v_spar_pkt: 1234, v_karta_kallor: 2, v_karta_features: 6000, v_karta_punkter: 9000, v_karta_lager: 300 });
      expect(rad.ms).toBe(5);                                           // kolumnen ms = alla kartbilder, som förut
      expect(d.tid).toContain('larm 32ms×2 (max 20)');
      expect(d.tidSumma).toBeGreaterThanOrEqual(32);
      expect(typeof d.v_heapMb).toBe('number'); expect(d.v_domHuvud).toBeGreaterThan(0); expect(d.v_domPip).toBeGreaterThan(0);
      expect(d.loafStod).toBe(1);
      expect(d.loaf).toBeGreaterThanOrEqual(1);
      expect(d.loafMax).toBeGreaterThanOrEqual(100);
      expect(String(d.loaf1)).toContain('@');
      expect(kostnad).toBeLessThan(150);                                // en rad per minut är billig, också med 6 000 features i kartan

      // Nästa minut börjar från noll, men storlekarna läses igen.
      await pg.evaluate(`window.__f.minutNu()`);
      const d2 = (await pg.evaluate(`window.__fart.filter((x) => x.h === 'minut').pop()`)).d;
      expect(d2).toMatchObject({ kartaMini: 0, kartaHuvud: 0, react: 0, fixIn: 0, fixar: 0, hamtDb: 0, v_spar_pkt: 1234 });

      // Efter stängning är mätningen av igen och ingenting ligger kvar.
      await pg.evaluate(`window.__f.stang('menyn')`);
      expect(await pg.evaluate(() => (window as any).lib.mattPa())).toBe(false);
      await pg.evaluate(`lib.rakna('react', 5)`);
      expect(await pg.evaluate(`lib.taMinut().then((m) => JSON.stringify(m.n))`)).toBe('{}');
    });
  }, 60_000);
});
