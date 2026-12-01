// Platsminnet i RIKTIG Chromium: ett riktigt andra fönster (window.open) som stand-in för PiP-fönstret, riktiga timers och ett riktigt tryck (musklick via Playwright) i fönstret.
// Bevisar kodvägen: fönstret läggs på sparad plats, en flytt av föraren lär in en ny, Chromes standardplats skriver aldrig över, och trycket i fönstret ger ett andra försök.
// Vad det INTE bevisar: att Chrome 158 på maskinen låter en webbsida flytta ett PICTURE-IN-PICTURE-fönster. Ett vanligt popup-fönster lyder moveTo; i Chromium 153 under xvfb
// lydde PiP-fönstret INTE (varken med eller utan gest) — det avgörs på H8 och står då i minikartans logg (`Plats …: FUNGERADE/IGNORERAS`).
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { hittaChromium } from '../testStod/chromium';

const CHROMIUM = hittaChromium();

// Fälten som sidan i webbläsaren lägger på window (OPPNA nedan).
declare global { interface Window { __w: any; __logg: any; __spar: any; __moveToAnrop: any; __minne: any; __gest: any } }

function bunta(): string {
  const mapp = fs.mkdtempSync(path.join(os.tmpdir(), 'plats-'));
  const ingang = path.join(mapp, 'entry.ts');
  fs.writeFileSync(ingang, `export * from ${JSON.stringify(path.join(process.cwd(), 'lib/minikarta/plats'))};`);
  const ut = path.join(mapp, 'lib.js');
  createRequire(import.meta.url)('esbuild').buildSync({ entryPoints: [ingang], bundle: true, format: 'iife', globalName: 'lib', outfile: ut, logLevel: 'error' });
  return ut;
}

async function med(fn: (pg: any, ctx: any) => Promise<void>): Promise<void> {
  const b = await CHROMIUM!.launch({});
  try {
    const ctx = await b.newContext({ viewport: { width: 700, height: 600 } });
    await ctx.route('http://plats.test/**', (r: any) => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><html><body>sida</body></html>' }));
    const pg = await ctx.newPage();
    await pg.goto('http://plats.test/');
    await pg.addScriptTag({ path: bunta() });
    await fn(pg, ctx);
  } finally { await b.close(); }
}

// Fönstret öppnas på (80,60); `ignorera` gör att moveTo är en no-op tills `window.__gest` sätts (så en Chrome som bara lyder med gest går att efterlikna).
const OPPNA = `
  window.__spar = []; window.__logg = []; window.__fart = [];
  window.__w = window.open('about:blank', 'pip', 'popup,width=360,height=300,left=80,top=60');
  const pip = window.__w;
  const lagrad = window.__sparad;
  window.__fonster = new Proxy(pip, {
    get(m, k) {
      if (k === 'moveTo') return (x, y) => { window.__moveToAnrop.push([x, y]); if (!window.__ignorera || window.__gest) m.moveTo(x, y); };
      if (k === 'document') return m.document;
      const v = m[k]; return typeof v === 'function' ? v.bind(m) : v;
    },
  });
  window.__moveToAnrop = [];
  window.__minne = new lib.PlatsMinne(window.__fonster, {
    las: () => lagrad, spara: (p) => window.__spar.push(p), logg: (t) => window.__logg.push(t), fart: (h, ms, d) => window.__fart.push({ h, ms, d }),
  });
  window.__minne.start();
`;
const vanta = (ms: number) => new Promise((r) => setTimeout(r, ms));
const plats = (pg: any) => pg.evaluate(() => [window.__w.screenX, window.__w.screenY]);

describe.skipIf(!CHROMIUM)('Platsminnet — riktig Chromium (fönster, timers, tryck)', () => {
  it('sparad plats: fönstret läggs dit, FUNGERADE loggas, och en flytt av föraren sparas som ny plats', async () => {
    await med(async (pg) => {
      await pg.evaluate(`window.__sparad = { x: 400, y: 220 }; window.__ignorera = false;`);
      await pg.evaluate(OPPNA);
      await vanta(1700);
      const [x, y] = await plats(pg);
      expect(Math.abs(x - 400)).toBeLessThanOrEqual(12); expect(Math.abs(y - 220)).toBeLessThanOrEqual(12);
      expect(await pg.evaluate(() => window.__logg.some((l: string) => l.includes('FUNGERADE')))).toBe(true);
      expect(await pg.evaluate(() => window.__spar)).toEqual([]);            // vår egen flytt sparas inte som förarens
      await pg.evaluate(() => window.__w.moveTo(120, 90));                    // föraren drar fönstret
      await vanta(3200);
      const spar = await pg.evaluate(() => window.__spar);
      expect(spar).toHaveLength(1);
      expect(Math.abs(spar[0].x - 120)).toBeLessThanOrEqual(12); expect(Math.abs(spar[0].y - 90)).toBeLessThanOrEqual(12);
      await pg.evaluate(() => window.__minne.stopp());
    });
  }, 30_000);

  it('Chrome ignorerar moveTo: Chromes standardplats skriver inte över den sparade, och ETT riktigt tryck i fönstret ger ett andra försök som lyckas', async () => {
    await med(async (pg, ctx) => {
      await pg.evaluate(`window.__sparad = { x: 400, y: 220 }; window.__ignorera = true; window.__gest = false;`);
      await pg.evaluate(OPPNA);
      await vanta(1700);
      expect(await pg.evaluate(() => window.__logg.some((l: string) => l.includes('IGNORERAS')))).toBe(true);
      expect(await pg.evaluate(() => window.__spar)).toEqual([]);
      const [x0] = await plats(pg); expect(Math.abs(x0 - 400)).toBeGreaterThan(50);
      // Ett riktigt tryck i det andra fönstret (Playwright skickar riktiga indatahändelser) — i den här testen är det trycket som "ger gest".
      await pg.evaluate(() => { window.__gest = true; });
      const popup = ctx.pages().find((p: any) => p !== pg);
      expect(popup).toBeTruthy();
      await popup.evaluate(() => { document.body.style.cssText = 'margin:0;width:100vw;height:100vh;background:#444'; });
      await popup.mouse.click(40, 40);
      await vanta(1200);
      const [x1, y1] = await plats(pg);
      expect(Math.abs(x1 - 400)).toBeLessThanOrEqual(12); expect(Math.abs(y1 - 220)).toBeLessThanOrEqual(12);
      expect(await pg.evaluate(() => window.__logg.some((l: string) => l.includes('med gest') && l.includes('FUNGERADE')))).toBe(true);
      expect(await pg.evaluate(() => window.__moveToAnrop.length)).toBe(2);
      await pg.evaluate(() => window.__minne.stopp());
    });
  }, 30_000);
});
