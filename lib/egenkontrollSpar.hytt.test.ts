// EGENKONTROLLENS hyttspår mätt i RIKTIG Chromium + MapLibre med rundvyns EGNA funktioner (hamtaHyttspar-kedjans korsparLinjer →
// sparKallor → sparLager) på Edestads riktiga spår. Martin 2026-12-01, efter förhandsvisningen av Bondeskog: "det blir ju inte som
// det ser ut i planeringsvyn där är skotaren spår vita" / "det ska se ut som i planeringsvyn inget annat är du med".
//
// Det som fick gå sönder tyst före den här mätningen: rundvyn hade en EGEN stil (tunn linje med vit kant, skotaren streckad grön) och
// en EGEN utjämning som kortade spåret 40–47 %. Samma data såg alltså annorlunda ut här än i hytten, och ingen test sa det.
//
// Mäter i pixlar: skördarens band LILA, den VITA mittlinjen där skotaren kört i bandet, skotarens EGET LJUSA band där skördaren inte
// kört, att lagren startar SLÄCKTA (standarden lägger inget på kartan), och att mittlinjen är borta när bara skördaren är på.
// Bakgrunden är syntetisk (nätverket nås inte härifrån).
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { hittaChromium, KARTA_ARGS } from './testStod/chromium';
import { korsparLinjer, type Koord } from './korspar';
import { SPAR_KALLA, SPAR_MITT_LAGER_ID, sparKallor, sparLager, sparLagerIdn } from './egenkontrollkarta';

const CHROMIUM = hittaChromium(KARTA_ARGS);
const MAPLIBRE = path.join(process.cwd(), 'node_modules/maplibre-gl/dist/maplibre-gl.js');

/** Fixturen är packad som deltan (samma avkodning som lib/korsparLager.hytt.test.ts). */
const dec = (d: any) => {
  let la = d.la0, lo = d.lo0;
  return d.deltas.split(' ').map((s: string, i: number) => {
    const [a, b] = s.split(',').map(Number); la += a; lo += b;
    return { lat: la / 1e6, lng: lo / 1e6, tid: String(i) };
  });
};
/** Rundvyns egen kedja: hamtaHyttspar kör korsparLinjer per dag och ger {lat,lng}-linjer. */
const rollLinjer = (f: string): { lat: number; lng: number }[][] =>
  JSON.parse(fs.readFileSync(path.join(process.cwd(), 'lib/__fixtures__', f), 'utf8')).dagar
    .flatMap((d: any) => korsparLinjer(dec(d)))
    .map((l: Koord[]) => l.map(([lng, lat]) => ({ lat, lng })));

/**
 * Ritar källorna och lagren i en riktig karta och läser pixeln i varje mätpunkt. `tand` är lagrens id som sätts synliga EFTER att de
 * lagts till — exakt som RundKartas lagereffekt gör (allt läggs till släckt, menyn tänder).
 */
async function rita(
  kallor: Record<string, any[]>, lager: any[], tand: string[], punkter: Record<string, Koord[]>,
): Promise<Record<string, number[][]>> {
  const b = await CHROMIUM!.launch({});
  try {
    const pg = await b.newPage({ viewport: { width: 1000, height: 700 }, deviceScaleFactor: 1 });
    await pg.addInitScript('window.__name=(f)=>f');
    await pg.setContent('<!doctype html><html><head><meta charset="utf-8"><style>html,body,#m{margin:0;height:100%}</style></head><body><div id="m"></div></body></html>');
    await pg.addScriptTag({ path: MAPLIBRE });
    await pg.evaluate('window.__name=(f)=>f');
    return await pg.evaluate(async (p: any) => {
      const ml = (window as any).maplibregl;
      const alla: number[][] = Object.values(p.punkter).flat() as number[][];
      const lo = alla.map((x) => x[0]), la = alla.map((x) => x[1]);
      const map = new ml.Map({
        container: 'm', center: [0, 0], zoom: 14, fadeDuration: 0, attributionControl: false,
        canvasContextAttributes: { preserveDrawingBuffer: true },
        style: { version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#1f3316' } }] },
      });
      await new Promise((r) => map.on('load', r));
      map.fitBounds([[Math.min(...lo), Math.min(...la)], [Math.max(...lo), Math.max(...la)]], { padding: 60, animate: false, maxZoom: 19 });
      for (const [id, f] of Object.entries(p.kallor)) map.addSource(id, { type: 'geojson', data: { type: 'FeatureCollection', features: f } });
      for (const l of p.lager) map.addLayer(l);
      for (const id of p.tand) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'visible');
      await new Promise((r) => { map.once('idle', r); map.triggerRepaint(); });
      const c = map.getCanvas(); const t = document.createElement('canvas'); t.width = c.width; t.height = c.height;
      const g = t.getContext('2d')!; g.drawImage(c, 0, 0);
      const ut: Record<string, number[][]> = {};
      for (const [id, q] of Object.entries(p.punkter) as [string, number[][]][]) {
        ut[id] = q.map((pt) => {
          const o = map.project(pt);
          if (o.x < 2 || o.y < 2 || o.x > c.width - 3 || o.y > c.height - 3) return null;
          return Array.from(g.getImageData(Math.round(o.x), Math.round(o.y), 1, 1).data.slice(0, 3));
        }).filter((x: any) => x) as number[][];
      }
      return ut;
    }, { kallor, lager, tand, punkter });
  } finally { await b.close(); }
}

const arLila = (c: number[]) => c[0] > 120 && c[2] > 170 && c[1] < 150 && c[2] - c[1] > 60;
const arLjus = (c: number[]) => c[0] > 190 && c[1] > 190 && c[2] > 190;
const arBakgrund = (c: number[]) => c[1] > c[0] && c[1] > c[2] && c[0] < 80;   // den syntetiska skogen
const andel = (fk: number[][], f: (c: number[]) => boolean) => fk.filter(f).length / Math.max(1, fk.length);
const mitt = (ls: Koord[][]) => ls.map((l) => l[Math.floor(l.length / 2)]);

describe.skipIf(!CHROMIUM)('Egenkontrollens hyttspår ser ut som i planeringsvyn — riktig Chromium + MapLibre', () => {
  const skordar = rollLinjer('korspar_edestad_skordare_2026-11-20.json');
  const skotar = rollLinjer('korspar_edestad_skotare_2026-11-19.json');
  const spar = [{ roll: 'skordare' as const, linjer: skordar }, { roll: 'skotare' as const, linjer: skotar }];
  const lager = [...sparLager('skordare'), ...sparLager('skotare')];
  const kallor = () => {
    const k = sparKallor(spar);
    return { [SPAR_KALLA.skordare]: k.skordare, [SPAR_KALLA.skotare]: k.skotare, k };
  };
  const bada = [...sparLagerIdn('skordare'), ...sparLagerIdn('skotare'), SPAR_MITT_LAGER_ID];

  it('BÅDA spåren på: skördarens band lila, VIT mittlinje där skotaren kört, skotarens eget LJUSA band', async () => {
    const { k, ...src } = kallor() as any;
    expect(k.skordare.some((f: any) => f.properties.klar === true), 'skotaren körde i skördarens spår på Edestad').toBe(true);
    expect(k.skotare.length, 'och på ställen där skördaren inte var').toBeGreaterThan(0);
    const klar = k.skordare.filter((f: any) => f.properties.klar === true).map((f: any) => f.geometry.coordinates);
    const orort = k.skordare.filter((f: any) => f.properties.klar === false).map((f: any) => f.geometry.coordinates);
    const ute = k.skotare.map((f: any) => f.geometry.coordinates);
    const r = await rita(src, lager, bada, { klar: mitt(klar), orort: mitt(orort).filter((_: any, i: number) => i % 2 === 0), ute: mitt(ute) });
    expect(r.klar.length).toBeGreaterThan(3);
    expect(andel(r.klar, arLjus), 'mittlinjen är vit där skotaren kört').toBeGreaterThan(0.6);
    expect(andel(r.orort, arLila), 'lila band där bara skördaren kört').toBeGreaterThan(0.6);
    expect(andel(r.ute, arLjus), 'skotarens eget band är ljust').toBeGreaterThan(0.6);
  });

  it('BARA skördaren på: bandet är lila, men INGEN vit mittlinje (den säger "skotaren har kört här")', async () => {
    const { k, ...src } = kallor() as any;
    const klar = k.skordare.filter((f: any) => f.properties.klar === true).map((f: any) => f.geometry.coordinates);
    const r = await rita(src, lager, sparLagerIdn('skordare'), { klar: mitt(klar) });
    expect(r.klar.length).toBeGreaterThan(3);
    expect(andel(r.klar, arLila), 'bandet ritas, i lila').toBeGreaterThan(0.6);
    expect(andel(r.klar, arLjus), 'ingen vit mittlinje när skotarens spår är släckt').toBeLessThan(0.05);
  });

  it('INGET tänt: lagren startar släckta — standarden lägger inget nytt på kartan', async () => {
    const { k, ...src } = kallor() as any;
    const alla = skordar.flatMap((l) => l.filter((_, i) => i % 8 === 4).map((p) => [p.lng, p.lat] as Koord));
    const r = await rita(src, lager, [], { alla });
    expect(r.alla.length).toBeGreaterThan(20);
    expect(andel(r.alla, arBakgrund), 'något ritades fast allt är släckt').toBeGreaterThan(0.98);
  });

  it('kontrollen av kontrollen: samma punkter MED spåren tända är inte bakgrund', async () => {
    const { k, ...src } = kallor() as any;
    const alla = skordar.flatMap((l) => l.filter((_, i) => i % 8 === 4).map((p) => [p.lng, p.lat] as Koord));
    const r = await rita(src, lager, bada, { alla });
    expect(andel(r.alla, arBakgrund)).toBeLessThan(0.1);
  });
});
