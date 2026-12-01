// @vitest-environment node
// KARTANS RIKTNING OCH KOMPASSEN I RIKTIG CHROMIUM + MAPLIBRE, MED RIKTIG TOUCH (2026-12-01). Riktiga delar: kartan (MapLibre, riktig tvåfingersvridning via CDP),
// hooken useHandRotation, komponenten KartKompass och lib/korvyKartlage, buntade med esbuild. En KOPIA av sidans limkod är de få raderna i `App` nedan
// (följ-tick med kartaBearing, kompassTryck) — sidans egen inkoppling vaktas ordagrant i `korvyKartlage.vakter.test.ts`.
// Mäter: Följ riktning vrider kartan efter kursen · Norr uppåt vrider den aldrig · en egen easeTo-vridning ger ingen kompass · en äkta tvåfingersvridning ger kompassen och pausar
// följet · ett tryck på kompassen sätter tillbaka valt läge och kompassen försvinner · utan körvy (aktiv = false) finns ingen kompass alls.
import path from 'node:path';
import { build } from 'esbuild';
import { describe, expect, it } from 'vitest';
import { hittaChromium, KARTA_ARGS } from './testStod/chromium';

const CHROMIUM = hittaChromium(KARTA_ARGS);
const MAPLIBRE = path.join(process.cwd(), 'node_modules/maplibre-gl/dist');
const ORIGIN = 'https://kartlagetest.invalid';

const HARNESS = `
import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { KartKompass } from '@/components/planering/KartKompass';
import { useHandRotation } from '@/lib/hooks/useHandRotation';
import { kartaBearing } from '@/lib/korvyKartlage';
declare const maplibregl: any;
const W = window as any;

function App() {
  const behallare = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);
  const [klar, setKlar] = useState(false);
  const [pausad, setPausad] = useState(false);
  const pausRef = useRef(false); pausRef.current = pausad;
  const hand = useHandRotation(() => mapRef.current, klar, W.__aktiv !== false, () => setPausad(true));

  useEffect(() => {
    const map = new maplibregl.Map({ container: behallare.current, center: [15, 57], zoom: 17, fadeDuration: 0, attributionControl: false,
      style: { version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#3d4a2c' } }] } });
    mapRef.current = map; W.__map = map;
    map.on('load', () => setKlar(true));
    // sidans följ-tick: kartans riktning ur valt läge (lib/korvyKartlage), pausat när föraren tagit kartan
    W.__tick = (lage: 'folj' | 'norr', heading: number) => { if (pausRef.current) return; map.jumpTo({ center: [15, 57], bearing: kartaBearing(lage, true, heading) }); };
    W.__lage = 'folj';
    return () => map.remove();
  }, []);
  W.__pausad = pausad;

  // sidans kompassTryck
  const kompassTryck = () => { hand.slapp(); mapRef.current.easeTo({ bearing: kartaBearing(W.__lage, true, W.__heading ?? 0), duration: 0 }); };
  return (<>
    <div ref={behallare} style={{ position: 'fixed', inset: 0 }} />
    {hand.roterad && <KartKompass bearing={hand.bearing} onTryck={kompassTryck} />}
  </>);
}
createRoot(document.getElementById('app')!).render(<App />);
`;

async function bunta(): Promise<string> {
  const r = await build({
    stdin: { contents: HARNESS, resolveDir: process.cwd(), loader: 'tsx', sourcefile: 'kartlageHarness.tsx' },
    bundle: true, write: false, format: 'iife', platform: 'browser', alias: { '@': process.cwd() }, jsx: 'automatic', logLevel: 'silent',
    define: { 'process.env.NODE_ENV': '"production"' },
  });
  return r.outputFiles[0].text;
}

async function oppna(b: any, kod: string, aktiv = true) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const pg = await ctx.newPage();
  await pg.route(`${ORIGIN}/**`, (rt: any) => rt.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;height:100%;background:#000;font-family:-apple-system,system-ui,sans-serif}</style></head><body><div id="app"></div></body></html>' }));
  await pg.goto(`${ORIGIN}/`);
  await pg.addStyleTag({ path: path.join(MAPLIBRE, 'maplibre-gl.css') });
  await pg.addScriptTag({ path: path.join(MAPLIBRE, 'maplibre-gl.js') });
  await pg.evaluate((a: boolean) => { (window as any).__aktiv = a; }, aktiv);
  await pg.addScriptTag({ content: kod });
  await pg.waitForFunction(() => !!(window as any).__map && (window as any).__map.loaded());
  const cdp = await ctx.newCDPSession(pg);
  return { ctx, pg, cdp };
}

const bearing = (pg: any): Promise<number> => pg.evaluate(() => (window as any).__map.getBearing());
const kompass = (pg: any): Promise<boolean> => pg.evaluate(() => !!document.querySelector('[data-testid="kart-kompass"]'));
const pausad = (pg: any): Promise<boolean> => pg.evaluate(() => !!(window as any).__pausad);
const tick = (pg: any, lage: string, heading: number) => pg.evaluate(({ l, h }: any) => { (window as any).__heading = h; (window as any).__tick(l, h); }, { l: lage, h: heading });
const sattLage = (pg: any, lage: string) => pg.evaluate((l: string) => { (window as any).__lage = l; }, lage);

/** Riktig vridning med två fingrar (CDP-touch): fingrarna cirklar `grader` runt kartans mitt. */
async function vrid(cdp: any, pg: any, grader: number) {
  const cx = 195, cy = 380, r = 90;
  const pkt = (g: number) => { const a = (g * Math.PI) / 180; return [{ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a), id: 1 }, { x: cx - r * Math.cos(a), y: cy - r * Math.sin(a), id: 2 }]; };
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pkt(0) });
  const steg = 20;
  for (let i = 1; i <= steg; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pkt((grader * i) / steg) });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await pg.waitForTimeout(500);
}

describe.skipIf(!CHROMIUM)('Kartans riktning och kompassen — riktig Chromium + MapLibre + touch', () => {
  it('Följ riktning vrider kartan efter kursen; Norr uppåt vrider den aldrig', async () => {
    const kod = await bunta();
    const b = await CHROMIUM!.launch({});
    try {
      const { pg } = await oppna(b, kod);
      for (const h of [40, 135, 250, 355]) { await tick(pg, 'folj', h); expect(Math.abs(((await bearing(pg)) - h + 540) % 360 - 180)).toBeLessThan(0.01); }
      for (const h of [40, 135, 250, 355]) { await tick(pg, 'norr', h); expect(await bearing(pg)).toBeCloseTo(0, 6); }
      expect(await kompass(pg), 'ingen kompass utan äkta vridning').toBe(false);
    } finally { await b.close(); }
  }, 120000);

  it('en vridning vi själva gör (easeTo) ger ingen kompass', async () => {
    const kod = await bunta();
    const b = await CHROMIUM!.launch({});
    try {
      const { pg } = await oppna(b, kod);
      await pg.evaluate(() => (window as any).__map.easeTo({ bearing: 70, duration: 0 }));
      await pg.waitForTimeout(300);
      expect(await bearing(pg)).toBeCloseTo(70, 3);
      expect(await kompass(pg)).toBe(false);
      expect(await pausad(pg)).toBe(false);
    } finally { await b.close(); }
  }, 120000);

  it('vrids kartan för hand (två fingrar) visas kompassen och följet pausas; ett tryck sätter tillbaka valt läge och kompassen försvinner', async () => {
    const kod = await bunta();
    const b = await CHROMIUM!.launch({});
    try {
      for (const lage of ['norr', 'folj'] as const) {
        const { pg, cdp } = await oppna(b, kod);
        await sattLage(pg, lage);
        await tick(pg, lage, lage === 'norr' ? 90 : 120);
        const mal = await bearing(pg);
        await vrid(cdp, pg, 70);
        const hand = await bearing(pg);
        expect(Math.abs(hand - mal), `kartan vreds för hand (${lage})`).toBeGreaterThan(20);
        expect(await kompass(pg), `kompassen visas (${lage})`).toBe(true);
        expect(await pausad(pg), 'följet pausat så nästa GPS-punkt inte vrider tillbaka kartan').toBe(true);
        await tick(pg, lage, 200);
        expect(Math.abs((await bearing(pg)) - hand), 'GPS-tick rör inte en kartan som föraren vridit').toBeLessThan(0.01);
        // kompassen är en knapp ≥ 44 px
        const ruta = await pg.evaluate(() => { const r = (document.querySelector('[data-testid="kart-kompass"]') as HTMLElement).getBoundingClientRect(); return { b: r.width, h: r.height }; });
        expect(ruta.b).toBeGreaterThanOrEqual(44); expect(ruta.h).toBeGreaterThanOrEqual(44);
        await pg.click('[data-testid="kart-kompass"]');
        await pg.waitForTimeout(200);
        expect(await kompass(pg), `kompassen försvinner (${lage})`).toBe(false);
        // Följ riktning: kursen NU (200° — GPS-ticken under pausen) · Norr uppåt: 0. MapLibre normaliserar till −180…180.
        const efter = await bearing(pg);
        expect(Math.abs(((efter - (lage === 'norr' ? 0 : 200)) + 540) % 360 - 180), 'tillbaka till valt läge').toBeLessThan(0.01);
      }
    } finally { await b.close(); }
  }, 180000);

  it('utanför förarens körvy (aktiv = false) finns ingen kompass, hur man än vrider', async () => {
    const kod = await bunta();
    const b = await CHROMIUM!.launch({});
    try {
      const { pg, cdp } = await oppna(b, kod, false);
      await vrid(cdp, pg, 70);
      expect(await kompass(pg)).toBe(false);
      expect(await pausad(pg)).toBe(false);
    } finally { await b.close(); }
  }, 120000);
});
