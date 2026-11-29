// @vitest-environment node
// RAÄ-LÄMNINGAR I RIKTIG CHROMIUM + MAPLIBRE (Martin 2026-11-29, Brokamåla 1:5 V-H -26): "syns knappt på flygfoto" — de små bruna prickarna (4–7 px) byts mot appens kultursymbol,
// kvarnrännan får en vit kant, båda har en träffyta på 44 px och öppnar rätt kort. Brokamålas RIKTIGA RAÄ-data ur prod (fixtur: 8 punkter + kvarnrännan, bara SELECT) och de RIKTIGA
// funktionerna (lib/raaStil, lib/marker-icons med appens egen symbolbild, lib/traktGeometri för kortet), buntade med esbuild. "Före" = lagren som fanns (circle 4–7 px, linje 2,5 px
// utan kant) på samma bakgrunder. RAA_SKRIV=<mapp> sparar bilderna. Finns ingen Chromium hoppas testet över (utom med KRAV_CHROMIUM=1).
import path from 'node:path';
import fs from 'node:fs';
import { build } from 'esbuild';
import { describe, expect, it } from 'vitest';
import { hittaChromium, KARTA_ARGS } from './testStod/chromium';

const CHROMIUM = hittaChromium(KARTA_ARGS);
const MAPLIBRE = path.join(process.cwd(), 'node_modules/maplibre-gl/dist');
const ORIGIN = 'https://raa.invalid';
const FIX = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'lib/__fixtures__/brokamala_raa_2026-11-29.json'), 'utf8'));
const SKRIV = process.env.RAA_SKRIV;

async function bunta(): Promise<string> {
  const r = await build({
    stdin: {
      contents: `import * as R from './lib/raaStil'; import * as MI from './lib/marker-icons'; import * as TG from './lib/traktGeometri'; import * as KP from './lib/klickPrioritet'; window.RAA = { R, MI, TG, KP };`,
      resolveDir: process.cwd(), loader: 'ts',
    },
    bundle: true, write: false, format: 'iife', platform: 'browser', logLevel: 'silent',
  });
  return r.outputFiles[0].text;
}

async function nyKarta(pg: any, lib: string) {
  await pg.route(`${ORIGIN}/**`, (rt: any) => rt.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><html><head><meta charset="utf-8"><style>html,body,#m{margin:0;height:100%}</style></head><body><div id="m"></div></body></html>' }));
  await pg.goto(`${ORIGIN}/`);
  await pg.addStyleTag({ path: path.join(MAPLIBRE, 'maplibre-gl.css') });
  await pg.addScriptTag({ path: path.join(MAPLIBRE, 'maplibre-gl.js') });
  await pg.addScriptTag({ content: lib });
}

/** Bygger kartan (riktig bild, riktiga lager) och mäter. `foere` = de gamla lagren (circle 4–7 px, linje 2,5 px). */
async function mat(pg: any, arg: { foere: boolean; zoom: number; bg: string; centrum: [number, number]; flid?: number }) {
  return pg.evaluate(async (a: any) => {
    const W = window as any; const { R, MI, TG, KP } = W.RAA;
    const fix = a.fix;
    document.getElementById('m')!.innerHTML = '';
    const map = new W.maplibregl.Map({ container: 'm', center: a.centrum, zoom: a.zoom, fadeDuration: 0, preserveDrawingBuffer: true, attributionControl: false, interactive: false,
      style: { version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': a.bg } }] } });
    await new Promise((r) => map.on('load', r));
    const img = await MI.loadMarkerImageForMaplibre('culturemonument');
    map.addImage(R.RAA_PUNKT_BILD, img, { pixelRatio: 1 });
    map.addSource('trakt-geo-source', { type: 'geojson', data: { type: 'FeatureCollection', features: fix.features } });
    if (a.foere) {
      map.addLayer({ id: 'trakt-raa-line', type: 'line', source: 'trakt-geo-source', filter: ['in', ['get', '_lager'], ['literal', ['L_RAA_POLY_101', 'L_RAA_LINE_101']]], paint: { 'line-color': '#b5651d', 'line-width': 2.5 } });
      map.addLayer({ id: 'trakt-raa-point', type: 'circle', source: 'trakt-geo-source', filter: ['==', ['get', '_lager'], 'L_RAA_POINT_101'], paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 4, 16, 7], 'circle-color': '#b5651d', 'circle-stroke-color': '#1a1a1a', 'circle-stroke-width': 1.5 } });
    } else {
      for (const l of R.raaLinjeLager('trakt-geo-source', ['literal', 1])) map.addLayer(l);
      for (const l of R.raaPunktLager('trakt-geo-source')) map.addLayer(l);
    }
    await new Promise((r) => map.once('idle', r));
    map.triggerRepaint(); await new Promise((r) => map.once('idle', r));
    map.redraw?.();
    const cv = map.getCanvas() as HTMLCanvasElement;
    const gl = cv.getContext('webgl2') || cv.getContext('webgl');
    const w = cv.width, h = cv.height;
    const px = new Uint8Array(w * h * 4);
    (gl as any).readPixels(0, 0, w, h, (gl as any).RGBA, (gl as any).UNSIGNED_BYTE, px);
    const bgc = (() => { const c = document.createElement('canvas').getContext('2d')!; c.fillStyle = a.bg; c.fillRect(0, 0, 1, 1); return Array.from(c.getImageData(0, 0, 1, 1).data) as number[]; })();
    const at = (x: number, y: number) => { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= w || y >= h) return [-1, -1, -1]; const i = ((h - 1 - y) * w + x) * 4; return [px[i], px[i + 1], px[i + 2]]; };
    const dist = (p: number[], q: number[]) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
    const dpr = w / cv.clientWidth;
    // Punkternas mått: avvikande pixlar i en ruta runt varje punkt (diameter = bredden på de avvikande pixlarna)
    const punkter = fix.features.filter((f: any) => f.geometry.type === 'Point').map((f: any) => {
      const p = map.project(f.geometry.coordinates); const cx = p.x * dpr, cy = p.y * dpr;
      let minx = 1e9, maxx = -1e9, miny = 1e9, maxy = -1e9, n = 0, brun = 0, vit = 0;
      const mitt = dist(at(cx, cy), bgc) > 24;
      // Bredden mäts bara runt punkten man mäter (6 ligger 1,4 km från övriga): inga grannar i rutan. Övriga får bara frågan om mitten är ritad.
      const R0 = f.properties.FLID === a.flid ? Math.round(40 * dpr) : 0;
      for (let y = Math.round(cy) - R0; y <= Math.round(cy) + R0; y++) for (let x = Math.round(cx) - R0; x <= Math.round(cx) + R0; x++) {
        const c = at(x, y); if (c[0] < 0) continue;
        if (dist(c, bgc) > 24) { n++; minx = Math.min(minx, x); maxx = Math.max(maxx, x); miny = Math.min(miny, y); maxy = Math.max(maxy, y); }
        if (Math.abs(c[0] - 181) < 28 && Math.abs(c[1] - 101) < 28 && Math.abs(c[2] - 29) < 28) brun++;
        if (c[0] > 235 && c[1] > 235 && c[2] > 235) vit++;
      }
      return { flid: f.properties.FLID, mitt, bredd: n ? (maxx - minx + 1) / dpr : 0, hojd: n ? (maxy - miny + 1) / dpr : 0, n, brun, vit, x: p.x, y: p.y };
    });
    // Linjens tvärsnitt: gå vinkelrätt mot linjens riktning från mitten och logga färgerna
    const lin = fix.features.find((f: any) => f.geometry.type === 'LineString');
    const a0 = map.project(lin.geometry.coordinates[0]), a1 = map.project(lin.geometry.coordinates[1]);
    const mx = (a0.x + a1.x) / 2, my = (a0.y + a1.y) / 2; const dx = a1.x - a0.x, dy = a1.y - a0.y; const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len;
    const tvar: { d: number; c: number[] }[] = [];
    for (let d = -14; d <= 14; d += 0.5) tvar.push({ d, c: at((mx + nx * d) * dpr, (my + ny * d) * dpr) });
    const avviker = tvar.filter((t) => dist(t.c, bgc) > 24);
    const linjeBredd = avviker.length ? avviker[avviker.length - 1].d - avviker[0].d + 0.5 : 0;
    const centrum = tvar.find((t) => t.d === 0)!.c;
    const vitaKanter = tvar.filter((t) => t.c[0] > 235 && t.c[1] > 235 && t.c[2] > 235).length * 0.5;
    // Träffytor: queryRenderedFeatures på lagren sidan lyssnar på, på växande avstånd från punkt 4 och från linjens mitt
    const lagerId = (l: string) => !!map.getLayer(l);
    const lager = KP.ALLA_KLICK_LAGER.filter(lagerId);
    const traff = (x: number, y: number) => (map.queryRenderedFeatures([x, y], { layers: lager }) as any[]).filter((f: any) => String(f.properties._lager || '').startsWith('L_RAA'));
    const traffLager = (x: number, y: number) => (map.queryRenderedFeatures([x, y], { layers: lager }) as any[]).map((f: any) => f.layer.id + ':' + (f.properties.FLID ?? '') + ':' + (f.properties._lager || ''));
    const p4 = punkter.find((p: any) => p.flid === 4)!;
    const punktTraff = [0, 10, 20, 28, 40].map((d) => ({ d, n: traff(p4.x + d, p4.y).length, lager: traffLager(p4.x + d, p4.y) }));
    const linjeTraff = [0, 10, 20, 28, 40].map((d) => ({ d, n: traff(mx + nx * d, my + ny * d).length, lager: traffLager(mx + nx * d, my + ny * d) }));
    const kort = (() => { const f = traff(mx, my)[0]; if (!f) return null; const k = TG.byggTraktKort(f.properties); return { rubrik: k.rubrik, nr: k.nr, lank: k.lank, etiketter: k.rader.map((r: any) => r.etikett), kat: TG.klassaTraktFeature(f.properties).kategori }; })();
    const punktKort = (() => { const f = traff(p4.x + 15, p4.y)[0]; if (!f) return null; const k = TG.byggTraktKort(f.properties); return { rubrik: k.rubrik, nr: k.nr }; })();
    const synlighet = Object.fromEntries(R.RAA_LAGER_ALLTID.filter(lagerId).map((id: string) => [id, map.getLayoutProperty(id, 'visibility')]));
    const png = cv.toDataURL('image/png');
    return { dpr, punkter, linjeBredd, centrum, vitaKanter, punktTraff, linjeTraff, kort, punktKort, synlighet, png };
  }, { ...arg, fix: FIX });
}

const BREDD = 900, HOJD = 700;
const SKOG = '#2d3b22', HYGGE = '#cdc6a8';
// Mitt mellan punkterna 1, 4, 5 och 8 (de ligger tätt vid 14.466–14.469, 56.2999–56.3001) och kvarnrännan 450 m västerut: två kartor.
const PUNKTER_C: [number, number] = [14.4672, 56.2999];
const PUNKT6: [number, number] = [14.491472654412854, 56.302217782547885];   // punkt 6 ligger 1,4 km från de andra: ingen granne i mätrutan
const PUNKT4: [number, number] = [14.468017846202075, 56.29966052032291];
const LINJE_C: [number, number] = [14.4631, 56.30040];

describe.skipIf(!CHROMIUM)('RAÄ-lämningar — riktig Chromium + MapLibre med Brokamålas riktiga data', () => {
  it('symbolen är tydlig på skog och hygge och växer med zoom; kvarnrännan har vit kant; träffytan är 44 px och öppnar rätt kort', async () => {
    const lib = await bunta();
    const b = await CHROMIUM!.launch({});
    try {
      const pg = await (await b.newContext({ viewport: { width: BREDD, height: HOJD }, deviceScaleFactor: 2 })).newPage();
      await nyKarta(pg, lib);
      const svar: Record<string, any> = {};
      for (const [namn, bg] of [['skog', SKOG], ['hygge', HYGGE]] as const) {
        for (const zoom of [13, 15, 17]) {
          svar[`foere-${namn}-${zoom}`] = await mat(pg, { foere: true, zoom, bg, centrum: PUNKT6, flid: 6 });
          svar[`efter-${namn}-${zoom}`] = await mat(pg, { foere: false, zoom, bg, centrum: PUNKT6, flid: 6 });
          if (zoom === 13) svar[`alla-${namn}-${zoom}`] = await mat(pg, { foere: false, zoom, bg, centrum: PUNKTER_C });
          if (zoom === 17) svar[`p4-${namn}-${zoom}`] = await mat(pg, { foere: false, zoom, bg, centrum: PUNKT4, flid: 4 });
        }
        svar[`linje-foere-${namn}`] = await mat(pg, { foere: true, zoom: 17, bg, centrum: LINJE_C });
        svar[`linje-efter-${namn}`] = await mat(pg, { foere: false, zoom: 17, bg, centrum: LINJE_C });
      }
      if (SKRIV) {
        fs.mkdirSync(SKRIV, { recursive: true });
        for (const [k, v] of Object.entries(svar)) fs.writeFileSync(path.join(SKRIV, `raa-${k}.png`), Buffer.from((v.png as string).split(',')[1], 'base64'));
      }
      // Punktens diameter (px) — median över de punkter som ligger i bild
      const med = (xs: number[]) => { const s = [...xs].sort((a, c) => a - c); return s[Math.floor(s.length / 2)] ?? 0; };
      const bredder = (k: string) => svar[k].punkter.filter((p: any) => p.flid === 6 && p.bredd > 0).map((p: any) => p.bredd);
      const rapport: Record<string, any> = {};
      for (const namn of ['skog', 'hygge']) for (const z of [13, 15, 17]) rapport[`${namn}-${z}`] = { foere: med(bredder(`foere-${namn}-${z}`)), efter: med(bredder(`efter-${namn}-${z}`)) };
      console.log('Punktens diameter i px (före → efter):', JSON.stringify(rapport));
      // 1) Symbolen är 19 px redan vid zoom 13 och ca 32 px vid zoom 15 (samma trappa som appens övriga symboler); före var pricken 13–17 px (diameter) på alla zoomnivåer
      for (const namn of ['skog', 'hygge']) {
        expect(rapport[`${namn}-13`].efter, `${namn} z13`).toBeGreaterThanOrEqual(17);
        expect(rapport[`${namn}-15`].efter, `${namn} z15`).toBeGreaterThanOrEqual(28);
        expect(rapport[`${namn}-15`].efter, `${namn} z15`).toBeLessThanOrEqual(36);
        expect(rapport[`${namn}-17`].efter, `${namn} z17`).toBeGreaterThanOrEqual(44);
        // före var pricken 13–17 px (radie 4–7 + kant) på alla zoomnivåer; nu växer symbolen med zoom, som appens övriga symboler
        for (const [z, faktor] of [[13, 1.3], [15, 1.8], [17, 2.5]] as const) expect(rapport[`${namn}-${z}`].efter, `${namn} z${z}`).toBeGreaterThan(rapport[`${namn}-${z}`].foere * faktor);
      }
      // 2) Symbolen har kulturfärgen (brun) och en vit kant/glyf på både mörk och ljus bakgrund
      for (const namn of ['skog', 'hygge']) {
        const p = svar[`efter-${namn}-15`].punkter.find((q: any) => q.flid === 6);
        expect(p.brun, `${namn}: brun`).toBeGreaterThan(150);
        expect(p.vit, `${namn}: vit kant/glyf`).toBeGreaterThan(40);
      }
      // 3) Alla åtta punkter finns i bild vid zoom 13 på skogsbakgrunden (inget är dolt)
      for (const namn of ['skog', 'hygge']) {
        const ibild = svar[`alla-${namn}-13`].punkter.filter((p: any) => p.x > 8 && p.x < BREDD - 8 && p.y > 8 && p.y < HOJD - 8);
        expect(ibild.length, `${namn}: punkter i bild vid zoom 13`).toBeGreaterThanOrEqual(6);
        for (const p of ibild) expect(p.mitt, `${namn}: punkt ${p.flid} ritad`).toBe(true);
      }
      // 4) Alla lager är synliga
      for (const [id, v] of Object.entries(svar['efter-skog-15'].synlighet)) expect(v, id).toBe('visible');
      // 5) Kvarnrännan: vit kant på båda sidor av den bruna linjen, och bredare än förut
      for (const namn of ['skog', 'hygge']) {
        const efter = svar[`linje-efter-${namn}`], foere = svar[`linje-foere-${namn}`];
        console.log(`Linjens bredd i px (${namn}): före ${foere.linjeBredd} → efter ${efter.linjeBredd}, vit kant ${efter.vitaKanter} px`);
        expect(efter.linjeBredd, namn).toBeGreaterThanOrEqual(6);
        expect(efter.linjeBredd, namn).toBeGreaterThan(foere.linjeBredd * 1.8);
        expect(Math.abs(efter.centrum[0] - 181), namn + ' brun i mitten').toBeLessThan(30);
        expect(efter.vitaKanter, `${namn}: vit kant på båda sidor`).toBeGreaterThanOrEqual(2);
        expect(foere.vitaKanter, `${namn}: förut ingen vit kant`).toBe(0);
      }
      // 6) Träffytan: punkten träffas inom 20 px (44 px diameter), men inte på 28 px; linjen likadant — och rätt kort öppnas
      const e = svar['p4-skog-17'];
      const traffPunkt = Object.fromEntries(e.punktTraff.map((t: any) => [t.d, t.n]));
      expect(traffPunkt[0]).toBeGreaterThan(0); expect(traffPunkt[10]).toBeGreaterThan(0); expect(traffPunkt[20]).toBeGreaterThan(0); expect(traffPunkt[40]).toBe(0);
      // träffytan (44 px) träffar på 20 px men inte på 28 px; symbolen själv är 48 px vid zoom 17 och träffas därför också där
      expect(e.punktTraff.find((t: any) => t.d === 28).lager.filter((x: string) => x.startsWith('trakt-raa-point-hit'))).toEqual([]);
      const l = svar['linje-efter-skog'];
      const traffLinje = Object.fromEntries(l.linjeTraff.map((t: any) => [t.d, t.n]));
      expect(traffLinje[0]).toBeGreaterThan(0); expect(traffLinje[10]).toBeGreaterThan(0); expect(traffLinje[20]).toBeGreaterThan(0); expect(traffLinje[28]).toBe(0); expect(traffLinje[40]).toBe(0);
      // före: en 7 px-prick hade en träffyta på ~7 px
      const f = (await mat(pg, { foere: true, zoom: 17, bg: SKOG, centrum: PUNKT4, flid: 4 })).punktTraff.map((t: any) => [t.d, t.n]);
      console.log('Träffyta före (punkt 4, avstånd px → träffar):', JSON.stringify(f), ' efter:', JSON.stringify(e.punktTraff.map((t: any) => [t.d, t.n])));
      expect(l.kort).toEqual({ rubrik: 'Kvarn', nr: 'Jämshög 1125', lank: 'https://pub.raa.se/visa/objekt/lamning/75a382f6-8278-48b3-9550-20ab0017a243', etiketter: ['Beskrivning', 'Orientering', 'Terräng', 'Skadestatus', 'Antikvarisk bedömning'], kat: 'lamning' });
      expect(e.punktKort).toEqual({ rubrik: 'Husgrund, historisk tid', nr: 'Jämshög 1146' });
    } finally { await b.close(); }
  }, 180000);
});
