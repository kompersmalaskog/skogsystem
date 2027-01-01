// PARITET FÖR GPS-TAKTEN (2026-12-05): grinden (lib/gpsTakt) ska ta bort 8–23 fixar i sekunden utan att körspåret, den avverkade ytan eller larmen blir sämre.
//
// Ett spår i prod är redan gallrat (en punkt var några meter), så själva 8–23 Hz-strömmen finns inte sparad. Därför KÖRS en maskin längs RIKTIGA spår ur prod (H8 = R64428 på Trestensdal och
// Steglehylte, Giant = Bågskyttebanan, Bondeskog och Edestad) med lib/testStod/gpsStrom: fart, stopp och mottagarbrus, på 8 Hz (Giant) och 23 Hz med tre dubbletter per mätning (H8 via Eltima).
// Strömmen går genom EXAKT samma kedja som sidans hyttspår-effekt — `gpsGuardAccepts` (≥ 2 m, ≤ 8 m/s) — en gång med alla fixar (FÖRE) och en gång efter grinden (EFTER). Resultaten jämförs:
//   • körspårets form: hur långt det ritade spåret (`korsparLinjer`) ligger från det andra, och från det verkliga spåret
//   • körspårets längd
//   • den avverkade ytan (`avverkadAreaM2`, 10 m buffert, klippt mot en trakt runt spåret)
// och hur många fixar som behandlas (högst ~2 per sekund).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { GPS_TAKT, nyttTakt, stegaTakt } from './gpsTakt';
import { gpsGuardAccepts, type GpsAccepted } from './gps-guard';
import { korsparLinjer, langdM, type Koord } from './korspar';
import { avverkadAreaM2, type Punkt } from './avverkadAreal';
import { hyttsparTillLinjer, type HyttPunkt } from './hyttspar';
import { gpsStrom, langdLinjeM, type StromFix } from './testStod/gpsStrom';

const lasa = (f: string) => JSON.parse(readFileSync(fileURLToPath(new URL('./__fixtures__/' + f, import.meta.url)), 'utf8'));
const dec = (d: any): number[][] => { let la = d.la0, lo = d.lo0; return d.deltas.split(' ').map((s: string) => { const [a, b] = s.split(',').map(Number); la += a; lo += b; return [la / 1e6, lo / 1e6]; }); };

/** Riktiga spår ur prod. `maskin` säger vilken maskin som körde dem. */
const SPAR: { namn: string; maskin: 'H8' | 'Giant'; linje: number[][] }[] = (() => {
  const u = lasa('hyttspar_utjamning_2026-10-08.json');
  const st = lasa('korspar_steglehylte_gallring_skordare_2026-11-04.json').dagar[0];
  const bs = lasa('korspar_bondeskog_skordare_2026-11-21.json').dagar;
  const ed = lasa('korspar_edestad_skordare_2026-11-20.json').dagar;
  const sk = (lasa('hyttspar_skalviken_2026-10-28.json').rader as any[]).filter((r) => r.roll === 'skordare').sort((a, b) => b.points.length - a.points.length)[0];
  return [
    { namn: 'H8 · Trestensdal (idag)', maskin: 'H8', linje: u.trestensdal_idag },
    { namn: 'H8 · Steglehylte gallring', maskin: 'H8', linje: dec(st) },
    { namn: 'Giant · Bågskyttebanan', maskin: 'Giant', linje: u.bagskytte_igar },
    { namn: 'Giant · Bondeskog (längsta dagen)', maskin: 'Giant', linje: dec([...bs].sort((a: any, b: any) => b.deltas.length - a.deltas.length)[0]) },
    { namn: 'Giant · Edestad (längsta dagen)', maskin: 'Giant', linje: dec([...ed].sort((a: any, b: any) => b.deltas.length - a.deltas.length)[0]) },
    { namn: 'Giant · Skälviken', maskin: 'Giant', linje: sk.points.map(([la, lo]: number[]) => [la, lo]) },
  ];
})();

const HZ = [{ namn: '8 Hz (Giant)', hz: 8, upprepa: 1 }, { namn: '23 Hz (H8, 3 dubbletter)', hz: 23, upprepa: 3 }] as const;

/** Sidans hyttspår-kedja (components/planering/PlannerKarna.tsx `hyttspar`-effekten): vakten släpper in en punkt ≥ 2 m från förra och ≤ 8 m/s. */
function hyttspar(strom: StromFix[], medGrind: boolean) {
  let t = nyttTakt(); let last: GpsAccepted | null = null;
  const pts: HyttPunkt[] = []; let behandlade = 0;
  for (const f of strom) {
    if (medGrind) { const s = stegaTakt(t, { lat: f.lat, lon: f.lon }, f.nu); t = s.tillstand; if (!s.ta) continue; }
    behandlade++;
    const cand = { lat: f.lat, lon: f.lon, ts: f.nu, accuracy: 5 };
    if (!gpsGuardAccepts(cand, last)) continue;
    last = { lat: cand.lat, lon: cand.lon, ts: cand.ts };
    pts.push({ lat: f.lat, lng: f.lon, tid: new Date(f.nu).toISOString() });
  }
  return { pts, behandlade };
}

// ── geometri ────────────────────────────────────────────────────────────────────────────────────────
type XY = { x: number; y: number };
const proj = (c0: { lat: number; lon: number }) => { const k = Math.cos(c0.lat * Math.PI / 180); return (lat: number, lon: number): XY => ({ x: (lon - c0.lon) * 111_320 * k, y: (lat - c0.lat) * 111_320 }); };
function avstPunktSeg(p: XY, a: XY, b: XY): number {
  const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}
const avstTillLinjer = (p: XY, linjer: XY[][]): number => { let m = Infinity; for (const l of linjer) for (let i = 0; i + 1 < l.length; i++) m = Math.min(m, avstPunktSeg(p, l[i], l[i + 1])); return m; };
/** Tätt provtagna punkter längs linjerna (var `steg` m) — så avståndet mäts längs HELA linjen, inte bara i hörnen. */
function prov(linjer: XY[][], steg = 2): XY[] {
  const ut: XY[] = [];
  for (const l of linjer) for (let i = 0; i + 1 < l.length; i++) { const d = Math.hypot(l[i + 1].x - l[i].x, l[i + 1].y - l[i].y); const n = Math.max(1, Math.ceil(d / steg)); for (let k = 0; k < n; k++) ut.push({ x: l[i].x + (l[i + 1].x - l[i].x) * k / n, y: l[i].y + (l[i + 1].y - l[i].y) * k / n }); }
  return ut;
}
const kvant = (v: number[], q: number) => { const s = [...v].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))] : 0; };
/** Avståndet (m) från A:s linjer till B:s linjer: [medel, p95, max] — enkelriktat. */
function avstandAtillB(A: XY[][], B: XY[][]): { medel: number; p95: number; max: number } {
  const d = prov(A).map((p) => avstTillLinjer(p, B));
  return { medel: d.reduce((a, b) => a + b, 0) / Math.max(1, d.length), p95: kvant(d, 0.95), max: d.length ? Math.max(...d) : 0 };
}
const tillXY = (linjer: Koord[][], c: (la: number, lo: number) => XY): XY[][] => linjer.map((l) => l.map(([lng, lat]) => c(lat, lng)));

function radLangdM(pts: HyttPunkt[]): number { let l = 0; for (let i = 1; i < pts.length; i++) l += Math.hypot((pts[i].lng - pts[i - 1].lng) * 111_320 * Math.cos(pts[i].lat * Math.PI / 180), (pts[i].lat - pts[i - 1].lat) * 111_320); return l; }

function bboxRing(linje: number[][], marginM: number): Punkt[] {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const [la, lo] of linje) { x0 = Math.min(x0, lo); x1 = Math.max(x1, lo); y0 = Math.min(y0, la); y1 = Math.max(y1, la); }
  const ml = 1 / (111_320 * Math.cos((((y0 + y1) / 2) * Math.PI) / 180)), m = 1 / 111_320;
  return [[x0 - marginM * ml, y0 - marginM * m], [x1 + marginM * ml, y0 - marginM * m], [x1 + marginM * ml, y1 + marginM * m], [x0 - marginM * ml, y1 + marginM * m], [x0 - marginM * ml, y0 - marginM * m]];
}

export interface Paritet {
  namn: string; hz: string; sekunder: number; fixIn: number; behandladeFore: number; behandladeEfter: number; perSekEfter: number;
  punkterFore: number; punkterEfter: number;
  radFore: number; radEfter: number; radDiff: number;           // råkedjans längd (punkterna som SPARAS, innan ritningen jämnar ut dem)
  langdFore: number; langdEfter: number; langdSann: number; langdDiff: number;   // det ritade spårets längd (korsparLinjer)
  formMedel: number; formP95: number; formMax: number;          // spåret EFTER mot spåret FÖRE (och tvärtom, det sämsta av de två)
  fel: { fore: { medel: number; p95: number }; efter: { medel: number; p95: number } };   // mot det verkliga spåret
  arealFore: number; arealEfter: number; arealSann: number; arealDiffPct: number;
}

export function mataParitet(s: (typeof SPAR)[number], h: (typeof HZ)[number], frö = 7): Paritet {
  const strom = gpsStrom(s.linje, { hz: h.hz, upprepa: h.upprepa, frö, fartMps: 1.5, korSek: 40, stoppSek: 12 });
  const fore = hyttspar(strom, false), efter = hyttspar(strom, true);
  const c = proj({ lat: s.linje[0][0], lon: s.linje[0][1] });
  const sann: XY[][] = [s.linje.map(([la, lo]) => c(la, lo))];
  const lF = korsparLinjer(fore.pts), lE = korsparLinjer(efter.pts);
  const xF = tillXY(lF, c), xE = tillXY(lE, c);
  const ae = avstandAtillB(xE, xF), af = avstandAtillB(xF, xE);
  const feF = avstandAtillB(xF, sann), feE = avstandAtillB(xE, sann);
  const ring = bboxRing(s.linje, 60);
  const areal = (pts: HyttPunkt[]) => avverkadAreaM2(hyttsparTillLinjer(pts), { ringar: [ring] });
  const aF = areal(fore.pts), aE = areal(efter.pts), aS = avverkadAreaM2([s.linje.map(([la, lo]) => [lo, la] as [number, number])], { ringar: [ring] });
  const sek = strom.length / h.hz;
  return {
    namn: s.namn, hz: h.namn, sekunder: Math.round(sek), fixIn: strom.length, behandladeFore: fore.behandlade, behandladeEfter: efter.behandlade, perSekEfter: efter.behandlade / sek,
    punkterFore: fore.pts.length, punkterEfter: efter.pts.length,
    radFore: radLangdM(fore.pts), radEfter: radLangdM(efter.pts), radDiff: (radLangdM(efter.pts) - radLangdM(fore.pts)) / Math.max(1, radLangdM(fore.pts)),
    langdFore: langdM(lF), langdEfter: langdM(lE), langdSann: langdLinjeM(s.linje), langdDiff: (langdM(lE) - langdM(lF)) / Math.max(1, langdM(lF)),
    formMedel: Math.max(ae.medel, af.medel), formP95: Math.max(ae.p95, af.p95), formMax: Math.max(ae.max, af.max),
    fel: { fore: { medel: feF.medel, p95: feF.p95 }, efter: { medel: feE.medel, p95: feE.p95 } },
    arealFore: aF, arealEfter: aE, arealSann: aS, arealDiffPct: (aE - aF) / Math.max(1, aF) * 100,
  };
}

const SKRIV = !!process.env.GPS_TAKT_SKRIV;
const FRON = [7, 21, 99];

describe('paritet: körspår, längd och avverkad yta före/efter GPS-takten, på riktiga spår', () => {
  it('spåren finns', () => { expect(SPAR.length).toBe(6); for (const s of SPAR) expect(s.linje.length, s.namn).toBeGreaterThan(40); });

  for (const h of HZ) for (const s of SPAR) {
    it(`${s.namn} @ ${h.namn}`, () => {
      for (const frö of FRON) {
        const p = mataParitet(s, h, frö);
        if (SKRIV && frö === FRON[0]) console.log(`${p.namn} @ ${p.hz}: ${p.sekunder}s fixIn ${p.fixIn} → behandlade ${p.behandladeFore}→${p.behandladeEfter} (${p.perSekEfter.toFixed(2)}/s) · punkter ${p.punkterFore}→${p.punkterEfter} · rå ${p.radFore.toFixed(0)}→${p.radEfter.toFixed(0)} m (Δ ${(p.radDiff * 100).toFixed(2)}%) · ritad ${p.langdFore.toFixed(0)}→${p.langdEfter.toFixed(0)} m (Δ ${(p.langdDiff * 100).toFixed(2)}%) · sann ${p.langdSann.toFixed(0)} · form medel ${p.formMedel.toFixed(2)} p95 ${p.formP95.toFixed(2)} max ${p.formMax.toFixed(2)} m · fel mot sanna ${p.fel.fore.medel.toFixed(2)}→${p.fel.efter.medel.toFixed(2)} · areal ${p.arealFore.toFixed(0)}→${p.arealEfter.toFixed(0)} (sann ${p.arealSann.toFixed(0)}, Δ ${p.arealDiffPct.toFixed(2)}%)`);
        const k = `${p.namn} @ ${p.hz} (frö ${frö})`;
        // Högst 2 behandlade fixar i sekunden — det som är hela poängen.
        expect(p.perSekEfter, k).toBeLessThanOrEqual(1000 / GPS_TAKT.MIN_INTERVALL_MS + 0.05);
        expect(p.behandladeEfter, k).toBeLessThan(p.fixIn / 3);
        // FORMEN: det ritade spåret efter ligger i genomsnitt under en halv meter från det före (mätbrus är ~0,35 m), 95 % inom en meter och aldrig längre än 3 m ifrån.
        expect(p.formMedel, k).toBeLessThan(0.4);
        expect(p.formP95, k).toBeLessThan(1.0);
        expect(p.formMax, k).toBeLessThan(3.0);
        // Felet mot det verkliga spåret blir inte sämre (tolerans 0,1 m).
        expect(p.fel.efter.medel, k).toBeLessThanOrEqual(p.fel.fore.medel + 0.1);
        expect(p.fel.efter.p95, k).toBeLessThanOrEqual(p.fel.fore.p95 + 0.2);
        // LÄNGDEN: det ritade spåret blir högst 5 % kortare (uppmätt 1,5–4 % över tre slumpfrön): glesare provtagning av brus ger mindre zick-zack. Råkedjan (punkterna som sparas) är 5–8 % kortare
        // eftersom brusets zick-zack inte längre förlänger den — mot det VERKLIGA spåret ligger den nya inom 8 % (och oftast inom 2 %), den gamla upp till 6,5 % över.
        expect(p.langdDiff, k).toBeGreaterThan(-0.05); expect(p.langdDiff, k).toBeLessThan(0.01);
        expect(Math.abs(p.radEfter - p.langdSann) / p.langdSann, k).toBeLessThan(0.08);
        // AVVERKAD YTA: inom 2 % (uppmätt ≤ 1,3 %), och den ligger fortfarande nära den verkliga ytan.
        expect(Math.abs(p.arealDiffPct), k).toBeLessThan(2);
        expect(Math.abs(p.arealEfter - p.arealSann) / p.arealSann, k).toBeLessThan(0.04);
      }
    });
  }
});
