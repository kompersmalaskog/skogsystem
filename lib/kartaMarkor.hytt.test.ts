// Markörer på en karta med 3D-terräng i RIKTIG Chromium + MapLibre. Bevisar orsaken till H8-låsningen 2026-12-02: en vanlig maplibregl.Marker läser terrängens djupbuffert
// (terrain.depthAtPoint → gl.readPixels, en synkron GPU-väntan) efter varje kartrörelse; med `utanDjupLasning` (lib/kartaMarkor) görs inga sådana läsningar alls, och markören är kvar
// på rätt plats med full styrka. jsdom har ingen WebGL — därför webbläsare.
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { hittaChromium, KARTA_ARGS } from './testStod/chromium';

const CHROMIUM = hittaChromium(KARTA_ARGS);
const MAPLIBRE = path.join(process.cwd(), 'node_modules/maplibre-gl/dist/maplibre-gl.js');

function bunta(): string {
  const mapp = fs.mkdtempSync(path.join(os.tmpdir(), 'kartamarkor-'));
  const ingang = path.join(mapp, 'entry.ts');
  fs.writeFileSync(ingang, `export * from ${JSON.stringify(path.join(process.cwd(), 'lib/kartaMarkor'))};`);
  const ut = path.join(mapp, 'lib.js');
  createRequire(import.meta.url)('esbuild').buildSync({ entryPoints: [ingang], bundle: true, format: 'iife', globalName: 'kmk', outfile: ut, logLevel: 'error' });
  return ut;
}

type Svar = { terrang: boolean; djupAnrop: number; markorer: number; opacitet: string[]; lage: number[][] };

/** Bygger en karta med terräng (syntetisk höjdkarta, terrarium), N markörer, panorerar 12 gånger och räknar depthAtPoint-anrop. */
async function kor(utan: boolean): Promise<Svar> {
  const b = await CHROMIUM!.launch({});
  try {
    const pg = await b.newPage({ viewport: { width: 900, height: 600 }, deviceScaleFactor: 1 });
    await pg.addInitScript('window.__name=(f)=>f');
    await pg.setContent('<!doctype html><html><head><meta charset="utf-8"><style>html,body,#m{margin:0;height:100%}</style></head><body><div id="m"></div></body></html>');
    await pg.addScriptTag({ path: MAPLIBRE });
    await pg.addStyleTag({ path: MAPLIBRE.replace('maplibre-gl.js', 'maplibre-gl.css') });
    await pg.addScriptTag({ path: bunta() });
    await pg.evaluate('window.__name=(f)=>f');
    return await pg.evaluate(async (utanLas: boolean) => {
      const ml = (window as any).maplibregl;
      // Terrarium: höjd = (r*256 + g + b/256) - 32768. En svag kulle så att terrängen är "på" men inget skyms.
      const c = document.createElement('canvas'); c.width = 256; c.height = 256; const g = c.getContext('2d')!;
      const id = g.createImageData(256, 256);
      for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
        const h = 100 + 30 * Math.sin(x / 40) * Math.cos(y / 40) + 32768; const i = (y * 256 + x) * 4;
        id.data[i] = Math.floor(h / 256); id.data[i + 1] = Math.floor(h) % 256; id.data[i + 2] = Math.floor((h - Math.floor(h)) * 256); id.data[i + 3] = 255;
      }
      g.putImageData(id, 0, 0);
      const dem = c.toDataURL('image/png');
      const map = new ml.Map({ container: 'm', center: [14.5015, 56.4004], zoom: 16, pitch: 50, fadeDuration: 0, attributionControl: false,
        style: { version: 8, sources: { dem: { type: 'raster-dem', tiles: [dem], tileSize: 256, encoding: 'terrarium', maxzoom: 14 } }, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#1f3316' } }] } });
      await new Promise((r) => map.on('load', r));
      map.setTerrain({ source: 'dem', exaggeration: 1 });
      await new Promise((r) => { map.once('idle', r); map.triggerRepaint(); });
      let anrop = 0;
      const orig = map.terrain.depthAtPoint.bind(map.terrain);
      map.terrain.depthAtPoint = (p: any) => { anrop++; return orig(p); };
      const markorer: any[] = [];
      for (let i = 0; i < 6; i++) {
        const el = document.createElement('button'); el.textContent = '⚠'; el.style.cssText = 'width:44px;height:44px';
        let m = new ml.Marker({ element: el, anchor: 'center' }).setLngLat([14.5 + i * 0.0006, 56.4 + (i % 3) * 0.0004]);
        if (utanLas) m = (window as any).kmk.utanDjupLasning(m);
        m.addTo(map); markorer.push(m);
      }
      for (let k = 0; k < 12; k++) {
        map.jumpTo({ center: [14.5015 + (k % 2 ? 0.00004 : -0.00004), 56.4004 + k * 0.000005], bearing: k * 2 });
        await new Promise((r) => { map.once('render', r); map.triggerRepaint(); });
        await new Promise((r) => setTimeout(r, 130));   // längre än markörens egen 100 ms-spärr, så varje varv får en ny läsning om den finns
      }
      return { terrang: !!map.terrain, djupAnrop: anrop, markorer: markorer.length,
        opacitet: markorer.map((m) => m.getElement().style.opacity || ''), lage: markorer.map((m) => { const r = m.getElement().getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y)]; }) };
    }, utan);
  } finally { await b.close(); }
}

describe.skipIf(!CHROMIUM)('Markörer på en karta med terräng — ingen GPU-läsning per kartbild (riktig Chromium)', () => {
  it('en vanlig Marker läser djupbufferten (orsaken); utanDjupLasning gör det inte, och markören ligger kvar med full styrka', async () => {
    const med = await kor(false);
    const utan = await kor(true);
    expect(med.terrang).toBe(true);
    expect(med.markorer).toBe(6);
    expect(med.djupAnrop).toBeGreaterThan(20);        // kontrollen: utan fixen läses djupbufferten många gånger (annars mäter testet ingenting)
    expect(utan.djupAnrop).toBe(0);                   // med fixen: aldrig
    expect(utan.opacitet.every((o) => o === '' || o === '1')).toBe(true);
    expect(utan.lage.every(([x, y]) => x > 0 && y > 0 && x < 900 && y < 600)).toBe(true);   // markörerna ligger i bild
  }, 120000);

  it('källvakt: varje HTML-markör i planeringsvyn går genom utanDjupLasning (en ny markör utan den ger samma låsning på H8)', () => {
    const sida = fs.readFileSync(path.join(process.cwd(), 'components/planering/PlannerKarna.tsx'), 'utf8');
    const nya = sida.match(/new (?:MarkerClass|maplibregl\.Marker|mlgl\.Marker)\(/g) ?? [];
    const skyddade = sida.match(/utanDjupLasning\(new (?:MarkerClass|maplibregl\.Marker|mlgl\.Marker)\(/g) ?? [];
    expect(nya.length).toBeGreaterThan(0);
    expect(skyddade.length).toBe(nya.length);
  });
});
