// Minifönstret i RIKTIG Chromium: ett riktigt andra fönster (window.open) som stand-in för Picture-in-Picture-fönstret, en låtsaskarta med en riktig DOM-behållare och riktiga musklick
// (Playwright) i fönstret. Bevisar att (1) dubbeltryck på kartan INTE längre stänger något, (2) knappen flyttar kartans behållare till stora fönstret och krymper minifönstret
// utan att stänga det eller flytta det, (3) samma knapp flyttar tillbaka den, och (4) att stänga fönstret medan kartan ligger i stora fönstret lämnar kartan där den är.
// Vad det INTE bevisar: att Chrome låter ett riktigt PiP-fönster ändra storlek (resizeTo i ett tryck) — det avgörs på H8 och står då i minikartans logg (`Krymp` / `Raden: … KRYMPTE`).
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { hittaChromium } from '../testStod/chromium';

const CHROMIUM = hittaChromium();

declare global { interface Window { __T: any; __f: any; __h: any; __pkLogg: string[]; __fart: any[]; __stangd: string[]; __byte: boolean[]; __flaggor: boolean[]; __resize: number; __karta: any; __pip: any } }

function bunta(): string {
  const mapp = fs.mkdtempSync(path.join(os.tmpdir(), 'pipkarta-'));
  const ingang = path.join(mapp, 'entry.ts');
  fs.writeFileSync(ingang, `export * from ${JSON.stringify(path.join(process.cwd(), 'lib/minikarta/pipKarta'))};`);
  const ut = path.join(mapp, 'lib.js');
  createRequire(import.meta.url)('esbuild').buildSync({ entryPoints: [ingang], bundle: true, format: 'iife', globalName: 'lib', outfile: ut, logLevel: 'error' });
  return ut;
}

async function med(fn: (pg: any, ctx: any) => Promise<void>): Promise<void> {
  const b = await CHROMIUM!.launch({});
  try {
    const ctx = await b.newContext({ viewport: { width: 700, height: 600 } });
    await ctx.route('http://pip.test/**', (r: any) => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><html><body><div id="forald"><div id="kont" style="width:300px;height:200px">karta</div></div></body></html>' }));
    const pg = await ctx.newPage();
    await pg.goto('http://pip.test/');
    await pg.addScriptTag({ path: bunta() });
    await fn(pg, ctx);
  } finally { await b.close(); }
}

const SATT_UPP = `
  window.__pkLogg = []; window.__fart = []; window.__stangd = []; window.__byte = []; window.__flaggor = []; window.__resize = 0;
  const kont = document.getElementById('kont');
  window.__karta = {
    getContainer: () => kont, resize: () => { window.__resize++; }, getPitch: () => 50, setPitch: () => {},
    doubleClickZoom: { isEnabled: () => true, disable: () => {}, enable: () => {} }, on: () => {}, off: () => {},
  };
  window.__f = new lib.MiniFonster({
    karta: () => window.__karta, maskinId: 'TEST', logg: { add: (t) => window.__pkLogg.push(t) }, fartLogg: (h, ms, d) => window.__fart.push({ h, d }),
    paOppnad: (h) => { window.__h = h; const k = h.doc.createElement('button'); k.id = 'knapp'; k.textContent = 'x'; k.style.cssText = 'width:56px;height:48px'; k.onclick = () => window.__f.vaxlaKarta(); h.rad.appendChild(k); },
    paStangd: (o) => window.__stangd.push(o), paKartaByte: (s) => window.__byte.push(s), flaggor: (o) => window.__flaggor.push(o),
    api: () => ({ requestWindow: async () => { window.__pip = window.open('about:blank', 'pip', 'popup,width=360,height=300,left=80,top=60'); return window.__pip; } }),
  });
`;
const vanta = (ms: number) => new Promise((r) => setTimeout(r, ms));
const iPopup = (pg: any) => pg.evaluate(() => document.getElementById('kont')!.ownerDocument === document && !!window.__pip && document.getElementById('kont')!.getRootNode() !== document ? 'ute' : 'host');
const behallare = (pg: any) => pg.evaluate(() => {
  const k = document.getElementById('kont') || window.__pip.document.getElementById('kont');
  return k.ownerDocument === document ? (k.parentNode as HTMLElement).id : 'popup';
});

describe.skipIf(!CHROMIUM)('Minifönstret — knappen Stora kartan / Visa karta (riktig Chromium)', () => {
  it('dubbeltryck på kartan gör ingenting; knappen flyttar kartan hit och krymper fönstret; samma knapp tar tillbaka den', async () => {
    await med(async (pg, ctx) => {
      await pg.evaluate(SATT_UPP);
      expect(await pg.evaluate(() => window.__f.oppna('alltid'))).toBe(true);
      await vanta(1300);
      const popup = ctx.pages().find((p: any) => p !== pg);
      expect(popup).toBeTruthy();
      expect(await behallare(pg)).toBe('popup');                                // kartan ligger i minifönstret

      // 1. Dubbeltryck på själva kartan: fönstret ligger kvar, kartan ligger kvar, ingenting stängdes eller växlades.
      const ytaMitt = await popup.evaluate(() => { const r = document.getElementById('kont')!.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
      await popup.mouse.click(ytaMitt[0], ytaMitt[1]); await popup.mouse.click(ytaMitt[0], ytaMitt[1]);
      await popup.mouse.dblclick(ytaMitt[0], ytaMitt[1]);
      await vanta(300);
      expect(await pg.evaluate(() => window.__pip.closed)).toBe(false);
      expect(await pg.evaluate(() => window.__stangd)).toEqual([]);
      expect(await pg.evaluate(() => window.__byte)).toEqual([]);
      expect(await behallare(pg)).toBe('popup');

      // 2. Knappen: kartan till stora fönstret, minifönstret krymper till raden och ligger kvar på samma plats.
      const fore = await pg.evaluate(() => ({ x: window.__pip.screenX, y: window.__pip.screenY, h: window.__pip.outerHeight, b: window.__pip.outerWidth }));
      await popup.mouse.click(30, 20);                                          // knappen sitter överst i raden
      await vanta(1700);
      expect(await pg.evaluate(() => window.__byte)).toEqual([true]);
      expect(await behallare(pg)).toBe('forald');                               // kartans behållare är tillbaka där sidan hade den
      expect(await pg.evaluate(() => window.__flaggor.slice(-1)[0])).toBe(false);
      expect(await pg.evaluate(() => window.__pip.closed)).toBe(false);
      expect(await pg.evaluate(() => window.__stangd)).toEqual([]);
      const efter = await pg.evaluate(() => ({ x: window.__pip.screenX, y: window.__pip.screenY, h: window.__pip.outerHeight, b: window.__pip.outerWidth }));
      expect(Math.abs(efter.x - fore.x)).toBeLessThanOrEqual(6); expect(Math.abs(efter.y - fore.y)).toBeLessThanOrEqual(6);
      expect(efter.b).toBeLessThan(fore.b - 20);                                // krymper också i BREDD (så smalt Chrome tillåter)
      expect(efter.h).toBeLessThan(fore.h - 20);                                // krympte (yttre höjd: ett popup-fönster i xvfb ändrar inte innerHeight, och Chrome klämmer popup-höjden till minst 100 px)
      expect(await pg.evaluate(() => window.__pkLogg.some((l: string) => l.startsWith('Raden:')))).toBe(true);   // utfallet loggas, hur det än gick
      // Det minsta Chrome gav loggas som siffror (så det går att läsa i fart_logg): begärt 56×48, fått min_b × min_h.
      const krymp = await pg.evaluate(() => window.__fart.find((f: any) => f.h === 'krymp' && f.d.vad === 'stora-karta'));
      expect(krymp.d.bad_b).toBe(56); expect(krymp.d.bad_h).toBe(48);
      expect(typeof krymp.d.min_b).toBe('number'); expect(krymp.d.min_ob).toBe(efter.b);
      // Medan kartan ligger i stora fönstret styr rörelsen ingenting.
      await pg.evaluate(() => { window.__f.paFix(0); window.__f.paFix(30); });
      expect(await behallare(pg)).toBe('forald');

      // 3. Samma knapp tar tillbaka kartan: behållaren i minifönstret igen, fönstret växer.
      await popup.mouse.click(30, 20);
      await vanta(1700);
      expect(await pg.evaluate(() => window.__byte)).toEqual([true, false]);
      expect(await behallare(pg)).toBe('popup');
      expect(await pg.evaluate(() => window.__flaggor.slice(-1)[0])).toBe(true);
      const tillbaka = await pg.evaluate(() => ({ x: window.__pip.screenX, y: window.__pip.screenY, h: window.__pip.outerHeight, b: window.__pip.outerWidth }));
      expect(tillbaka.h).toBeGreaterThan(efter.h + 20);
      expect(Math.abs(tillbaka.b - fore.b)).toBeLessThanOrEqual(6);           // tillbaka till förra storleken: både bredd och höjd
      expect(Math.abs(tillbaka.h - fore.h)).toBeLessThanOrEqual(6);
      expect(Math.abs(tillbaka.x - fore.x)).toBeLessThanOrEqual(6); expect(Math.abs(tillbaka.y - fore.y)).toBeLessThanOrEqual(6);
      expect(await pg.evaluate(() => window.__stangd)).toEqual([]);
      await pg.evaluate(() => window.__f.stang('menyn'));
    });
  }, 40_000);

  it('stängs fönstret medan kartan ligger i stora fönstret blir kartan kvar där och inget flyttas dit igen', async () => {
    await med(async (pg, ctx) => {
      await pg.evaluate(SATT_UPP);
      await pg.evaluate(() => window.__f.oppna('alltid'));
      await vanta(1300);
      const popup = ctx.pages().find((p: any) => p !== pg);
      await popup.mouse.click(30, 20);
      await vanta(1300);
      expect(await behallare(pg)).toBe('forald');
      await pg.evaluate(() => window.__f.stang('menyn'));
      await vanta(300);
      expect(await behallare(pg)).toBe('forald');
      expect(await pg.evaluate(() => window.__stangd)).toEqual(['menyn']);
      expect(await pg.evaluate(() => window.__f.oppen())).toBe(false);
    });
  }, 40_000);
  it('upprepade byten mellan stora och lilla kartan lämnar inga lyssnare, intervall eller observatörer efter sig (H8 2026-12-02: något växte)', async () => {
    await med(async (pg) => {
      await pg.evaluate(SATT_UPP);
      // Räknare i BÅDA fönstren: levande lyssnare (mål × typ × funktion), levande intervall och levande PerformanceObserver. Poppen instrumenteras i samma stund den öppnas.
      await pg.evaluate(() => {
        const T: any = { n: 0, lyss: new Map(), iv: new Set(), obs: new Set(), kartaOn: 0 };
        window.__T = T;
        const instr = (w: any) => {
          const ap = w.EventTarget.prototype, add = ap.addEventListener, rem = ap.removeEventListener;
          ap.addEventListener = function (t: string, f: any, o: any) { if (f) { T.lyss.set(++T.n, [this, t, f]); } return add.call(this, t, f, o); };
          ap.removeEventListener = function (t: string, f: any, o: any) { for (const [id, k] of T.lyss) { if (k[0] === this && k[1] === t && k[2] === f) { T.lyss.delete(id); break; } } return rem.call(this, t, f, o); };
          const si = w.setInterval.bind(w), ci = w.clearInterval.bind(w);
          w.setInterval = (f: any, ms: number, ...a: any[]) => { const id = si(f, ms, ...a); T.iv.add(w.name + ':' + id); return id; };
          w.clearInterval = (id: any) => { T.iv.delete(w.name + ':' + id); return ci(id); };
          const PO = w.PerformanceObserver;
          if (PO) w.PerformanceObserver = class extends PO { constructor(cb: any) { super(cb); T.obs.add(this); } disconnect() { T.obs.delete(this); return super.disconnect(); } };
        };
        instr(window);
        const open = window.open.bind(window);
        window.open = (...a: any[]) => { const p: any = open(...(a as [any, any, any])); try { p.name = 'pip'; instr(p); } catch { /* */ } return p; };
        const k = window.__karta; const on = k.on, off = k.off;
        k.on = (...a: any[]) => { T.kartaOn++; return on(...a); }; k.off = (...a: any[]) => { T.kartaOn--; return off(...a); };
      });
      const mat = () => pg.evaluate(() => { const T = window.__T; return { lyss: T.lyss.size, iv: T.iv.size, obs: T.obs.size, kartaOn: T.kartaOn }; });
      expect(await pg.evaluate(() => window.__f.oppna('alltid'))).toBe(true);
      await vanta(1300);
      const vaxla = async () => { await pg.evaluate(() => window.__f.vaxlaKarta()); await vanta(700); };
      await vaxla(); await vaxla();                                               // uppvärmning: stora → liten, så läget är "kartan i mini" igen
      const bas = await mat();
      expect(bas.lyss).toBeGreaterThan(0);                                        // kontrollen: räknarna ser något (annars mäter testet ingenting)
      for (let i = 0; i < 12; i++) await vaxla();                                 // 6 hela varv stora ↔ liten
      const slut = await mat();
      expect(slut).toEqual(bas);                                                  // konstant — växer det finns en läcka
      await pg.evaluate(() => window.__f.stang('menyn'));
      await vanta(400);
      const stangd = await mat();
      expect(stangd.iv).toBeLessThan(bas.iv);                                     // stängning städar: färre intervall än när fönstret var öppet
      expect(stangd.obs).toBe(0);
    });
  }, 90_000);
});
