// @vitest-environment node
// PLANERARENS KOMMENTARER PÅ RUNDVYNS KARTA — RITADE I RIKTIG CHROMIUM + MAPLIBRE (2026-12-01).
//
// Varför en webbläsare: jsdom räknar aldrig ut en layout och ritar ingen karta, så ett grönt lib-test säger ingenting om att
// bubblan SYNS. Och den fällan är verklig här: egenkontrollens rundvy ritar sina symboler ur TVÅ källor (`ek-kontext` och
// `ek-punkter` — en markering som ÄR en kontrollpunkt dras bort ur kontexten), så ETT hörnlager hade ritat bubblan på hälften
// av dem. Mätt i prod 2026-12-01: 50 av 87 `marker:`-kommentarer sitter på symboler, fördelade över båda källorna.
//
// Mäts med de RIKTIGA funktionerna (buntade med esbuild): `kommentarHornLager`, `kommentarFriLager`, `laggTillTeckenBilder`.
// EK_KOMMENTAR_SKRIV=<mapp> sparar bilderna.
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { build } from 'esbuild';
import { describe, expect, it } from 'vitest';
import { hittaChromium, KARTA_ARGS } from './testStod/chromium';

const CHROMIUM = hittaChromium(KARTA_ARGS);
const MAPLIBRE = path.join(process.cwd(), 'node_modules/maplibre-gl/dist');
const ORIGIN = 'https://ekkommentar.invalid';
const SKRIV = process.env.EK_KOMMENTAR_SKRIV;

async function bunta(): Promise<string> {
  const r = await build({
    stdin: {
      contents: `import * as EK from './lib/egenkontrollKommentar'; import * as T from './lib/kommentarTecken'; window.EKK = { EK, T };`,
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

/** Rutan runt en punkt i skärmpixlar, räknad i sidan — pixlarna läses bara där bubblan kan ligga. */
const RUTA = 46;

type Rakning = { vit: number; orange: number };

describe.skipIf(!CHROMIUM)('Kommentarbubblan i rundvyn — riktig Chromium + MapLibre, pixlar', () => {
  it('hörnbubblan ritas från BÅDA symbolkällorna, Viktigt är orange, och en symbol utan kommentar får ingen bubbla', async () => {
    const lib = await bunta();
    const b = await CHROMIUM!.launch({});
    try {
      const pg = await (await b.newContext({ viewport: { width: 700, height: 420 } })).newPage();
      await nyKarta(pg, lib);
      const r = await pg.evaluate(async (a: any) => {
        const W = window as any; const { EK, T } = W.EKK;
        document.getElementById('m')!.innerHTML = '';
        const map = new W.maplibregl.Map({
          container: 'm', center: [15.0, 57.0], zoom: 17, fadeDuration: 0, preserveDrawingBuffer: true, attributionControl: false,
          style: { version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#3d4a2c' } }] },
        });
        await new Promise((r) => map.on('load', r));

        // Symbolbilden: en grå fyrkant. Vi mäter bubblan i hörnet, inte symbolen (den kommer ur lib/marker-icons).
        const px = 64; const data = new Uint8Array(px * px * 4);
        for (let i = 0; i < data.length; i += 4) { data[i] = 90; data[i + 1] = 90; data[i + 2] = 90; data[i + 3] = 255; }
        map.addImage('marker-eternitytree', { width: px, height: px, data });

        // De riktiga bubbelbilderna.
        T.laggTillTeckenBilder(map);

        // Fyra symboler i rad: kontext med kommentar, kontext med Viktigt, kontrollpunkt med kommentar, kontext UTAN.
        const steg = 0.0006;
        const pt = (i: number, p: Record<string, unknown>) => ({ type: 'Feature', properties: { type: 'eternitytree', ...p }, geometry: { type: 'Point', coordinates: [15.0 - steg * 1.5 + steg * i, 57.0] } });
        map.addSource(a.kontext, { type: 'geojson', data: { type: 'FeatureCollection', features: [
          pt(0, { id: 'a', kommentar: 'text', kommentarNyckel: 'marker:a' }),
          pt(1, { id: 'b', kommentar: 'viktigt', kommentarNyckel: 'marker:b' }),
          pt(3, { id: 'd' }),
        ] } });
        map.addSource(a.kontroll, { type: 'geojson', data: { type: 'FeatureCollection', features: [
          pt(2, { id: 'c', kommentar: 'text', kommentarNyckel: 'marker:c' }),
        ] } });

        // Symbollagren (en per källa) — bara för att bubblan ska ligga där symbolen ligger.
        for (const [id, kalla] of [['sym-k', a.kontext], ['sym-p', a.kontroll]] as const) {
          map.addLayer({ id, type: 'symbol', source: kalla, layout: { 'icon-image': ['concat', 'marker-', ['get', 'type']], 'icon-size': 0.5, 'icon-allow-overlap': true } });
        }
        // De RIKTIGA hörnlagren: ett per källa.
        for (const spec of EK.kommentarHornLager()) map.addLayer(spec);

        await new Promise((r) => { map.once('idle', r); map.triggerRepaint(); });

        const cn = map.getCanvas();
        const c = document.createElement('canvas'); c.width = cn.width; c.height = cn.height;
        const ctx = c.getContext('2d')!; ctx.drawImage(cn, 0, 0);
        const skala = cn.width / map.getContainer().clientWidth;

        // Räknar vita och orange pixlar i en ruta runt varje symbol.
        const rakna = (lngLat: [number, number]) => {
          const p = map.project(lngLat);
          const x0 = Math.max(0, Math.round((p.x - a.ruta) * skala)), x1 = Math.min(c.width, Math.round((p.x + a.ruta) * skala));
          const y0 = Math.max(0, Math.round((p.y - a.ruta) * skala)), y1 = Math.min(c.height, Math.round((p.y + a.ruta) * skala));
          const d = ctx.getImageData(x0, y0, Math.max(1, x1 - x0), Math.max(1, y1 - y0)).data;
          let vit = 0, orange = 0;
          for (let i = 0; i < d.length; i += 4) {
            const [R, G, B] = [d[i], d[i + 1], d[i + 2]];
            if (R > 225 && G > 225 && B > 225) vit++;
            else if (R > 210 && G > 120 && G < 190 && B < 90) orange++;   // FARG.orange #ff9f0a
          }
          return { vit, orange };
        };

        const x = (i: number): [number, number] => [15.0 - steg * 1.5 + steg * i, 57.0];
        return { kontext: rakna(x(0)), viktigt: rakna(x(1)), kontroll: rakna(x(2)), utan: rakna(x(3)) };
      }, { kontext: 'ek-kontext', kontroll: 'ek-punkter', ruta: RUTA });

      if (SKRIV) { mkdirSync(SKRIV, { recursive: true }); await pg.screenshot({ path: path.join(SKRIV, 'ek-kommentar-horn.png') }); console.log(JSON.stringify(r)); }

      // Kontextens symbol: en vit bubbla i hörnet.
      expect((r as any).kontext.vit, 'kontextens symbol får ingen bubbla (källan ek-kontext)').toBeGreaterThan(40);
      // KONTROLLPUNKTENS symbol: samma bubbla, andra källan. Utan ett andra hörnlager är den här noll.
      expect((r as any).kontroll.vit, 'kontrollpunktens symbol får ingen bubbla (källan ek-punkter)').toBeGreaterThan(40);
      // Viktigt: orange bubbla, inte vit.
      expect((r as any).viktigt.orange, 'Viktigt-bubblan är inte orange').toBeGreaterThan(40);
      expect((r as any).viktigt.vit, 'Viktigt-bubblan ritas som en vanlig vit bubbla').toBeLessThan((r as any).viktigt.orange / 2);
      // Utan kommentar: ingen bubbla alls (filtret).
      expect((r as any).utan.vit, 'en symbol utan kommentar fick en bubbla').toBeLessThan(10);
      expect((r as any).utan.orange, 'en symbol utan kommentar fick en orange bubbla').toBeLessThan(10);
    } finally { await b.close(); }
  }, 180000);

  it('den fristående bubblan ritas över ytans namn och under den finns en osynlig träffyta som går att trycka på', async () => {
    const lib = await bunta();
    const b = await CHROMIUM!.launch({});
    try {
      const pg = await (await b.newContext({ viewport: { width: 700, height: 420 } })).newPage();
      await nyKarta(pg, lib);
      const r = await pg.evaluate(async (a: any) => {
        const W = window as any; const { EK, T } = W.EKK;
        document.getElementById('m')!.innerHTML = '';
        const map = new W.maplibregl.Map({
          container: 'm', center: [15.0, 57.0], zoom: 16, fadeDuration: 0, preserveDrawingBuffer: true, attributionControl: false,
          style: { version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#3d4a2c' } }] },
        });
        await new Promise((r) => map.on('load', r));
        T.laggTillTeckenBilder(map);

        // En egen yta och en egen linje, båda med kommentar — punkterna byggs av den RIKTIGA `teckenPunkter`.
        const ring: [number, number][] = [[14.999, 56.9995], [15.001, 56.9995], [15.001, 57.0005], [14.999, 57.0005], [14.999, 56.9995]];
        const linje: [number, number][] = [[14.9985, 57.0012], [15.0015, 57.0012]];
        const geo = T.teckenPunkter({
          nycklar: new Set(['marker:yta', 'marker:linje']),
          viktigt: new Set<string>(),
          egna: EK.teckenEgna([
            { nyckel: 'marker:yta', feature: { properties: { id: 'yta', kind: 'zon' }, geometry: { type: 'Polygon', coordinates: [ring] } } },
            { nyckel: 'marker:linje', feature: { properties: { id: 'linje', kind: 'linje' }, geometry: { type: 'LineString', coordinates: linje } } },
          ]),
        });

        map.addSource(a.kalla, { type: 'geojson', data: geo });
        for (const spec of EK.kommentarFriLager()) map.addLayer(spec);
        await new Promise((r) => { map.once('idle', r); map.triggerRepaint(); });

        const cn = map.getCanvas();
        const c = document.createElement('canvas'); c.width = cn.width; c.height = cn.height;
        const ctx = c.getContext('2d')!; ctx.drawImage(cn, 0, 0);
        const d = ctx.getImageData(0, 0, c.width, c.height).data;
        let vit = 0;
        for (let i = 0; i < d.length; i += 4) if (d[i] > 225 && d[i + 1] > 225 && d[i + 2] > 225) vit++;

        // Träffytan: ett tryck på bubblans plats ska träffa träffyte-lagret och bära nyckeln.
        const traff = (lngLat: [number, number], lyft: number) => {
          const p = map.project(lngLat);
          const f = map.queryRenderedFeatures([p.x, p.y - lyft], { layers: a.traffIdn });
          return f.map((x: any) => String(x.properties?.id ?? '')).filter((x: string) => x !== '');
        };
        const ytPunkt = geo.features.find((f: any) => f.properties.id === 'marker:yta')!.geometry.coordinates;
        const linjePunkt = geo.features.find((f: any) => f.properties.id === 'marker:linje')!.geometry.coordinates;
        return {
          vit,
          antal: geo.features.length,
          ovanNamn: geo.features.map((f: any) => [f.properties.id, f.properties.ovanNamn]),
          traffYta: traff(ytPunkt, T.TECKEN_OVAN_LYFT_PX),
          traffLinje: traff(linjePunkt, 0),
        };
      }, { kalla: 'ek-kommentar', traffIdn: ['ek-kommentar-traff', 'ek-kommentar-traff-ovan'] });

      if (SKRIV) { mkdirSync(SKRIV, { recursive: true }); await pg.screenshot({ path: path.join(SKRIV, 'ek-kommentar-fri.png') }); console.log(JSON.stringify(r)); }

      expect((r as any).antal, 'teckenPunkter gav inte en punkt per sak').toBe(2);
      // Ytans bubbla lyfts 22 px över namnet, linjens står rakt på linjen.
      expect((r as any).ovanNamn).toEqual([['marker:yta', true], ['marker:linje', false]]);
      expect((r as any).vit, 'de fristående bubblorna ritas inte').toBeGreaterThan(80);
      // Varje bubbla går att trycka på — annars öppnar trycket ytan under i stället för kommentaren.
      expect((r as any).traffYta, 'ytans bubbla har ingen träffyta').toContain('marker:yta');
      expect((r as any).traffLinje, 'linjens bubbla har ingen träffyta').toContain('marker:linje');
    } finally { await b.close(); }
  }, 180000);
});
