// @vitest-environment node
// VIDAS LAGER I EGENKONTROLLENS RUNDVY — RITADE I RIKTIG CHROMIUM + MAPLIBRE (2026-12-01).
//
// Felet som rättas: rundvyn ritade Vidas traktgräns som en VIT STRECKAD linje och inget annat av Vidas leverans. Martin med
// Bondeskog på skärmen: "det blir ju inte som det ser ut i planeringsvyn". Hänsynsytorna, nyckelbiotoperna, fornlämningarna,
// avläggen och basvägarna fanns inte på kartan — och hänsynen är det besiktaren ska granska.
//
// jsdom räknar aldrig ut en layout och ritar ingen karta, så ett grönt lib-test säger ingenting om vad som SYNS. Här ritas
// lagren ur `vidaKartLager()` med `vidaFeatures()` på Hålabäck au 2025:s RIKTIGA Vida-geometri ur prod (2 traktdelar, 3
// hänsynsytor, 2 "Övrigt" (TYP 71), 4 nyckelbiotoper, 7 RAÄ-ytor, 7 RAÄ-punkter, 1 RAÄ-linje, 2 avlägg, 2 larmkoordinater)
// och pixlarna mäts: snitseln ska vara röd OCH gul, hänsynen grön, RAÄ-ytan brun, och med lagret släckt ska duken vara
// exakt bakgrunden. Finns ingen Chromium hoppas mätningen över. VIDA_SKRIV=<mapp> sparar bilderna.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { VIDA_KALLA, vidaFeatures, vidaKartLager, vidaKartLagerIdn } from './egenkontrollVidaLager';
import { snedstreckBild, snedstreckId, SNEDSTRECK_GRUPPER } from './ytaStil';
import { hittaChromium, KARTA_ARGS } from './testStod/chromium';
import HALABACK from './__fixtures__/halaback_au2025_vida_lager.json';

const CHROMIUM = hittaChromium(KARTA_ARGS);
const MAPLIBRE = path.join(process.cwd(), 'node_modules/maplibre-gl/dist');
const BG = '#3d4a2c';   // skogston, som rundvyns bakgrund under rutorna

type Rakning = { total: number; rod: number; gul: number; gron: number; brun: number; vit: number; avvikande: number };

/**
 * Ritar Vidas lager på Hålabäcks geometri och räknar pixlar. `tand` = lagervalet; false = allt släckt (kartan ska då vara
 * exakt bakgrunden, som en förare som stängt av Vidas lager i menyn).
 */
async function mat(tand: boolean, skrivTill?: string): Promise<Rakning> {
  const b = await CHROMIUM!.launch({});
  try {
    const pg = await b.newPage({ viewport: { width: 900, height: 700 } });
    await pg.setContent('<!doctype html><html><head><meta charset="utf-8"><style>html,body,#m{margin:0;height:100%}</style></head><body><div id="m"></div></body></html>');
    await pg.addStyleTag({ path: path.join(MAPLIBRE, 'maplibre-gl.css') });
    await pg.addScriptTag({ path: path.join(MAPLIBRE, 'maplibre-gl.js') });

    const data = vidaFeatures((HALABACK as any).features);
    const monster = SNEDSTRECK_GRUPPER.map((g) => {
      const bild = snedstreckBild(g);
      return { id: snedstreckId(g), bredd: bild.width, hojd: bild.height, data: Array.from(bild.data) };
    });

    const svar = await pg.evaluate(async (a: any) => {
      const el = document.getElementById('m')!; el.innerHTML = '';
      const map = new (window as any).maplibregl.Map({
        container: 'm', center: a.mitt, zoom: a.zoom, fadeDuration: 0, preserveDrawingBuffer: true, attributionControl: false,
        style: { version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': a.bg } }] },
      });
      await new Promise((r) => map.on('load', r));

      // Snedstrecksmönstren: samma bilder som rundvyn registrerar (lib/ytaStil).
      for (const m of a.monster) {
        map.addImage(m.id, { width: m.bredd, height: m.hojd, data: new Uint8Array(m.data) });
      }
      // Avläggssymbolen: en enkel vit ruta räcker — vi mäter att punkten RITAS, inte hur symbolen ser ut (den kommer ur
      // lib/marker-icons och mäts av planeringsvyns egna tester).
      const px = 16; const cv = document.createElement('canvas'); cv.width = px; cv.height = px;
      const c2 = cv.getContext('2d')!; c2.fillStyle = '#ffffff'; c2.fillRect(0, 0, px, px);
      map.addImage('marker-landing', { width: px, height: px, data: new Uint8Array(c2.getImageData(0, 0, px, px).data) });
      for (const namn of ['raa-lamning', 'raa-fornlamning', 'raa-r', 'kraftledning-stolpe']) {
        map.addImage(namn, { width: px, height: px, data: new Uint8Array(c2.getImageData(0, 0, px, px).data) });
      }

      map.addSource(a.kalla.geo, { type: 'geojson', data: a.data.geo });
      map.addSource(a.kalla.delar, { type: 'geojson', data: a.data.delar });
      map.addSource(a.kalla.etikett, { type: 'geojson', data: a.data.etikett });
      for (const spec of a.lager) map.addLayer(spec);
      // Lagervalet: rundvyn tänder och släcker ALLA Vidas lager med en knapp.
      for (const id of a.idn) map.setLayoutProperty(id, 'visibility', a.tand ? 'visible' : 'none');

      await new Promise((r) => { map.once('idle', r); map.triggerRepaint(); });
      const cn = map.getCanvas();
      const c = document.createElement('canvas'); c.width = cn.width; c.height = cn.height;
      const ctx = c.getContext('2d')!; ctx.drawImage(cn, 0, 0);
      const d = ctx.getImageData(0, 0, c.width, c.height).data;

      const bgRgb = [0x3d, 0x4a, 0x2c];
      const r: any = { total: 0, rod: 0, gul: 0, gron: 0, brun: 0, vit: 0, avvikande: 0 };
      for (let i = 0; i < d.length; i += 4) {
        const [R, G, B] = [d[i], d[i + 1], d[i + 2]];
        r.total++;
        const avviker = Math.abs(R - bgRgb[0]) + Math.abs(G - bgRgb[1]) + Math.abs(B - bgRgb[2]) > 18;
        if (!avviker) continue;
        r.avvikande++;
        if (R > 150 && G < 110 && B < 110) r.rod++;
        else if (R > 190 && G > 140 && B < 110) r.gul++;
        else if (G > R + 25 && G > B + 25) r.gron++;
        else if (R > G + 25 && G > B + 10 && R < 200) r.brun++;
        else if (R > 215 && G > 215 && B > 215) r.vit++;
      }
      return r;
    }, {
      mitt: HALABACK_MITT, zoom: 13.4, bg: BG, kalla: VIDA_KALLA, data, lager: vidaKartLager(), idn: vidaKartLagerIdn(), tand, monster,
    });

    if (skrivTill) { fs.mkdirSync(skrivTill, { recursive: true }); await pg.screenshot({ path: path.join(skrivTill, `vida-${tand ? 'tand' : 'slackt'}.png`) }); }
    return svar as Rakning;
  } finally { await b.close(); }
}

/** Mitten av Hålabäcks traktdelar — räknad ur fixturen, inte skriven av för hand. */
const HALABACK_MITT = (() => {
  const pts: [number, number][] = [];
  const samla = (c: any): void => {
    if (typeof c?.[0] === 'number') { pts.push([c[0], c[1]]); return; }
    for (const x of c ?? []) samla(x);
  };
  for (const f of (HALABACK as any).features) if (f.properties?._lager === 'L_TRAKTDEL') samla(f.geometry?.coordinates);
  const lng = pts.map((p) => p[0]); const lat = pts.map((p) => p[1]);
  return [(Math.min(...lng) + Math.max(...lng)) / 2, (Math.min(...lat) + Math.max(...lat)) / 2];
})();

describe.skipIf(!CHROMIUM)('Vidas lager i rundvyn — riktig Chromium + MapLibre, pixlar', () => {
  it('TÄNT: snitseln är röd OCH gul (inte vit streckad), hänsynen grön, RAÄ-ytan brun', async () => {
    const m = await mat(true, process.env.VIDA_SKRIV);
    if (process.env.VIDA_SKRIV) console.log('tänt', JSON.stringify(m));
    // Snitseln: BÅDA färgerna måste finnas. Fanns bara en vore gränsen enfärgad, och fanns ingen vore den vit som förut.
    expect(m.rod, 'traktgränsens röda snitsel saknas').toBeGreaterThan(300);
    expect(m.gul, 'traktgränsens gula streck saknas').toBeGreaterThan(150);
    // Hänsyn och nyckelbiotop: grön fyllning + snedstreck. Det här är hela poängen med ändringen.
    expect(m.gron, 'Vidas hänsynsytor och nyckelbiotoper ritas inte').toBeGreaterThan(2000);
    // RAÄ-ytan (fornlämning) i kulturfärgen.
    expect(m.brun, 'RAÄ-ytan ritas inte i kulturfärgen').toBeGreaterThan(200);
  }, 120000);

  it('SLÄCKT: duken är exakt bakgrunden — en förare som stängt av Vidas lager får en ren karta', async () => {
    const m = await mat(false, process.env.VIDA_SKRIV);
    if (process.env.VIDA_SKRIV) console.log('släckt', JSON.stringify(m));
    expect(m.avvikande, 'något ritas fast varje Vida-lager är släckt').toBe(0);
  }, 120000);
});
