// @vitest-environment node
// PLANERARENS PILAR I EGENKONTROLLENS RUNDVY, mätt i RIKTIG Chromium + MapLibre på BONDESKOGS RIKTIGA DATA (prod 2026-12-01).
//
// Martin: "allt ska vara med från vida och våra egna och kommentaren också allt hur ska vi annars kunna kolla så det stämmer."
// Felet var tyst: `kontextFeature` känner bara de två gamla pilsorterna, så Bondeskogs sex kör-upp-pilar ritades aldrig —
// och ingenting sa det. Hur de SER UT är redan mätt för planeringsvyn (lib/fallTradKorUpp.hytt.test.ts, samma byggare och
// samma bilder); vad som mäts HÄR är egenkontrollens egen kedja: prod-markeringarna → `pilarUr` → `pilKallor` → `pilLager`
// → pixlar på kartan. lib-koden buntas med esbuild och körs i webbläsaren (inga kopior).
//
// PILAR_SKRIV=<mapp> sparar skärmbilderna. Finns ingen Chromium hoppas mätningen över.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { hittaChromium, KARTA_ARGS } from './testStod/chromium';

const CHROMIUM = hittaChromium(KARTA_ARGS);
const MAPLIBRE = path.join(process.cwd(), 'node_modules/maplibre-gl/dist');
const FIX = JSON.parse(fs.readFileSync('lib/__fixtures__/egenkontroll_pilar_bondeskog_2026-12-01.json', 'utf8'));

function buntaLib(): string {
  const mapp = fs.mkdtempSync(path.join(os.tmpdir(), 'ekpilar-'));
  const ingang = path.join(mapp, 'entry.ts');
  fs.writeFileSync(ingang, `export * from ${JSON.stringify(path.join(process.cwd(), 'lib', 'egenkontrollPilar'))};`);
  const ut = path.join(mapp, 'lib.js');
  const esbuild = createRequire(import.meta.url)('esbuild');
  esbuild.buildSync({ entryPoints: [ingang], bundle: true, format: 'iife', globalName: 'lib', outfile: ut, logLevel: 'error' });
  return ut;
}

type Matning = { punkter: Record<string, number[][]>; antal: { trad: number; korUpp: number; ord: number } };

/** Ritar pilarna med rundvyns EGNA funktioner och läser pixeln i varje mätpunkt. `tandLager` tomt = inget tänds (allt läggs till som i rundvyn). */
async function rita(
  markeringar: unknown[], punkter: Record<string, [number, number][]>, bild?: string, maxZoom = 18,
): Promise<Matning> {
  const b = await CHROMIUM!.launch({});
  try {
    const pg = await b.newPage({ viewport: { width: 1000, height: 700 }, deviceScaleFactor: 1 });
    await pg.setContent('<!doctype html><html><head><meta charset="utf-8"><style>html,body,#m{margin:0;height:100%}</style></head><body><div id="m"></div></body></html>');
    await pg.addStyleTag({ path: path.join(MAPLIBRE, 'maplibre-gl.css') });
    await pg.addScriptTag({ path: path.join(MAPLIBRE, 'maplibre-gl.js') });
    await pg.addScriptTag({ path: buntaLib() });
    const ut = await pg.evaluate(async (p: any) => {
      const L = (window as any).lib; const ml = (window as any).maplibregl;
      const alla: number[][] = Object.values(p.punkter).flat() as number[][];
      const lo = alla.map((x) => x[0]), la = alla.map((x) => x[1]);
      const map = new ml.Map({
        container: 'm', center: [lo[0], la[0]], zoom: 15, fadeDuration: 0, attributionControl: false,
        canvasContextAttributes: { preserveDrawingBuffer: true },
        style: { version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#1f3316' } }] },
      });
      await new Promise((r) => map.on('load', r));
      map.fitBounds([[Math.min(...lo), Math.min(...la)], [Math.max(...lo), Math.max(...la)]], { padding: 80, animate: false, maxZoom: p.maxZoom });

      // EXAKT rundvyns ordning: bilderna FÖRE lagren (ett symbollager utan sin bild ritar ingenting), sedan källorna och lagren.
      const add = (namn: string, c: HTMLCanvasElement, pr: number) => {
        const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height);
        map.addImage(namn, { width: c.width, height: c.height, data: new Uint8Array(d.data.buffer) }, { pixelRatio: pr });
      };
      for (const b2 of L.PIL_BILDER) add(b2.namn, b2.rita(), b2.pixelRatio);
      // Origot: rundvyn räknar x/y → lat/lon. Bondeskogs pilar har lng/lat, så den används bara av fällträden med enbart x/y.
      const svg = (x: number, y: number) => ({ lat: 56.2 + y / 111320, lon: 15.3 + x / 60000 });
      const kallor = L.pilKallor(L.pilarUr(p.markeringar, svg));
      map.addSource(L.PIL_KORUPP_KALLA, { type: 'geojson', data: kallor.korUpp });
      map.addSource(L.PIL_TRAD_KALLA, { type: 'geojson', data: kallor.trad });
      for (const l of L.pilLager()) map.addLayer(l);
      await new Promise((r) => { map.once('idle', r); map.triggerRepaint(); });

      const c = map.getCanvas(); const t = document.createElement('canvas'); t.width = c.width; t.height = c.height;
      const g = t.getContext('2d')!; g.drawImage(c, 0, 0);
      const res: Record<string, number[][]> = {};
      for (const [id, q] of Object.entries(p.punkter) as [string, number[][]][]) {
        res[id] = q.map((pt) => {
          const o = map.project(pt);
          if (o.x < 2 || o.y < 2 || o.x > c.width - 3 || o.y > c.height - 3) return null;
          return Array.from(g.getImageData(Math.round(o.x), Math.round(o.y), 1, 1).data.slice(0, 3));
        }).filter((x: any) => x) as number[][];
      }
      return {
        punkter: res,
        antal: {
          trad: kallor.trad.features.length,
          korUpp: kallor.korUpp.features.filter((f: any) => f.properties.slag === 'linje').length,
          ord: kallor.korUpp.features.filter((f: any) => f.properties.slag === 'ord').length,
        },
      };
    }, { markeringar, punkter, maxZoom });
    if (bild && process.env.PILAR_SKRIV) {
      fs.mkdirSync(process.env.PILAR_SKRIV, { recursive: true });
      await pg.screenshot({ path: path.join(process.env.PILAR_SKRIV, `${bild}.png`) });
    }
    return ut as Matning;
  } finally { await b.close(); }
}

const arLjus = (c: number[]) => c[0] > 190 && c[1] > 190 && c[2] > 190;
const arBakgrund = (c: number[]) => c[1] > c[0] && c[1] > c[2] && c[0] < 80;
const andel = (fk: number[][], f: (c: number[]) => boolean) => fk.filter(f).length / Math.max(1, fk.length);

/** Punkten `t` (0–1) längs pilen. 0,5 = mitten, där ordet står när pilen har ett skäl. */
const langs = (m: any, t: number): [number, number] => [m.lng + (m.lng2 - m.lng) * t, m.lat + (m.lat2 - m.lat) * t];
const mittPil = (m: any): [number, number] => langs(m, 0.5);

describe.skipIf(!CHROMIUM)('Bondeskogs kör-upp-pilar ritas i rundvyn — riktig Chromium + MapLibre', () => {
  const pilar: any[] = FIX.koruppbacka_bondeskog;
  const trad: any[] = FIX.fellingtree_arvidstorp;

  it('alla sex pilarna ritas, och de fyra med skäl bär ordet mitt på sig', async () => {
    const utanSkal = pilar.filter((m: any) => m.skal === 'inget');
    const medSkal = pilar.filter((m: any) => m.skal !== 'inget');
    const r = await rita(pilar, { fri: utanSkal.map(mittPil), ord: medSkal.map(mittPil) }, 'bondeskog-koruppbacka');
    expect(r.antal.korUpp, 'sex pilar ur prod-datan').toBe(6);
    expect(r.antal.ord, 'fyra av dem bär skälet "blött" — ordet ritas').toBe(4);
    // Utan skäl står inget ord i vägen: där ÄR mittpunkten pilens vita linje.
    expect(r.punkter.fri.length).toBe(2);
    expect(andel(r.punkter.fri, arLjus), 'pilens linje ritas ljus').toBe(1);
    // Med skäl ligger ordet ("BLÖTT", med tjock mörk kant) exakt på mittpunkten — alltså aldrig bakgrund, men inte heller nödvändigtvis vitt.
    expect(r.punkter.ord.length).toBe(4);
    expect(andel(r.punkter.ord, arBakgrund), 'ordet ritades inte').toBe(0);
  });

  it('...och linjen går hela vägen: ljus i båda ändarna av en pil (inzoomat, bortom ordet)', async () => {
    const en = pilar.filter((m: any) => m.skal === 'blott').slice(0, 1);
    // EN pil fyller skärmen (maxZoom 22): ordet har fast storlek på skärmen, så 10 % och 90 % längs pilen ligger utanför det.
    const r = await rita(en, { lang: [langs(en[0], 0.1), langs(en[0], 0.9)] }, 'bondeskog-en-pil', 22);
    expect(r.antal.korUpp).toBe(1);
    expect(r.punkter.lang.length).toBe(2);
    expect(andel(r.punkter.lang, arLjus), 'linjen ritas ljus hela vägen').toBe(1);
  });

  it('kontrollen av kontrollen: en punkt 100 m bort från varje pil är bakgrund', async () => {
    const bort = pilar.map((m: any): [number, number] => [m.lng + 0.0016, m.lat + 0.0009]);
    const r = await rita(pilar, { bort }, 'bondeskog-bakgrund');
    expect(r.punkter.bort.length).toBe(6);
    expect(andel(r.punkter.bort, arBakgrund), 'något ritades där ingen pil finns').toBeGreaterThan(0.8);
  });

  it('Arvidstorps fällträd ritas som en symbol på stubben', async () => {
    const r = await rita(trad, { stubbe: trad.map((m: any): [number, number] => [m.lng, m.lat]) }, 'arvidstorp-falltrad');
    expect(r.antal.trad).toBe(2);
    expect(r.punkter.stubbe.length).toBe(2);
    // Stubben ligger i trädets nedre del: något ritas där, alltså inte den syntetiska skogen.
    expect(andel(r.punkter.stubbe, arBakgrund), 'trädet ritades inte').toBeLessThan(0.5);
  });

  it('inga pilar i markeringarna → inga lager ritar något (ingen tom källa som färgar kartan)', async () => {
    const inga = [{ id: 1, isArrow: true, arrowType: 'fellingdirection', lng: 15.3565, lat: 56.6592, angle: 10 }];
    const r = await rita(inga, { mitt: pilar.map(mittPil) }, 'inga-pilar');
    expect(r.antal.korUpp).toBe(0);
    expect(r.antal.trad).toBe(0);
    expect(andel(r.punkter.mitt, arBakgrund), 'något ritades fast det inte finns några pilar').toBeGreaterThan(0.9);
  });
});
