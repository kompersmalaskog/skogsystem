// @vitest-environment node
// WEBGL-FEL I RIKTIG CHROMIUM + MAPLIBRE (2026-12-15). Felmeddelandet som maplibre faktiskt kastar när grafiken saknas ska kännas igen av arWebglFel
// (annars visas ingen skärm), och webglcontextlost/-restored ska komma på kartans canvas så som MapLibreMap lyssnar på dem.
// Finns ingen Chromium hoppas testet över (utom med KRAV_CHROMIUM=1).
import path from 'node:path';
import { build } from 'esbuild';
import { describe, expect, it } from 'vitest';
import { hittaChromium, KARTA_ARGS } from '../testStod/chromium';

const CHROMIUM = hittaChromium(KARTA_ARGS);
const MAPLIBRE = path.join(process.cwd(), 'node_modules/maplibre-gl/dist');
const ENTRY = `export { arWebglFel } from './lib/karta/webglFel';`;

describe.skipIf(!CHROMIUM)('WebGL-fel i riktig MapLibre', () => {
  it('utan grafik kastar maplibre ett fel som arWebglFel känner igen; en tappad grafik ger händelserna MapLibreMap lyssnar på', async () => {
    const bunt = await build({ stdin: { contents: ENTRY, resolveDir: process.cwd(), sourcefile: 'entry.ts', loader: 'ts' }, bundle: true, format: 'iife', globalName: 'WF', write: false, platform: 'browser' });
    const b = await CHROMIUM!.launch({});
    try {
      const pg = await b.newPage({ viewport: { width: 400, height: 300 } });
      await pg.setContent('<!doctype html><html><head><meta charset="utf-8"><style>html,body,#m,#n{margin:0;height:100%}</style></head><body><div id="m" style="height:200px"></div><div id="n" style="height:100px"></div></body></html>');
      await pg.addScriptTag({ path: path.join(MAPLIBRE, 'maplibre-gl.js') });
      await pg.addScriptTag({ content: 'window.__name=function(f){return f}' });
      await pg.addScriptTag({ content: bunt.outputFiles[0].text });
      const ut = await pg.evaluate(async () => {
        const w: any = window;
        const stil = { version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#2d4a22' } }] };
        // 1) Karta med grafiken avstängd: maplibre ska kasta, och felet ska kännas igen.
        const orig = HTMLCanvasElement.prototype.getContext;
        (HTMLCanvasElement.prototype as any).getContext = function (t: string, ...r: any[]) { return /webgl/i.test(t) ? null : (orig as any).call(this, t, ...r); };
        let kastat: { name: string; message: string } | null = null;
        try { new w.maplibregl.Map({ container: 'n', style: stil, attributionControl: false }); } catch (e: any) { kastat = { name: e?.name, message: e?.message }; }
        HTMLCanvasElement.prototype.getContext = orig;
        const igen = kastat ? w.WF.arWebglFel(kastat) : null;
        // 2) Vanlig karta: tappa och få tillbaka grafiken.
        const map = new w.maplibregl.Map({ container: 'm', style: stil, attributionControl: false, fadeDuration: 0 });
        await new Promise((r) => map.on('load', r));
        const canvas = map.getCanvas();
        const handelser: string[] = [];
        canvas.addEventListener('webglcontextlost', () => handelser.push('lost'));
        canvas.addEventListener('webglcontextrestored', () => handelser.push('restored'));
        const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
        const ext = gl?.getExtension('WEBGL_lose_context');
        ext?.loseContext();
        await new Promise((r) => setTimeout(r, 300));
        ext?.restoreContext();
        await new Promise((r) => setTimeout(r, 1000));
        map.remove();
        return { kastat, igen, handelser, harExt: !!ext };
      });
      expect(ut.kastat, 'maplibre kastar när grafiken saknas').not.toBeNull();
      expect(ut.igen, `arWebglFel känner igen maplibres riktiga felmeddelande: ${JSON.stringify(ut.kastat)}`).toBe(true);
      expect(ut.harExt).toBe(true);
      expect(ut.handelser).toEqual(['lost', 'restored']);
    } finally { await b.close(); }
  }, 60000);
});
