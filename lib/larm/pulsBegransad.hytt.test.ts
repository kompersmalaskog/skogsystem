// @vitest-environment node
// PULSEN STÅR STILLA EFTER NÅGRA SEKUNDER — I RIKTIG CHROMIUM + MAPLIBRE (2026-12-15, H8 / N Rimshult).
// Kartans paint-övergångar får MapLibre att rita om varje bildruta så länge de pågår; en puls som aldrig slutade höll kartan i ständig omritning (och H8 låst 17–36 s/min).
// Här körs den RIKTIGA PulsDrivning (buntad med esbuild) på en riktig karta med många lager, i två lägen: utan gräns (som före) och med PULS_MAX_MS (som nu). Efter att tiden gått ut
// mäts i ett fönster hur många kartbilder (`render`) och långa uppgifter som ritas. Med gränsen ska kartan vara HELT stilla; utan den ritar den hela tiden.
// PULS_FONSTER_SEK=60 mäter ritningar per minut (så som PR-tabellen); standard 4 s. PULS_DEBUG=1 skriver siffrorna. Finns ingen Chromium hoppas testet över (utom med KRAV_CHROMIUM=1).
import path from 'node:path';
import { build } from 'esbuild';
import { describe, expect, it } from 'vitest';
import { hittaChromium, KARTA_ARGS } from '../testStod/chromium';
import { PULS_MAX_MS, PULS_PERIOD_MS } from './pulsKarta';

const CHROMIUM = hittaChromium(KARTA_ARGS);
const MAPLIBRE = path.join(process.cwd(), 'node_modules/maplibre-gl/dist');
const FONSTER_SEK = Number(process.env.PULS_FONSTER_SEK ?? 4);
const MIN_BILDER_UTAN_GRANS = 4;
const LAGER = 150;   // ungefär så många lager har planeringskartan i körvyn

const ENTRY = `
export { PulsDrivning } from './lib/larm/pulsDrivning';
export { pulsLagerSpecar, PULS_KALLA } from './lib/larm/pulsKarta';
`;

async function mat(gransad: boolean) {
  const bunt = await build({ stdin: { contents: ENTRY, resolveDir: process.cwd(), sourcefile: 'entry.ts', loader: 'ts' }, bundle: true, format: 'iife', globalName: 'LK', write: false, platform: 'browser' });
  const b = await CHROMIUM!.launch({});
  try {
    const pg = await b.newPage({ viewport: { width: 640, height: 400 } });
    await pg.setContent('<!doctype html><html><head><meta charset="utf-8"><style>html,body,#m{margin:0;height:100%}</style></head><body><div id="m"></div></body></html>');
    await pg.addStyleTag({ path: path.join(MAPLIBRE, 'maplibre-gl.css') });
    await pg.addScriptTag({ path: path.join(MAPLIBRE, 'maplibre-gl.js') });
    await pg.addScriptTag({ content: 'window.__name=function(f){return f}' });
    await pg.addScriptTag({ content: bunt.outputFiles[0].text });
    return await pg.evaluate(async (a: any) => {
      const w: any = window, LK = w.LK;
      const map = new w.maplibregl.Map({ container: 'm', center: [14.5, 56.3], zoom: 16.5, fadeDuration: 0, attributionControl: false, style: { version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#2d4a22' } }] } });
      await new Promise((r) => map.on('load', r));
      const linje = (i: number) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [[14.4985 + i * 1e-5, 56.2995], [14.5015 + i * 1e-5, 56.3005 + i * 1e-6]] } });
      map.addSource('data', { type: 'geojson', data: { type: 'FeatureCollection', features: Array.from({ length: 40 }, (_, i) => linje(i)) } });
      for (let i = 0; i < a.lager; i++) map.addLayer({ id: `l${i}`, type: 'line', source: 'data', paint: { 'line-color': '#fff', 'line-width': 1 + (i % 3), 'line-opacity': 0.4 } });
      map.addSource(LK.PULS_KALLA, { type: 'geojson', data: { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { farg: '#ff9f0a', id: 'p' }, geometry: { type: 'Point', coordinates: [14.5, 56.3] } }, { type: 'Feature', properties: { farg: '#ff9f0a', id: 'p' }, geometry: { type: 'Polygon', coordinates: [[[14.499, 56.299], [14.501, 56.299], [14.501, 56.301], [14.499, 56.301], [14.499, 56.299]]] } }] } });
      for (const l of LK.pulsLagerSpecar()) map.addLayer(l);
      await new Promise((r) => map.once('idle', r));
      let bilder = 0; map.on('render', () => { bilder++; });
      let lang = 0, langMs = 0; try { new PerformanceObserver((l) => { for (const e of l.getEntries()) { lang++; langMs += e.duration; } }).observe({ entryTypes: ['longtask'] }); } catch { /* ingen stöd */ }
      let klar: [number, string] | null = null;
      const d = new LK.PulsDrivning(map, Date.now, a.gransad ? { maxMs: a.maxMs, vidKlar: (ms: number, orsak: string) => { klar = [ms, orsak]; } } : {});
      d.start();
      await new Promise((r) => setTimeout(r, a.maxMs + a.period + 1500));   // tiden går ut (med gräns) och kartan hinner bli stilla
      await Promise.race([new Promise((r) => map.once('idle', r)), new Promise((r) => setTimeout(r, 2000))]);   // utan gräns blir kartan aldrig 'idle'
      bilder = 0; lang = 0; langMs = 0;
      const t0 = performance.now();
      await new Promise((r) => setTimeout(r, a.sek * 1000));
      const sek = (performance.now() - t0) / 1000;
      d.stop();
      return { bilder, sek, lang, langMs: Math.round(langMs), klar };
    }, { lager: LAGER, gransad, maxMs: PULS_MAX_MS, period: PULS_PERIOD_MS, sek: FONSTER_SEK });
  } finally { await b.close(); }
}

describe.skipIf(!CHROMIUM)('pulsen står stilla efter PULS_MAX_MS — kartan slutar ritas om', () => {
  it('utan gräns ritar kartan hela tiden; med gräns ritas ingenting alls efter att tiden gått ut', async () => {
    const gammal = await mat(false);
    const ny = await mat(true);
    const permin = (r: { bilder: number; sek: number }) => Math.round((r.bilder / r.sek) * 60);
    if (process.env.PULS_DEBUG) console.log(`puls (${FONSTER_SEK} s-fönster, ${LAGER} lager, programvaru-GL): FÖRE (obegränsad) ${gammal.bilder} ritningar = ${permin(gammal)}/min, ${gammal.lang} långa uppgifter (${gammal.langMs} ms); EFTER (${PULS_MAX_MS} ms) ${ny.bilder} ritningar = ${permin(ny)}/min, ${ny.lang} långa uppgifter (${ny.langMs} ms); klar: ${JSON.stringify(ny.klar)}`);
    // Relativ jämförelse, ingen fast tröskel: antalet bilder på ett kort fönster beror på maskinen (CI med programvaru-GL gav 8 på 4 s, en dator ~34), men utan gräns ritas
    // alltid klart fler bilder än med gräns. Obegränsad puls ska ge minst 4 bilder och minst 3 × den begränsade (som är ~0).
    expect(gammal.bilder, 'utan gräns ritar kartan om (annars mäter testet ingenting)').toBeGreaterThanOrEqual(MIN_BILDER_UTAN_GRANS);
    expect(gammal.bilder, 'och minst 3 × så många som med gräns').toBeGreaterThanOrEqual(3 * ny.bilder);
    expect(ny.klar?.[1], 'tiden gick ut och pulsen stannade av sig själv').toBe('tid');
    expect(ny.bilder, `med gräns är kartan stilla: högst en eftersläpande bild på ${FONSTER_SEK} s (fick ${ny.bilder})`).toBeLessThanOrEqual(2);
    expect(ny.lang, 'inga långa uppgifter när kartan är stilla').toBeLessThanOrEqual(1);
  }, 120000 + FONSTER_SEK * 2000);
});
