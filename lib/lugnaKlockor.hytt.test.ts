// @vitest-environment node
// "LUGNA KLOCKORNA" I RIKTIG CHROMIUM + MAPLIBRE (2026-12-01). jsdom kan inte rita en karta; här körs de RIKTIGA funktionerna (KorPilAnim, PulsDrivning, korPunkter, pulsPaint — buntade med esbuild)
// mot en riktig karta och mäts i pixlar:
//   • körpilarna: vid varje tid syns pilarna på samma platser som den gamla klockan (setData var 200 ms) ritade dem — och kartans källa skrivs EN gång, inte en gång per tick
//   • larmpulsen: kartans övergångar ger samma andning (period, ytterlägen, mjuka ändar) som den gamla 100 ms-klockan, med två skrivningar per period i stället för fem var 100 ms
// Finns ingen Chromium hoppas mätningen över (utom med KRAV_CHROMIUM=1). LUGNA_SKRIV=<mapp> sparar bilderna.
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';
import { describe, expect, it } from 'vitest';
import { hittaChromium, KARTA_ARGS } from './testStod/chromium';
import { PULS_PERIOD_MS, PULS_YTTERLAGEN } from './larm/pulsKarta';

const CHROMIUM = hittaChromium(KARTA_ARGS);
const MAPLIBRE = path.join(process.cwd(), 'node_modules/maplibre-gl/dist');
const fix = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'lib/__fixtures__/korordning_arvidstorp_2026-10-25.json'), 'utf8'));
const lang: Array<[number, number]> = Array.from({ length: 40 }, (_, i) => [fix.objekt.lng + i * 0.00014 - 0.003, fix.objekt.lat + Math.sin(i / 5) * 0.0004]);

const ENTRY = `
export { KorPilAnim } from './lib/korPilAnim';
export { korPunkter, korPunktLager, korPilAnimLager, KOR_KALLA, KOR_PIL_ANIM_KALLA, KOR_PIL_BILD, KOR_PIL_FARG } from './lib/korordningKarta';
export { ritaPilIkon } from './lib/kartstil';
export { PulsDrivning } from './lib/larm/pulsDrivning';
export { pulsPaint, pulsFas, pulsLagerSpecar, PULS_KALLA } from './lib/larm/pulsKarta';
`;

async function sida(): Promise<{ b: any; pg: any }> {
  const bunt = await build({ stdin: { contents: ENTRY, resolveDir: process.cwd(), sourcefile: 'entry.ts', loader: 'ts' }, bundle: true, format: 'iife', globalName: 'LK', write: false, platform: 'browser' });
  const b = await CHROMIUM!.launch({});
  const pg = await b.newPage({ viewport: { width: 900, height: 600 } });
  await pg.setContent('<!doctype html><html><head><meta charset="utf-8"><style>html,body,#m{margin:0;height:100%}</style></head><body><div id="m"></div></body></html>');
  await pg.addStyleTag({ path: path.join(MAPLIBRE, 'maplibre-gl.css') });
  await pg.addScriptTag({ path: path.join(MAPLIBRE, 'maplibre-gl.js') });
  await pg.addScriptTag({ content: 'window.__name=function(f){return f}' });
  await pg.addScriptTag({ content: bunt.outputFiles[0].text });
  return { b, pg };
}

describe.skipIf(!CHROMIUM)('körpilarna — samma platser som den gamla klockan, men kartan skrivs inte om', () => {
  it('pilarna står där den gamla setData-klockan ritade dem vid varje tid, och källan skrivs EN gång under 60 ticks', async () => {
    const { b, pg } = await sida();
    try {
      const svar = await pg.evaluate(async (a: any) => {
        const w: any = window, LK = w.LK;
        const map = new w.maplibregl.Map({ container: 'm', center: a.center, zoom: 16.4, fadeDuration: 0, preserveDrawingBuffer: true, attributionControl: false, style: { version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#2d4a22' } }] } });
        await new Promise((r) => map.on('load', r));
        const c = LK.ritaPilIkon(LK.KOR_PIL_FARG, 80); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height);
        map.addImage(LK.KOR_PIL_BILD, { width: c.width, height: c.height, data: new Uint8Array(d.data.buffer) });
        const vag = { id: 'v', ordning: 1, bak: false, klar: false, coords: a.coords };
        // GAMLA vägen: kor-source med setData per tid
        map.addSource(LK.KOR_KALLA, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
        map.addSource(LK.KOR_PIL_ANIM_KALLA, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
        for (const l of LK.korPunktLager()) map.addLayer(l);
        map.addLayer(LK.korPilAnimLager());
        // Räknar skrivningarna av den nya källan
        let nyaSetData = 0; const ns = map.getSource(LK.KOR_PIL_ANIM_KALLA); const orig = ns.setData.bind(ns); ns.setData = (x: any) => { nyaSetData++; return orig(x); };
        const vanta = () => new Promise<void>((r) => { map.once('idle', () => r()); map.triggerRepaint(); });
        // Vita pixlar (pilarna är vita på mörkgrön botten): index y*bredd+x
        const vita = () => {
          const cv = map.getCanvas(); const gl = cv.getContext('webgl2') || cv.getContext('webgl');
          const w2 = cv.width, h2 = cv.height; const px = new Uint8Array(w2 * h2 * 4); gl.readPixels(0, 0, w2, h2, gl.RGBA, gl.UNSIGNED_BYTE, px);
          const ut: number[] = [];
          for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) { const i = ((h2 - 1 - y) * w2 + x) * 4; if (px[i] > 200 && px[i + 1] > 200 && px[i + 2] > 200) ut.push(y * w2 + x); }
          return { w: w2, h: h2, ut };
        };
        const tider = [0, 700, 1900, 3300, 4700];
        const gamla: any[] = [], nya: any[] = [], fel: any[] = [], bilder: any[] = [];
        // GAMLA: setData med korPunkter vid varje tid
        map.setLayoutProperty('line-kor-pil-anim', 'visibility', 'none');
        // bara pilarna: etiketten "m kvar" ligger kvar i kor-source och jämförs inte här
        for (const t of tider) {
          const fc = LK.korPunkter({ vagar: [vag], lage: 'korvy', tMs: t, statisk: false, tackning: null }); fc.features = fc.features.filter((f: any) => f.properties.slag === 'pil');
          map.getSource(LK.KOR_KALLA).setData(fc); await vanta(); gamla.push(vita()); bilder.push(['gamla', t, map.getCanvas().toDataURL()]);
        }
        map.getSource(LK.KOR_KALLA).setData({ type: 'FeatureCollection', features: [] });
        // NYA: KorPilAnim — start en gång, sedan bara tick
        map.setLayoutProperty('line-kor-pil-anim', 'visibility', 'visible');
        const anim = new LK.KorPilAnim(map, { id: 'v', coords: a.coords, bak: false });
        anim.start(tider[0]);
        for (const t of tider) { anim.tickFram(t); await vanta(); nya.push(vita()); bilder.push(['nya', t, map.getCanvas().toDataURL()]); }
        // Motprov: en halv pilplats (12 m) fel i tid ska synas som att pilarna INTE står på samma plats — annars mäter testet ingenting
        for (const t of tider) { anim.tickFram(t + 2500); await vanta(); fel.push(vita()); }
        // 60 ticks till i takt: källan ska inte skrivas
        for (let i = 0; i < 60; i++) anim.tickFram(5000 + i * 200);
        return { gamla, nya, fel, bilder, nyaSetData, skarm: map.getCanvas().toDataURL() };
      }, { center: lang[Math.floor(lang.length / 2)], coords: lang });
      if (process.env.LUGNA_SKRIV) for (const [vad, t, url] of svar.bilder) fs.writeFileSync(path.join(process.env.LUGNA_SKRIV, `pilar-${vad}-${t}.png`), Buffer.from(String(url).split(',')[1], 'base64'));
      expect(svar.nyaSetData, 'källan skrivs en gång (vid start), aldrig per tick').toBe(1);
      // Hur stor del av A:s vita pixlar har en vit pixel i B inom r pixlar (chebyshev)?
      const tackning = (A: { w: number; h: number; ut: number[] }, B: { w: number; h: number; ut: number[] }, r: number) => {
        const set = new Set(B.ut); let traff = 0;
        for (const i of A.ut) { const x = i % A.w, y = (i - x) / A.w; let ok = false; for (let dy = -r; dy <= r && !ok; dy++) for (let dx = -r; dx <= r; dx++) if (set.has((y + dy) * A.w + (x + dx))) { ok = true; break; } if (ok) traff++; }
        return A.ut.length ? traff / A.ut.length : 1;
      };
      for (let i = 0; i < svar.gamla.length; i++) {
        const g = svar.gamla[i], n = svar.nya[i];
        if (process.env.LUGNA_DEBUG) console.log(`tid ${i}: gamla→nya ${tackning(g, n, 4).toFixed(3)}  nya→gamla ${tackning(n, g, 4).toFixed(3)}  motprov ${tackning(g, svar.fel[i], 4).toFixed(3)}  vitt ${g.ut.length}/${n.ut.length}`);
        expect(g.ut.length, `tid ${i}: det finns pilar att jämföra`).toBeGreaterThan(300);
        // en fas är ~0,96 m ≈ 2 px: varje vit pixel i det ena har en vit pixel inom 4 px i det andra, åt båda hållen
        expect(tackning(g, n, 4), `tid ${i}: gamla pilarna täcks av nya`).toBeGreaterThan(0.96);   // resten: pilar vid ett hörn där en fas (~1 m) lägger dem på andra sidan och vrider dem
        expect(tackning(n, g, 4), `tid ${i}: nya pilarna täcks av gamla`).toBeGreaterThan(0.96);
        expect(tackning(g, svar.fel[i], 4), `tid ${i}: motprov (12 m fel i tid) ska inte täcka`).toBeLessThan(0.7);
        expect(Math.abs(n.ut.length - g.ut.length) / g.ut.length, `tid ${i}: lika mycket vitt`).toBeLessThan(0.05);
      }
    } finally { await b.close(); }
  }, 120000);
});

// KONTROLLEN RÄKNAR SKRIVNINGAR PER PERIOD, INTE BILDER PER SEKUND (2026-12-01). Bildtakten i en riktig Chromium på en delad CI-maskin varierar för mycket (27 mot 36 och 32 mot 34 bilder/s på två PR:er
// som inte rörde kartan) — den mäter maskinens fart, inte pulsen. Antalet setPaintProperty-anrop beror på hur koden schemalägger sina övergångar (en omgång per halvperiod), inte på hur fort
// grafikkortet ritar, och det är det testet ska vakta: pulsen får inte skriva till kartan oftare än förut.
const MAT_SEK = 6.4;
const PERIODER = (MAT_SEK * 1000) / PULS_PERIOD_MS;
/** Antal egenskaper pulsen andas på, över alla lager. En omgång skriver varje egenskap två gånger (övergången och målvärdet). */
const EGENSKAPER = Object.values(PULS_YTTERLAGEN).reduce((n, e) => n + Object.keys(e).length, 0);
/** Den gamla klockan skrev varje egenskap var 100 ms. */
const GAMMAL_SKRIVNINGAR_PER_PERIOD = (PULS_PERIOD_MS / 100) * EGENSKAPER;
/** Den nya: två omgångar (upp, ner) per period, varje omgång två skrivningar per egenskap. */
const NY_SKRIVNINGAR_PER_PERIOD = 2 * 2 * EGENSKAPER;
/** Fönstret kan börja och sluta mitt i en omgång: högst en omgång extra i varje ände. */
const RANDOMGANGAR_PER_ANDE = 1;

describe.skipIf(!CHROMIUM)('larmpulsen — samma andning som den gamla 100 ms-klockan, med en bråkdel av skrivningarna', () => {
  /** Kör pulsen med `sätt` och mäter ytans röda kanal över tid mot klockfasen (Date.now() % period), antal skrivningar och ritade bilder. */
  async function mat(satt: 'gammal' | 'ny') {
    const { b, pg } = await sida();
    try {
      return await pg.evaluate(async (a: any) => {
        const w: any = window, LK = w.LK;
        const map = new w.maplibregl.Map({ container: 'm', center: a.center, zoom: 16.5, fadeDuration: 0, preserveDrawingBuffer: true, attributionControl: false, style: { version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#2d4a22' } }] } });
        await new Promise((r) => map.on('load', r));
        const [lng, lat] = a.center; const d = 0.0006;
        map.addSource(LK.PULS_KALLA, { type: 'geojson', data: { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { farg: '#ff0000', id: 'p' }, geometry: { type: 'Polygon', coordinates: [[[lng - d, lat - d], [lng + d, lat - d], [lng + d, lat + d], [lng - d, lat + d], [lng - d, lat - d]]] } }] } });
        for (const l of LK.pulsLagerSpecar()) map.addLayer(l);
        await new Promise((r) => map.once('idle', r));
        let skrivningar = 0; const orig = map.setPaintProperty.bind(map); map.setPaintProperty = (...x: any[]) => { skrivningar++; return (orig as any)(...x); };
        const cv = map.getCanvas(); const gl = cv.getContext('webgl2') || cv.getContext('webgl');
        const px = new Uint8Array(4); let bilder = 0; const prov: Array<[number, number]> = [];
        map.on('render', () => { bilder++; gl.readPixels(Math.round(cv.width / 2), Math.round(cv.height / 2), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); prov.push([Date.now() % LK_PERIOD, px[0]]); });
        const LK_PERIOD = a.period;
        let iv: any = null, drivning: any = null;
        if (a.satt === 'gammal') iv = setInterval(() => { const paint = LK.pulsPaint(LK.pulsFas(Date.now(), false)); for (const [lager, e] of Object.entries(paint)) { if (!map.getLayer(lager)) continue; for (const [k, v] of Object.entries(e as any)) map.setPaintProperty(lager, k, v); } }, 100);
        else { drivning = new LK.PulsDrivning(map); drivning.start(); }
        await new Promise((r) => setTimeout(r, 1500));   // inkörning
        skrivningar = 0; bilder = 0; prov.length = 0; const t0 = performance.now();
        await new Promise((r) => setTimeout(r, a.sek * 1000));
        const sek = (performance.now() - t0) / 1000;
        if (iv) clearInterval(iv); if (drivning) drivning.stop();
        return { skrivningar, sek, skrivPerSek: skrivningar / sek, bilderPerSek: bilder / sek, prov };
      }, { center: lang[10], period: PULS_PERIOD_MS, sek: MAT_SEK, satt });
    } finally { await b.close(); }
  }
  /** Medelvärde per 50 ms-ruta av perioden, normaliserat till 0..1. */
  const kurva = (prov: Array<[number, number]>) => {
    const N = 32, s = new Array(N).fill(0), n = new Array(N).fill(0);
    for (const [t, v] of prov) { const i = Math.min(N - 1, Math.floor(t / 50)); s[i] += v; n[i]++; }
    const m = s.map((x, i) => (n[i] ? x / n[i] : NaN));
    const lo = Math.min(...m.filter((x) => !Number.isNaN(x))), hi = Math.max(...m.filter((x) => !Number.isNaN(x)));
    return { k: m.map((x) => (x - lo) / (hi - lo || 1)), omfang: hi - lo };
  };
  // TILLFÄLLIGT (CI-bevis): fem körningar i rad. Tas bort i nästa commit.
  it('andningen följer samma period och ytterlägen, och skrivningarna till kartan går från 80 till 20 per period (två omgångar per period)', { repeats: 4, timeout: 120000 }, async () => {
    const gammal = await mat('gammal'), ny = await mat('ny');
    const g = kurva(gammal.prov), n = kurva(ny.prov);
    // bästa tidsförskjutning (den gamla har ~0,2 s eftersläpning av sina 300 ms-övergångar) — kurvorna ska ändå ligga nära varandra
    let basta = 9, bastaSkift = 0;
    for (let skift = 0; skift < 32; skift++) { let m = 0; for (let i = 0; i < 32; i++) { const a = g.k[i], c = n.k[(i + skift) % 32]; if (!Number.isNaN(a) && !Number.isNaN(c)) m = Math.max(m, Math.abs(a - c)); } if (m < basta) { basta = m; bastaSkift = skift; } }
    if (process.env.LUGNA_DEBUG) console.log(`puls: skrivningar/s gammal ${gammal.skrivPerSek.toFixed(1)} ny ${ny.skrivPerSek.toFixed(1)}; bilder/s gammal ${gammal.bilderPerSek.toFixed(1)} ny ${ny.bilderPerSek.toFixed(1)}; omfång röd gammal ${g.omfang.toFixed(1)} ny ${n.omfang.toFixed(1)}; bästa skift ${bastaSkift * 50} ms, största avvikelse ${basta.toFixed(3)}`);
    // Skrivningar per period, oberoende av bildtakten. Två saker gör att fönstret inte är exakt MAT_SEK och inte börjar på en periodgräns, och båda kan slå fel på en seg CI-maskin
    // (2026-12-11: 95 skrivningar mot gränsen 90 — 9,5 omgångar där 8 väntades):
    //   1) mätfönstret är väggklocka. setTimeout och evaluate kan dra över på en delad maskin, så perioderna räknas på FAKTISK mätid (ny.sek), inte på det beställda 6,4 s;
    //   2) fönstret börjar och slutar mitt i en omgång — upp till EN omgång extra i varje ände (RANDOMGANGAR_PER_ANDE), alltså +2 över hela fönstret.
    // Den gamla 100 ms-klockan ligger på 80 skrivningar per period, fyra gånger så högt som taket här (≤ 25 per period), så den fångas fortfarande — se också kontrollen mot 40 % nedan.
    const perioder = ny.sek * 1000 / PULS_PERIOD_MS;
    const nyPerPeriod = ny.skrivningar / perioder;
    expect(ny.skrivningar, 'pulsen kör (annars mäter testet ingenting)').toBeGreaterThan(PERIODER * EGENSKAPER);
    const tak = (2 * perioder + 2 * RANDOMGANGAR_PER_ANDE) * 2 * EGENSKAPER;
    expect(ny.skrivningar, `ny: högst två omgångar per period (${NY_SKRIVNINGAR_PER_PERIOD} skrivningar) plus ${RANDOMGANGAR_PER_ANDE} extra i varje ände av fönstret — fick ${ny.skrivningar} på ${ny.sek.toFixed(2)} s (${perioder.toFixed(2)} perioder, ${nyPerPeriod.toFixed(1)} per period)`)
      .toBeLessThanOrEqual(tak);
    expect(nyPerPeriod, `ny skriver till kartan högst 40 % så ofta som den gamla klockan (${GAMMAL_SKRIVNINGAR_PER_PERIOD} per period)`)
      .toBeLessThan(GAMMAL_SKRIVNINGAR_PER_PERIOD * 0.4);
    expect(n.omfang / g.omfang, 'samma ytterlägen (omfånget i röd kanal)').toBeGreaterThan(0.8);
    expect(n.omfang / g.omfang).toBeLessThan(1.25);
    expect(basta, 'samma form på andningen (cubic in-out mot cosinus, efter bästa tidsförskjutning)').toBeLessThan(0.3);
  });
});
