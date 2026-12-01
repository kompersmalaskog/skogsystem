// Körspårens tjocklek per roll mätt i en RIKTIG webbläsare (Chromium + MapLibre, appens egna paint-uttryck ur lib/sparStil): skördarens band och skotarens band (ute)
// ritas på samma karta med var sin tjocklek, och bredden mäts i pixlar tvärs över linjerna. jsdom har ingen karta; det här visar att det sammansatta uttrycket
// (zoom överst, `ute` i utdata) verkligen ritas av MapLibre — inte bara validerar.
import { describe, expect, it } from 'vitest';
import path from 'node:path';
import { hittaChromium, KARTA_ARGS } from './testStod/chromium';
import { kartSpar, mittBredd, MITTLINJE_FARG, MITTLINJE_OPACITET, MITTLINJE_FILTER } from './sparStil';
import type { SparTjocklek } from './korsparTjocklek';

const CHROMIUM = hittaChromium(KARTA_ARGS);
const MAPLIBRE = path.join(process.cwd(), 'node_modules/maplibre-gl/dist/maplibre-gl.js');

// Två vågräta linjer 40 m isär: den övre är skördarens (lila band), den undre skotarens (ute: ljust band) — och en tredje, lodrät mittlinje-prov utanför bild.
const MITT: [number, number] = [15.35, 56.65];
const dLat = (m: number) => m / 110574, dLng = (m: number) => m / (111320 * Math.cos((56.65 * Math.PI) / 180));
const linje = (lat: number, props: any) => ({ type: 'Feature', properties: props, geometry: { type: 'LineString', coordinates: [[MITT[0] - dLng(120), lat], [MITT[0] + dLng(120), lat]] } });

async function mat(tj: SparTjocklek | null, zoom: number): Promise<{ skordare: number; skotare: number }> {
  const b = await CHROMIUM!.launch({});
  try {
    const pg = await b.newPage({ viewport: { width: 900, height: 700 }, deviceScaleFactor: 1 });
    await pg.addInitScript('window.__name=(f)=>f');
    await pg.setContent('<!doctype html><html><head><meta charset="utf-8"><style>html,body,#m{margin:0;height:100%}</style></head><body><div id="m"></div></body></html>');
    await pg.addScriptTag({ path: MAPLIBRE });
    await pg.evaluate('window.__name=(f)=>f');
    const s = kartSpar('egen', false, tj);
    const kallor = [linje(MITT[1] + dLat(20), { band: 'skordare' }), linje(MITT[1] - dLat(20), { ute: true })];
    const lager = [
      { id: 'kant', paint: { 'line-color': s.kantFarg, 'line-opacity': s.kantOpacitet, 'line-width': s.kantBredd, 'line-blur': s.kantSudd } },
      { id: 'linje', paint: { 'line-color': s.farg, 'line-opacity': s.opacitet, 'line-width': s.bredd } },
      { id: 'mitt', filter: MITTLINJE_FILTER, paint: { 'line-color': MITTLINJE_FARG, 'line-opacity': MITTLINJE_OPACITET, 'line-width': mittBredd(tj) } },
    ];
    return await pg.evaluate(async (p: any) => {
      const ml = (window as any).maplibregl;
      const map = new ml.Map({ container: 'm', center: p.mitt, zoom: p.zoom, fadeDuration: 0, canvasContextAttributes: { preserveDrawingBuffer: true }, attributionControl: false,
        style: { version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#1f3316' } }] } });
      await new Promise((r) => map.on('load', r));
      map.addSource('sp', { type: 'geojson', data: { type: 'FeatureCollection', features: p.kallor } });
      for (const l of p.lager) map.addLayer({ id: l.id, type: 'line', source: 'sp', ...(l.filter ? { filter: l.filter } : {}), paint: l.paint, layout: { 'line-cap': 'butt', 'line-join': 'round' } });
      await new Promise((r) => { map.once('idle', r); map.triggerRepaint(); });
      const c = map.getCanvas(); const t = document.createElement('canvas'); t.width = c.width; t.height = c.height; const g = t.getContext('2d')!; g.drawImage(c, 0, 0);
      const x = Math.round(c.width / 2);
      // Kärnan: pixlar som är tydligt ljusare/lila än marken (#1f3316 = 31,51,22). Ytterkanten är svag (45 %) och räknas inte — den kräver ett högre tröskelvärde.
      const bredd = (lat: number) => { const y0 = Math.round(map.project([p.mitt[0], lat]).y); let n = 0; for (let dy = -60; dy <= 60; dy++) { const d = g.getImageData(x, y0 + dy, 1, 1).data; if (Math.abs(d[0] - 31) + Math.abs(d[1] - 51) + Math.abs(d[2] - 22) > 150) n++; } return n; };
      return { skordare: bredd(p.mitt[1] + p.dLat20), skotare: bredd(p.mitt[1] - p.dLat20) };
    }, { kallor, lager, mitt: MITT, zoom, dLat20: dLat(20) });
  } finally { await b.close(); }
}

describe.skipIf(!CHROMIUM)('Körspårens tjocklek per roll — mätt i riktig Chromium + MapLibre', () => {
  it('skördarens och skotarens band ritas med var sin tjocklek, och Mellan är exakt som förut', async () => {
    const standard = await mat(null, 18);
    const mellan = await mat({ skordare: 'mellan', skotare: 'mellan' }, 18);
    expect(mellan).toEqual(standard);                              // Mellan = som förut, pixel för pixel i mätpunkten
    const a = await mat({ skordare: 'tunn', skotare: 'bred' }, 18);
    const b = await mat({ skordare: 'bred', skotare: 'tunn' }, 18);
    expect(a.skordare, 'skördare tunn < standard').toBeLessThan(standard.skordare);
    expect(a.skotare, 'skotare bred > standard').toBeGreaterThan(standard.skotare);
    expect(b.skordare, 'skördare bred > standard').toBeGreaterThan(standard.skordare);
    expect(b.skotare, 'skotare tunn < standard').toBeLessThan(standard.skotare);
    // Rollerna är oberoende: att skotaren ändras rör inte skördarens band.
    const c = await mat({ skordare: 'mellan', skotare: 'bred' }, 18);
    expect(c.skordare).toBe(standard.skordare);
    expect(c.skotare).toBeGreaterThan(standard.skotare);
  }, 180000);
});
