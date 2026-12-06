// @vitest-environment node
// MÄTT I RIKTIG CHROMIUM: egenkontrollens lista som planeringens objektlista. Komponenterna (KartListaRam, ListKarta, ListDelar) buntas med
// esbuild och körs i webbläsaren — ingen kopia av koden. Kartan ritas inte (MapLibre behöver nät och WebGL; next/dynamic är stubbad), en
// ljus bakgrund står för den. Prövar: arket täcker nedre halvan på telefon, panelen står till höger (380 px) från 900 px, hem-glasknappen
// och alla tryckytor är minst 44 px, ingen sidscroll — och med RIKTIGT finger (CDP-touch): ett drag nedåt var som helst på arket sänker det
// till en smal list, ett drag uppåt tar tillbaka det. Hoppas över utan Chromium. LISTKARTA_SKRIV=<mapp> sparar bilderna.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { hittaChromium } from '../../lib/testStod/chromium';

const CHROMIUM = hittaChromium();
const rot = process.cwd();

function bunta(): string {
  const mapp = fs.mkdtempSync(path.join(os.tmpdir(), 'ek-listkarta-'));
  const dyn = path.join(mapp, 'dynamic.tsx');
  fs.writeFileSync(dyn, `export default function dynamic() { return () => null }`);
  const lank = path.join(mapp, 'link.tsx');
  fs.writeFileSync(lank, `import React from 'react'; export default function Link({ href, children, ...r }: any) { return <a href={href} {...r}>{children}</a> }`);
  const ingang = path.join(mapp, 'entry.tsx');
  fs.writeFileSync(ingang, `
    import React from 'react'
    import { createRoot } from 'react-dom/client'
    import { designCss, GLAS_CSS } from ${JSON.stringify(path.join(rot, 'lib/design/tokens'))}
    import KartListaRam from ${JSON.stringify(path.join(rot, 'components/design/KartListaRam'))}
    import ListKarta from ${JSON.stringify(path.join(rot, 'app/egenkontroll/ListKarta'))}
    import { BilKnapp, KORT_ARK, Kategorirad, Objektrad, RadKort } from ${JSON.stringify(path.join(rot, 'app/egenkontroll/ListDelar'))}
    const rad = (id: string, namn: string, rundstatus = 'ej_startad'): any => ({ objekt_id: id, namn, avslutat: '2026-11-20T10:00:00Z', rundstatus,
      lat: 56.4, lng: 14.8, typ: 'slutavverkning', areal: 4.2, antalPunkter: 13, klarDatum: null, antalAvvikelser: 0, antalBattre: 0 })
    const avst = { km: 12.3, ungefar: false }
    const manad = [rad('a', 'Brokamåla 1:5 V-H -26'), rad('b', 'Gallring Santhe 2026', 'pagaende'), rad('c', 'Tröjemåla 1:115')]
    ;(window as any).montera = () => createRoot(document.getElementById('app')!).render(
      <>
        <style>{designCss}{GLAS_CSS}</style>
        <ListKarta prickar={null} pos={null} />
        <KartListaRam rubrik="Egenkontroll" testid="egenkontroll-lista">
          <div style={{ ...KORT_ARK, display: 'flex', alignItems: 'center' }}>
            <div style={{ flex: 1 }}>Brokamåla 1:5 V-H -26</div>
            <BilKnapp r={manad[0]} avstand={avst} onNavigera={() => {}} />
          </div>
          <RadKort rubrik="Den här månaden" hogerText="3 kvar" testid="manad">
            {manad.map((m, i) => <Objektrad key={m.objekt_id} r={m} avstand={avst} onOppna={() => {}} onNavigera={() => {}} sista={i === 2} />)}
          </RadKort>
          <Kategorirad ord="Påbörjade" antal={2} onOppna={() => {}} />
          <Kategorirad ord="Starta på ett annat objekt" onOppna={() => {}} sista />
        </KartListaRam>
      </>)
  `);
  const ut = path.join(mapp, 'app.js');
  createRequire(import.meta.url)('esbuild').buildSync({
    entryPoints: [ingang], bundle: true, format: 'iife', outfile: ut, logLevel: 'error', jsx: 'automatic',
    nodePaths: [path.join(rot, 'node_modules')],
    alias: { 'next/dynamic': dyn, 'next/link': lank, '@': rot },
    define: { 'process.env.NODE_ENV': '"production"' },
  });
  return ut;
}

const SKARMAR = [
  { namn: 'smal telefon 360', w: 360, h: 740 },
  { namn: 'telefon 390', w: 390, h: 844 },
  { namn: 'iPad 834', w: 834, h: 1112 },
  { namn: 'iPad liggande 1180', w: 1180, h: 820 },
  { namn: 'dator 1440', w: 1440, h: 900 },
];

describe.skipIf(!CHROMIUM)('egenkontrollens lista på kartan — mätt i Chromium', () => {
  it('ark på telefon (nedre halvan), panel 380 px från 900 px, hem 44 px, tryckytor ≥ 44, ingen sidscroll; fingret drar arket', async () => {
    const js = fs.readFileSync(bunta(), 'utf8');
    const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">`
      + `<style>html,body{margin:0;height:100%;color:#fff;font-family:-apple-system,system-ui,sans-serif;`
      + `background:repeating-linear-gradient(45deg,#cfd6c4 0 30px,#b9c4aa 30px 60px,#e3e8dc 60px 90px)}`
      + `.material-symbols-outlined{display:inline-block;width:22px;height:22px;overflow:hidden}</style></head><body><div id="app"></div></body></html>`;
    const b = await CHROMIUM!.launch({});
    const skriv = process.env.LISTKARTA_SKRIV;
    try {
      for (const s of SKARMAR) {
        const ctx = await b.newContext({ viewport: { width: s.w, height: s.h }, deviceScaleFactor: 2, hasTouch: s.w < 900, isMobile: s.w < 900 });
        const p = await ctx.newPage();
        await p.setContent(html);
        await p.addScriptTag({ content: js });
        await p.evaluate(() => (window as any).montera());
        await p.waitForTimeout(500);   // inglidningen (250 ms)
        const matt = () => p.evaluate(() => {
          const r = (sel: string) => document.querySelector(sel)!.getBoundingClientRect();
          const ark = r('[data-testid=egenkontroll-lista]');
          const hem = r('[data-testid=egenkontroll-hem]');
          const sma = [...document.querySelectorAll('[data-testid=egenkontroll-lista] button, [data-testid=egenkontroll-lista] [role=button], [data-testid=egenkontroll-hem]')]
            .filter((e) => e.getAttribute('data-testid') !== 'egenkontroll-lista-grepp')   // greppet: 36 px högt men skärmbrett, som planeringens
            .map((e) => e.getBoundingClientRect()).filter((x) => x.width > 0 && (x.height < 44 || x.width < 44)).length;
          const el = document.querySelector('[data-testid=egenkontroll-lista]')!;
          return {
            lage: el.getAttribute('data-lage'), detent: el.getAttribute('data-detent'),
            arkB: Math.round(ark.width), arkH: Math.round(ark.height), arkHoger: Math.round(window.innerWidth - ark.right),
            hem: [Math.round(hem.width), Math.round(hem.height)], hemLeft: Math.round(hem.left),
            sma, sidscroll: document.documentElement.scrollWidth > window.innerWidth,
          };
        });
        const m = await matt();
        if (skriv) { fs.mkdirSync(skriv, { recursive: true }); await p.screenshot({ path: path.join(skriv, `egenkontroll-lista-${s.w}.png`) }); }
        expect(m.sidscroll, `${s.namn}: sidscroll`).toBe(false);
        expect(m.hem, `${s.namn}: hem`).toEqual([44, 44]);
        expect(m.sma, `${s.namn}: tryckytor under 44 px`).toBe(0);
        if (s.w < 900) {
          expect(m.lage).toBe('ark');
          expect(Math.abs(m.arkH - s.h / 2), `${s.namn}: arket är halva höjden (${m.arkH})`).toBeLessThanOrEqual(2);
          expect(m.arkB).toBe(s.w);
          // RIKTIGT FINGER: drag nedåt mitt på arket (inte i greppet) → smal list; drag uppåt → halv igen.
          const cdp = await ctx.newCDPSession(p);
          const svep = async (x: number, y0: number, y1: number) => {
            await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: y0 }] });
            for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y0 + ((y1 - y0) * i) / 8 }] });
            await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
            await p.waitForTimeout(500);
          };
          const mitt = Math.round(s.h * 0.75);
          await svep(Math.round(s.w / 2), mitt, mitt + 200);
          const nere = await matt();
          expect(nere.detent, `${s.namn}: drag nedåt sänker arket`).toBe('lag');
          expect(nere.arkH, `${s.namn}: smal list`).toBeLessThan(120);
          if (skriv) await p.screenshot({ path: path.join(skriv, `egenkontroll-lista-${s.w}-nere.png`) });
          const listY = s.h - 40;
          await svep(Math.round(s.w / 2), listY, listY - 250);
          expect((await matt()).detent, `${s.namn}: drag uppåt tar tillbaka listan`).toBe('halv');
        } else {
          expect(m.lage).toBe('panel');
          expect(m.arkB, `${s.namn}: panelbredd`).toBe(380);
          expect(m.arkHoger).toBe(8);
          expect(m.hemLeft, `${s.namn}: hem ligger på kartan, inte under panelen`).toBeLessThan(s.w - 380 - 8);
        }
        await ctx.close();
      }
    } finally { await b.close(); }
  }, 180000);
});
