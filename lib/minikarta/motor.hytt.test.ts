// Minikartans motor i RIKTIG Chromium: riktig canvas, riktiga rutbilder (färgade per ruta, serverade via route), ett RIKTIGT andra dokument (window.open) som
// stand-in för Picture-in-Picture-fönstret (headless Chromium har inget riktigt PiP). Bevisar: rutorna ligger rätt (öster/söder/orientering), traktgräns och
// hänsyn ritas, fönstret byggs och ritas i, "följer maskinen" krymper och växer, och stängning loggas med orsak. Vad som INTE går att bevisa här — att ett riktigt
// PiP-fönster ligger kvar över Dasa/Opti — är själva testet i hytten.
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { hittaChromium } from '../testStod/chromium';

const CHROMIUM = hittaChromium();

function buntaLib(): string {
  const mapp = fs.mkdtempSync(path.join(os.tmpdir(), 'minikarta-'));
  const ingang = path.join(mapp, 'entry.ts');
  fs.writeFileSync(ingang, ['motor', 'logg', 'projektion', 'pipFonster'].map((f) => `export * from ${JSON.stringify(path.join(process.cwd(), 'lib/minikarta', f))};`).join('\n'));
  const ut = path.join(mapp, 'lib.js');
  createRequire(import.meta.url)('esbuild').buildSync({ entryPoints: [ingang], bundle: true, format: 'iife', globalName: 'lib', outfile: ut, logLevel: 'error' });
  return ut;
}

// Minimal PNG-skrivare: en ruta i en färg.
function crc32(buf: Buffer): number { let c, crc = 0xffffffff; for (let n = 0; n < buf.length; n++) { c = (crc ^ buf[n]) & 0xff; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crc = (crc >>> 8) ^ c; } return (crc ^ 0xffffffff) >>> 0; }
function chunk(typ: string, data: Buffer): Buffer { const l = Buffer.alloc(4); l.writeUInt32BE(data.length); const t = Buffer.from(typ, 'ascii'); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(Buffer.concat([t, data]))); return Buffer.concat([l, t, data, c]); }
function png(r: number, g: number, b: number, n = 16): Buffer {
  const raw = Buffer.alloc((n * 3 + 1) * n); for (let y = 0; y < n; y++) { raw[y * (n * 3 + 1)] = 0; for (let x = 0; x < n; x++) { const o = y * (n * 3 + 1) + 1 + x * 3; raw[o] = r; raw[o + 1] = g; raw[o + 2] = b; } }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(n, 0); ihdr.writeUInt32BE(n, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const farg = (x: number, y: number): [number, number, number] => [(x * 53) % 160 + 60, (y * 97) % 160 + 60, 140];

const MITT = { lat: 56.4, lng: 15.2 };
const sq = (lng: number, lat: number, dLng: number, dLat: number) => [[[lng, lat], [lng + dLng, lat], [lng + dLng, lat + dLat], [lng, lat + dLat], [lng, lat]]];
// Traktgräns ±60 m runt mitten; hänsyn en liten yta i nordöstra delen.
const GEO = { features: [
  { properties: { _lager: 'L_TRAKTDEL' }, geometry: { type: 'Polygon', coordinates: sq(MITT.lng - 0.00098, MITT.lat - 0.00054, 0.00196, 0.00108) } },
  { properties: { _lager: 'L_TILLAGGSYTOR', _typ: 'hänsynsyta', TYP: '24' }, geometry: { type: 'Polygon', coordinates: sq(MITT.lng + 0.0003, MITT.lat + 0.0001, 0.0004, 0.0003) } },
] };

async function oppna(fn: (pg: any) => Promise<void>): Promise<void> {
  const b = await CHROMIUM!.launch({});
  try {
    const ctx = await b.newContext({ viewport: { width: 700, height: 600 }, deviceScaleFactor: 1 });
    await ctx.route('**/api/forarkarta*', (r: any) => { const u = new URL(r.request().url()); const z = +u.searchParams.get('z')!, x = +u.searchParams.get('x')!, y = +u.searchParams.get('y')!; const [R, G, B] = farg(x, y); return r.fulfill({ status: 200, contentType: 'image/png', body: png(R, G, B) }); });
    // Sidan serveras från en riktig adress så att rutornas relativa adresser (/api/forarkarta…) går att hämta.
    await ctx.route('http://minikarta.test/', (r: any) => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><html><body style="margin:0"><canvas id="inl" style="width:360px;height:200px;display:block"></canvas></body></html>' }));
    const pg = await ctx.newPage();
    await pg.goto('http://minikarta.test/');
    await pg.addScriptTag({ path: buntaLib() });
    await fn(pg);
  } finally { await b.close(); }
}

const INIT = `
  window.__t = 1_000_000;
  window.__fart = [];
  window.__tickf = null;
  const L = window.lib;
  const logg = new L.Logg(null); logg.start([]);
  window.__logg = logg;
  window.__popup = null;
  const m = new L.MinikartaMotor({
    logg, nu: () => window.__t, dpr: () => 1,
    gpsStart: () => ({ stop() {}, typ: 'test' }),
    fartLogg: (h, ms, d) => window.__fart.push({ h, ms, d }),
    tick: (f) => { window.__tickf = f; return () => {}; },
    rutMall: '/api/forarkarta?layer=ortofoto&z={z}&x={x}&y={y}',
    fonsterApi: () => ({ window: null, requestWindow: async () => { const w = window.open('about:blank', 'pip', 'width=360,height=300'); window.__popup = w; return w; } }),
  });
  window.__m = m;
  m.sattObjekt(__GEO__, { lat: ${MITT.lat}, lng: ${MITT.lng} });
  m.start();
`;
const steg = (n: number) => `for (let i = 0; i < ${n}; i++) { window.__t += 1000; window.__tickf(window.__t); }`;
const vanta = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!CHROMIUM)('Minikartans motor — riktig Chromium', () => {
  it('rutorna ligger rätt (öster, söder, rutans färg), gränsen och hänsynen ritas, och simuleringen rör sig', async () => {
    await oppna(async (pg) => {
      await pg.evaluate(INIT.replace('__GEO__', JSON.stringify(GEO)));
      await pg.evaluate(`window.__m.sattInline(document.getElementById('inl')); window.__m.headingUp = false;`);
      await pg.evaluate(steg(3));
      await vanta(600);                                           // rutorna laddas
      await pg.evaluate(steg(2));
      for (const up of [false, true]) {
        await pg.evaluate(`window.__m.headingUp = ${up};`);
        await pg.evaluate(steg(2));
        const r = await pg.evaluate((GEOJSON: any) => {
          const L = (window as any).lib, m = (window as any).__m;
          const c = document.getElementById('inl') as HTMLCanvasElement;
          const g = c.getContext('2d')!;
          const f = (m as any).fix;
          const th = m.headingUp ? (f.kurs * Math.PI) / 180 : 0, cs = Math.cos(th), sn = Math.sin(th);
          const px = (x: number, y: number) => Array.from(g.getImageData(x, y, 1, 1).data.slice(0, 3));
          const ut: any = { fix: f, prov: [] };
          const s = Math.min(c.width, c.height) / 2 / 100;
          const z = 17;
          const ring = (G: any) => G.coordinates[0].map((q: number[]) => L.tillLokal(f, { lat: q[1], lng: q[0] }));
          const avs = (a: any, b: any, p: any) => { const vx = b.x - a.x, vy = b.y - a.y; const u = Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / (vx * vx + vy * vy || 1))); return Math.hypot(p.x - (a.x + u * vx), p.y - (a.y + u * vy)); };
          for (const [dx, dy] of [[50, 0], [-50, 0], [0, 40], [-30, -40], [80, 40], [-80, -40], [100, 20], [-100, -20], [0, -60], [60, 60]]) {
            const px_ = c.width / 2 + dx, py_ = c.height / 2 + dy;
            const sx = px_ - c.width / 2, sy = py_ - c.height / 2;
            // skärmen → lokala meter (öster, norr), med hänsyn till kartans vridning
            const lx = (cs * sx - sn * sy) / s, ly = (-sn * sx - cs * sy) / s;
            const t = L.rutaFor(z, L.franLokal({ lat: f.lat, lng: f.lng }, { x: lx, y: ly }));
            const nv = L.tillLokal(f, L.rutaNV(z, t.x, t.y)), so = L.tillLokal(f, L.rutaNV(z, t.x + 1, t.y + 1));
            const kant = Math.min(Math.abs(lx - nv.x), Math.abs(lx - so.x), Math.abs(ly - nv.y), Math.abs(ly - so.y)) * s;
            // Hoppa över prov som ligger på gränsen eller i hänsynsytan (de är ritade ovanpå rutan, med avsikt)
            const gr = ring(GEOJSON.features[0].geometry); let dGrans = 1e9; for (let i = 1; i < gr.length; i++) dGrans = Math.min(dGrans, avs(gr[i - 1], gr[i], { x: lx, y: ly }));
            const hy = ring(GEOJSON.features[1].geometry); const xs = hy.map((q: any) => q.x), ys = hy.map((q: any) => q.y);
            const iHansyn = lx > Math.min(...xs) - 2 && lx < Math.max(...xs) + 2 && ly > Math.min(...ys) - 2 && ly < Math.max(...ys) + 2;
            ut.prov.push({ px: px_, py: py_, t, kant: dGrans * s < 4 || iHansyn ? 0 : kant, farg: px(px_, py_) });
          }
          return ut;
        }, GEO);
        if (up) expect(r.fix.kurs).toBeGreaterThan(60);   // första sidan går österut: kartan är vriden så att öster är uppåt
        expect(r.fix.fart).toBeCloseTo(4, 5);
        let anv = 0;
        for (const p of r.prov) {
          if (p.kant < 4) continue;
          anv++;
          const [R, G, B] = farg(p.t.x, p.t.y);
          const nara = Math.abs(p.farg[0] - R) + Math.abs(p.farg[1] - G) + Math.abs(p.farg[2] - B);
          expect(nara, `${up ? 'körriktning uppåt' : 'norr uppåt'}: ruta ${p.t.x},${p.t.y} vid ${p.px},${p.py}: ${p.farg} mot ${R},${G},${B}`).toBeLessThan(60);
        }
        expect(anv).toBeGreaterThanOrEqual(5);
      }
      await pg.evaluate(`window.__m.headingUp = false;`); await pg.evaluate(steg(2));

      // Gränsen ritas: röda och gula pixlar finns, hänsynen ger grönt
      const funn = await pg.evaluate(() => {
        const c = document.getElementById('inl') as HTMLCanvasElement; const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
        let rod = 0, gul = 0, gron = 0;
        for (let i = 0; i < d.length; i += 4) { const [r, g, b] = [d[i], d[i + 1], d[i + 2]]; if (r > 220 && g < 110 && b < 100) rod++; else if (r > 220 && g > 170 && b < 90) gul++; else if (g > 190 && r < 90 && b < 120) gron++; }
        return { rod, gul, gron };
      });
      expect(funn.rod).toBeGreaterThan(30); expect(funn.gul).toBeGreaterThan(30); expect(funn.gron).toBeGreaterThan(10);
    });
  }, 60_000);

  it('fönstret öppnas, ritas i, krymper när maskinen står still, växer när den kör, och stängning loggas med orsak', async () => {
    await oppna(async (pg) => {
      await pg.evaluate(INIT.replace('__GEO__', JSON.stringify(GEO)));
      await pg.evaluate(steg(2));
      await pg.evaluate(`window.__m.oppnaPip({ preferInitialWindowPlacement: false, disallowReturnToOpener: false })`);
      await vanta(300);
      expect(await pg.evaluate('window.__m.pipOppet()')).toBe(true);
      await pg.evaluate(steg(3)); await vanta(300); await pg.evaluate(steg(2));
      const ritat = await pg.evaluate(() => {
        const w = (window as any).__popup as Window; const c = w.document.querySelector('canvas') as HTMLCanvasElement;
        const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data; let ljus = 0; for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] > 120) ljus++;
        return { b: c.width, h: c.height, ljus, knappar: w.document.querySelectorAll('button').length, rad: w.document.body.firstElementChild!.textContent };
      });
      expect(ritat.b).toBeGreaterThan(300); expect(ritat.h).toBeGreaterThan(100); expect(ritat.ljus).toBeGreaterThan(500);
      expect(ritat.knappar).toBe(4); expect(ritat.rad).toContain('Högstubbar');

      // "Följer maskinen": stå still 25 s → innehållet krymper; kör 6 s → kartan tillbaka
      await pg.evaluate(`window.__m.sattVisning('foljer-innehall'); window.__m.sattKor(false);`);
      await pg.evaluate(steg(25));
      const krymptDisplay = await pg.evaluate(() => (((window as any).__popup as Window).document.querySelector('canvas')!.parentElement as HTMLElement).style.display);
      expect(krymptDisplay).toBe('none');
      await pg.evaluate(`window.__m.sattKor(true);`); await pg.evaluate(steg(6));
      const vaxtDisplay = await pg.evaluate(() => (((window as any).__popup as Window).document.querySelector('canvas')!.parentElement as HTMLElement).style.display);
      expect(vaxtDisplay).toBe('block');

      // Storleksförsök loggas
      await pg.evaluate(`window.__m.forsokResize('sidan-tryck')`); await vanta(700);
      // Stängs av testet
      await pg.evaluate(`window.__m.stangPip(true)`);
      let logg: string = await pg.evaluate('window.__logg.text()');
      expect(logg).toMatch(/Fönstret ÖPPET/); expect(logg).toMatch(/Storleksförsök \[sidan-tryck\]/); expect(logg).toMatch(/stängd av testet/);
      expect(logg).toMatch(/Rörelse: KÖR → STILL/); expect(logg).toMatch(/Rörelse: STILL → KÖR/);
      // Stängs utifrån (krysset i fönstret) — tickens vakt märker det
      await pg.evaluate(`window.__m.oppnaPip({ preferInitialWindowPlacement: true, disallowReturnToOpener: true })`); await vanta(300);
      await pg.evaluate(`window.__popup.close()`); await vanta(300); await pg.evaluate(steg(1));
      logg = await pg.evaluate('window.__logg.text()');
      expect(logg).toMatch(/stängd av föraren \(krysset\) eller av Chrome/);
      expect(await pg.evaluate('window.__m.pipOppet()')).toBe(false);
      const fart = await pg.evaluate('window.__fart.map((x) => x.h)');
      expect(fart).toEqual(expect.arrayContaining(['oppnad', 'stangd', 'resize']));
    });
  }, 90_000);

  it('riktig GPS med 10 fixar i sekunden ger ändå högst en ritning per sekund, och ogiltiga fixar ritas aldrig', async () => {
    await oppna(async (pg) => {
      await pg.evaluate(INIT.replace('__GEO__', JSON.stringify(GEO)).replace("gpsStart: () => ({ stop() {}, typ: 'test' })", "gpsStart: (cb) => { window.__gps = cb; return { stop() {}, typ: 'test' }; }"));
      await pg.evaluate(`window.__m.sattInline(document.getElementById('inl')); window.__m.sattKalla('riktig');`);
      await pg.evaluate(`window.__gps({ lat: null, lng: null, kurs: null, fart: null, giltig: false }); window.__gps({ lat: ${MITT.lat}, lng: ${MITT.lng}, kurs: 0, fart: 3, giltig: false });`);
      expect(await pg.evaluate('window.__m.ogonblick().antalFixar')).toBe(0);
      await pg.evaluate(`for (let i = 0; i < 50; i++) { window.__t += 100; window.__gps({ lat: ${MITT.lat} + i * 1e-6, lng: ${MITT.lng}, kurs: 0, fart: 3.6, giltig: true }); }`);
      const o = await pg.evaluate('window.__m.ogonblick()');
      expect(o.antalFixar).toBe(50);                 // alla fixar tas emot …
      expect(o.ritningarPerMin).toBeGreaterThanOrEqual(4); expect(o.ritningarPerMin).toBeLessThanOrEqual(6);   // … men ritningarna är högst en per sekund (5 s → 5 ritningar)
    });
  }, 60_000);

  it('en minutsammanfattning loggas med ritningar per minut och synlighet', async () => {
    await oppna(async (pg) => {
      await pg.evaluate(INIT.replace('__GEO__', JSON.stringify(GEO)));
      await pg.evaluate(`window.__m.sattInline(document.getElementById('inl'));`);
      await pg.evaluate(steg(65));
      const logg: string = await pg.evaluate('window.__logg.text()');
      expect(logg).toMatch(/MINUT · ritn \d+\/min/); expect(logg).toMatch(/huvud (visible|hidden)/);
      const rader = (logg.match(/MINUT · ritn (\d+)\/min/) ?? [])[1];
      expect(Number(rader)).toBeGreaterThanOrEqual(55);   // en ritning per sekund, aldrig fler
      expect(Number(rader)).toBeLessThanOrEqual(61);
    });
  }, 60_000);
});
