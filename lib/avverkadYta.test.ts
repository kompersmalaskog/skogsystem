// lib/avverkadYta — inkrementell avverkad yta (H8-mätningen 2026-12-03: 7,6 s per anrop med det gamla sättet).
//
// Vad testerna vaktar:
//  1. RESULTATET är detsamma som det gamla (avverkadAreaM2 + beraknaFramsteg) på riktiga spår ur prod: Skälviken (Giant), Bondeskog, Edestad, Steglehylte.
//  2. Stegvis tillägg == allt på en gång, EXAKT (samma rutor), och en omskriven källa ger en ombyggnad i stället för fel siffra.
//  3. TIDEN: ett anrop med ~9 000 historiska punkter, 11 områden och 20 dagar (H8:s läge) får aldrig mer än en bråkdel av vad det gamla tog, och ingen skiva
//     får blockera tråden mer än några ms. Gränserna står motiverade vid testen.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { avverkadAreaM2, type Punkt } from './avverkadAreal';
import { beraknaFramsteg } from './omradeFramsteg';
import { hyttsparTillLinjer } from './hyttspar';
import { AvverkadYta, AVVERKAT_SKIVA_MS, dagNummer, datumFranDag, type YtaKalla, type SparPunkt } from './avverkadYta';

const lasa = (f: string) => JSON.parse(readFileSync(fileURLToPath(new URL('./__fixtures__/' + f, import.meta.url)), 'utf8'));
const dec = (d: any): SparPunkt[] => { let la = d.la0, lo = d.lo0; return d.deltas.split(' ').map((s: string) => { const [a, b] = s.split(',').map(Number); la += a; lo += b; return { lat: la / 1e6, lng: lo / 1e6 }; }); };

interface Dag { datum: string; punkter: SparPunkt[] }
const M_LAT = 1 / 111_320;

function skalviken() {
  const rader = lasa('hyttspar_skalviken_2026-10-28.json').rader as any[];
  const dagar: Dag[] = rader.filter((r) => r.roll === 'skordare').map((r) => ({ datum: r.datum, punkter: r.points.map(([lat, lng]: number[]) => ({ lat, lng })) }));
  const ring = lasa('skalviken_2026-10-27.json').trakt as Punkt[];
  return { dagar, ring };
}
function korspar(fil: string): Dag[] { return (lasa(fil).dagar as any[]).map((d) => ({ datum: d.datum, punkter: dec(d) })); }

/** Spårets ruta + marginal som en trakt (fixturerna saknar traktgräns), bara punkter nära första punkten (en flytt hem ska inte dra ut rutan). */
function bboxRing(dagar: Dag[], marginM: number): Punkt[] {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  const c = dagar[0].punkter[0];
  for (const d of dagar) for (const p of d.punkter) {
    if (Math.abs(p.lat - c.lat) > 0.02 || Math.abs(p.lng - c.lng) > 0.03) continue;
    x0 = Math.min(x0, p.lng); x1 = Math.max(x1, p.lng); y0 = Math.min(y0, p.lat); y1 = Math.max(y1, p.lat);
  }
  const ml = M_LAT / Math.cos((((y0 + y1) / 2) * Math.PI) / 180);
  return [[x0 - marginM * ml, y0 - marginM * M_LAT], [x1 + marginM * ml, y0 - marginM * M_LAT], [x1 + marginM * ml, y1 + marginM * M_LAT], [x0 - marginM * ml, y1 + marginM * M_LAT], [x0 - marginM * ml, y0 - marginM * M_LAT]];
}
function rutor(ring: readonly Punkt[], nx: number, ny: number, max = Infinity) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const [x, y] of ring) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const ut: { id: string; namn: string; ring: Punkt[] }[] = [];
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    if (ut.length >= max) break;
    const ax = x0 + ((x1 - x0) * i) / nx, bx = x0 + ((x1 - x0) * (i + 1)) / nx, ay = y0 + ((y1 - y0) * j) / ny, by = y0 + ((y1 - y0) * (j + 1)) / ny;
    ut.push({ id: `t${i}${j}`, namn: `T${i}${j}`, ring: [[ax, ay], [bx, ay], [bx, by], [ax, by], [ax, ay]] });
  }
  return ut;
}
const kallorAv = (dagar: Dag[], idag = '2999-12-31'): YtaKalla[] => dagar.map((d) => ({ id: `db:${d.datum}`, dag: dagNummer(d.datum), framsteg: d.datum <= idag, punkter: d.punkter }));
const bygg = (y: AvverkadYta, budget = 50) => { let n = 0; while (!y.arbeta(budget)) if (++n > 100_000) throw new Error('arbeta blir aldrig klar'); };

// ═══ 1. PARITET MOT DET GAMLA ═══════════════════════════════════════════════════════════════════════════════════════════════════
describe('avverkadYta — samma resultat som avverkadAreaM2 + beraknaFramsteg på riktiga spår', () => {
  // Det gamla rastret har själv en mätosäkerhet av rutstorleken (2 m): samma spår med ruta 1,9 m ger 0,0–0,3 % annan yta och några hundradels hektar per område.
  // Toleranserna ligger över det bruset (0,5 % totalt, 0,05 ha per område) men under allt som skulle vara ett riktigt fel (en missad dag är ≥ 5 %).
  const fall: { namn: string; dagar: Dag[]; ring: Punkt[] }[] = (() => {
    const s = skalviken();
    return [
      { namn: 'Skälviken (Giant, prod, riktig traktgräns)', dagar: s.dagar, ring: s.ring },
      ...[
        ['Bondeskog (Giant, prod)', 'korspar_bondeskog_skordare_2026-11-21.json'],
        ['Edestad (Giant, prod)', 'korspar_edestad_skordare_2026-11-20.json'],
        ['Steglehylte gallring (prod)', 'korspar_steglehylte_gallring_skordare_2026-11-04.json'],
      ].map(([namn, fil]) => { const dagar = korspar(fil); return { namn, dagar, ring: bboxRing(dagar, 30) }; }),
    ];
  })();

  for (const f of fall) {
    it(`${f.namn}: hela traktens yta, ytan per område och tempot stämmer`, () => {
      const idag = '2026-12-03';
      const omr = rutor(f.ring, 3, 3);
      const seg = f.dagar.map((d) => ({ datum: d.datum, segment: hyttsparTillLinjer(d.punkter as any) as any }));
      const gammalTot = avverkadAreaM2(seg.flatMap((d) => d.segment), { ringar: [f.ring] });
      const gammal = beraknaFramsteg({ omraden: omr, spar: seg, idag, markeringar: [], certifierat: false });

      const y = new AvverkadYta({ ringar: [f.ring], omraden: omr.map((o) => ({ id: o.id, ring: o.ring })) });
      y.mata(kallorAv(f.dagar, idag), { ringar: [f.ring], omraden: omr.map((o) => ({ id: o.id, ring: o.ring })) });
      bygg(y);

      expect(gammalTot).toBeGreaterThan(10_000);                      // spåret är inte tomt — annars bevisar testet ingenting
      expect(Math.abs(y.totalM2() / gammalTot - 1)).toBeLessThan(0.005);
      for (const o of gammal.omraden) {
        const ny = Math.min(o.arealHa, y.omradeM2(o.id) / 10_000);
        expect(Math.abs(ny - o.gallratHa)).toBeLessThan(0.05);
      }
      // tempot: samma i beraknaFramsteg med det färdiga resultatet som med det gamla rastret
      const ny = beraknaFramsteg({
        omraden: omr, spar: [], idag, markeringar: [], certifierat: false,
        yta: { harSpar: y.harSpar(), omradeM2: (id) => y.omradeM2(id), perDag: y.perDagHa().map((d) => ({ datum: datumFranDag(d.dag), m3: d.ha })) },
      });
      expect(ny.harSpar).toBe(gammal.harSpar);
      if (gammal.tempoHaPerDag != null) expect(Math.abs((ny.tempoHaPerDag ?? 0) - gammal.tempoHaPerDag)).toBeLessThan(Math.max(0.02, gammal.tempoHaPerDag * 0.15));
      expect(ny.gallratHa).toBeCloseTo(gammal.gallratHa, 1);
    });
  }

  it('utan traktgräns räknas alla rutor (som avverkadAreaM2 utan ringar)', () => {
    const dagar = korspar('korspar_bondeskog_skordare_2026-11-21.json');
    const gammal = avverkadAreaM2(dagar.flatMap((d) => hyttsparTillLinjer(d.punkter as any) as any), { ringar: [] });
    const y = new AvverkadYta({ ringar: [], omraden: [] });
    y.mata(kallorAv(dagar), { ringar: [], omraden: [] });
    bygg(y);
    expect(Math.abs(y.totalM2() / gammal - 1)).toBeLessThan(0.01);
  });
});

// ═══ 2. STEGVIS == PÅ EN GÅNG ═══════════════════════════════════════════════════════════════════════════════════════════════════
describe('avverkadYta — nya punkter läggs till stegvis', () => {
  const { dagar, ring } = skalviken();
  const omr = rutor(ring, 3, 3);
  const konfig = { ringar: [ring], omraden: omr.map((o) => ({ id: o.id, ring: o.ring })) };
  const allt = kallorAv(dagar);
  const engang = (() => { const y = new AvverkadYta(konfig); y.mata(allt, konfig); bygg(y); return y; })();

  it('spåret växer 37 punkter i taget → exakt samma rutor som när allt matas på en gång (ingen ombyggnad)', () => {
    const y = new AvverkadYta(konfig);
    const langst = Math.max(...dagar.map((d) => d.punkter.length));
    for (let n = 37; ; n += 37) {
      const k = allt.map((a) => ({ ...a, punkter: a.punkter.slice(0, n) }));
      y.mata(k, konfig); bygg(y);
      if (n >= langst) break;
    }
    expect(y.totalM2()).toBe(engang.totalM2());
    for (const o of omr) expect(y.omradeM2(o.id)).toBe(engang.omradeM2(o.id));
    expect(y.perDagHa()).toEqual(engang.perDagHa());
    expect(y.ombyggen).toBe(1);                                      // bara första bygget
  });

  it('ett anrop utan något nytt köar inget och ändrar inget', () => {
    const y = new AvverkadYta(konfig);
    y.mata(allt, konfig); bygg(y);
    const m2 = y.totalM2();
    expect(y.mata(allt, konfig)).toBe(false);
    expect(y.klar()).toBe(true);
    expect(y.totalM2()).toBe(m2);
    expect(y.ombyggen).toBe(1);
  });

  it('dagarna kan komma i vilken ordning som helst: första dagen per ruta är den tidigaste, inte den som matades först', () => {
    const y = new AvverkadYta(konfig);
    y.mata([...allt].reverse(), konfig); bygg(y);
    expect(y.totalM2()).toBe(engang.totalM2());
    expect(y.perDagHa()).toEqual(engang.perDagHa());
    for (const o of omr) expect(y.omradeM2(o.id)).toBe(engang.omradeM2(o.id));
  });

  it('spåret skrivs om (kortare) → ombyggnad, inte en gammal siffra', () => {
    const y = new AvverkadYta(konfig);
    y.mata(allt, konfig); bygg(y);
    const kortare = allt.map((a, i) => (i === 0 ? { ...a, punkter: a.punkter.slice(0, Math.floor(a.punkter.length / 2)) } : a));
    y.mata(kortare, konfig); bygg(y);
    const facit = new AvverkadYta(konfig); facit.mata(kortare, konfig); bygg(facit);
    expect(y.ombyggen).toBe(2);
    expect(y.totalM2()).toBe(facit.totalM2());
    expect(y.totalM2()).toBeLessThan(engang.totalM2());
  });

  it('sista punkten ändras utan att längden gör det (källan omskriven) → ombyggnad', () => {
    const y = new AvverkadYta(konfig);
    y.mata(allt, konfig); bygg(y);
    const k = allt.map((a, i) => (i === 0 ? { ...a, punkter: a.punkter.map((p, j, l) => (j === l.length - 1 ? { lat: p.lat + 0.0005, lng: p.lng } : p)) } : a));
    y.mata(k, konfig); bygg(y);
    expect(y.ombyggen).toBe(2);
  });

  it('nya områden/ringar → nytt rutnät och rätt siffror för de nya', () => {
    const y = new AvverkadYta(konfig);
    y.mata(allt, konfig); bygg(y);
    const omr2 = rutor(ring, 2, 2);
    const konfig2 = { ringar: [ring], omraden: omr2.map((o) => ({ id: o.id, ring: o.ring })) };
    y.mata(allt, konfig2); bygg(y);
    const facit = new AvverkadYta(konfig2); facit.mata(allt, konfig2); bygg(facit);
    expect(y.ombyggen).toBe(2);
    for (const o of omr2) expect(y.omradeM2(o.id)).toBe(facit.omradeM2(o.id));
    expect(y.omradeM2('t00')).toBeGreaterThan(0);
  });

  it('tempot: en dag som bara tillför en liten kant (< 0,01 ha) kommer inte med i perDag, men räknas i totalen', () => {
    const L0 = 56.35, G0 = 15.05, mLat = 1 / 111_320, mLng = 1 / (111_320 * Math.cos(L0 * Math.PI / 180));
    const at = (x: number, y: number): SparPunkt => ({ lat: L0 + y * mLat, lng: G0 + x * mLng });
    const ringS: Punkt[] = [[G0 - 0.01, L0 - 0.01], [G0 + 0.01, L0 - 0.01], [G0 + 0.01, L0 + 0.01], [G0 - 0.01, L0 + 0.01]];
    const omrS = [{ id: 'a', ring: ringS }];
    const kS = { ringar: [ringS], omraden: omrS };
    const y = new AvverkadYta(kS);
    const dag1 = Array.from({ length: 11 }, (_, i) => at(0, i * 10));            // 0→100 m
    const dag2 = [...dag1, at(0, 103)];                                         // 3 m längre: ≈ 60 m² ny yta = 0,006 ha
    y.mata([{ id: 'd1', dag: 100, framsteg: true, punkter: dag1 }, { id: 'd2', dag: 101, framsteg: true, punkter: dag2 }], kS); bygg(y);
    const andraDagen = y.totalM2();
    const bara1 = new AvverkadYta(kS); bara1.mata([{ id: 'd1', dag: 100, framsteg: true, punkter: dag1 }], kS); bygg(bara1);
    expect(andraDagen - bara1.totalM2()).toBeGreaterThan(20);                  // dag 2 tillförde något ...
    expect(andraDagen - bara1.totalM2()).toBeLessThan(100);                    // ... men under 0,01 ha
    expect(y.perDagHa().map((d) => d.dag)).toEqual([100]);
  });

  it('en dag som inte är med i framstegen (framsteg: false) räknas i hela trakten men inte i områdena', () => {
    const y = new AvverkadYta(konfig);
    y.mata(allt.map((a) => ({ ...a, framsteg: false })), konfig); bygg(y);
    expect(y.totalM2()).toBe(engang.totalM2());
    for (const o of omr) expect(y.omradeM2(o.id)).toBe(0);
    expect(y.perDagHa()).toEqual([]);
  });
});

// ═══ KANTREGELN ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════
describe('avverkadYta — samma kantregel som hyttsparTillLinjer', () => {
  const LAT0 = 56.35, LNG0 = 15.05, R = 6371008.8, RAD = Math.PI / 180;
  const p = (x: number, y: number): SparPunkt => ({ lat: LAT0 + y / (R * RAD), lng: LNG0 + x / (R * Math.cos(LAT0 * RAD) * RAD) });
  const ring: Punkt[] = [[LNG0 - 0.01, LAT0 - 0.01], [LNG0 + 0.01, LAT0 - 0.01], [LNG0 + 0.01, LAT0 + 0.01], [LNG0 - 0.01, LAT0 + 0.01]];
  const yta = (punkter: SparPunkt[]) => { const y = new AvverkadYta({ ringar: [ring], omraden: [] }); y.mata([{ id: 'a', dag: 1, framsteg: true, punkter }], { ringar: [ring], omraden: [] }); bygg(y); return y; };

  it('en kant på 100 m ritas (≈ 100×20 + två halvcirklar)', () => {
    expect(yta([p(0, 0), p(0, 100)]).totalM2()).toBeGreaterThan(2000 + Math.PI * 100 - 150);
  });
  it('en kant över 200 m (GPS-hopp, maskinen på trailer) ritas inte — ingen yta alls', () => {
    const y = yta([p(0, 0), p(0, 500)]);
    expect(y.totalM2()).toBe(0);
    expect(y.harSpar()).toBe(false);
  });
  it('ett hopp bryter spåret men resten ritas: 0→100, hopp, 700→800 ger två stråk', () => {
    const tva = yta([p(0, 0), p(0, 100), p(0, 700), p(0, 800)]).totalM2();
    const ett = yta([p(0, 0), p(0, 100)]).totalM2();
    expect(tva).toBeCloseTo(2 * ett, -2);
  });
  it('ogiltiga punkter hoppas över och bryter inget', () => {
    const med = yta([p(0, 0), { lat: NaN, lng: 0 }, p(0, 100)]).totalM2();
    expect(med).toBeCloseTo(yta([p(0, 0), p(0, 100)]).totalM2(), 6);
  });
});

// ═══ 3. TIDEN ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// H8:s läge (fart_logg 2026-12-03): v_spar_hist_pkt 8 916, Santhe har 11 områden, ca 20 dagar. Scenariot byggs av Skälvikens riktiga spår: de sex riktiga
// dagarna plus förskjutna kopior (några meter åt sidan, nya datum) tills det är ~9 000 punkter — samma form som mätningen i PR-texten.
function stortScenario() {
  const { dagar: riktiga, ring } = skalviken();
  const dagar: Dag[] = [];
  let n = 0;
  const lagg = (datum: string, pts: SparPunkt[], dx = 0, dy = 0) => {
    const mLng = 1 / (111_320 * Math.cos((pts[0].lat * Math.PI) / 180));
    dagar.push({ datum, punkter: pts.map((q) => ({ lat: q.lat + dy * M_LAT, lng: q.lng + dx * mLng })) });
    n += pts.length;
  };
  for (const r of riktiga) lagg(r.datum, r.punkter);
  const offs: [number, number][] = [[12, 8], [-15, 10], [20, -12], [-8, -18], [25, 15], [-22, -6], [10, 24], [-26, 14]];
  for (let k = 0, dag = 1; n < 8_900; k++, dag++) lagg(`2026-11-${String(dag).padStart(2, '0')}`, riktiga[k % riktiga.length].punkter, ...offs[Math.floor(k / riktiga.length) % offs.length]);
  dagar.sort((a, b) => a.datum.localeCompare(b.datum));
  return { dagar, ring, omr: rutor(ring, 4, 3, 11) };
}

describe('avverkadYta — tiden med H8:s spårstorlek (~9 000 historiska punkter, 11 områden, 20 dagar)', () => {
  const sc = stortScenario();
  const konfig = { ringar: [sc.ring], omraden: sc.omr.map((o) => ({ id: o.id, ring: o.ring })) };
  const kallor = kallorAv(sc.dagar, '2026-12-03');
  const median = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
  const nu = () => performance.now();

  it('scenariot är H8:s storlek', () => {
    const pkt = sc.dagar.reduce((a, d) => a + d.punkter.length, 0);
    expect(pkt).toBeGreaterThanOrEqual(8_900);
    expect(sc.omr.length).toBe(11);
    expect(sc.dagar.length).toBeGreaterThanOrEqual(15);
  });

  // GRÄNS: ett vanligt anrop (var 30:e sekund; inget nytt) får kosta högst 5 ms HÄR. Motivering: H8 är ~10–20× långsammare än den här maskinen (samma kod: 7,6 s
  // på H8 mot ca 0,9 s här för det gamla sättet), och ett anrop som blockerar tråden längre än ~50–100 ms syns som hack i kartan. 5 ms här ≈ 50–100 ms på H8 i värsta fall;
  // uppmätt är det ca 0,05 ms. Det gamla sättet tog här hundratals ms — alltså faller testet direkt om någon åter räknar om allt vid varje anrop.
  it('GRÄNS: ett anrop utan något nytt (mata + klar + läsning av alla resultat) tar högst 5 ms, median över 40 anrop', () => {
    const y = new AvverkadYta(konfig);
    y.mata(kallor, konfig); bygg(y);
    const tider: number[] = [];
    for (let i = 0; i < 40; i++) {
      const t0 = nu();
      y.mata(kallor, konfig);
      if (!y.klar()) y.arbeta(AVVERKAT_SKIVA_MS);
      y.totalM2(); for (const o of sc.omr) y.omradeM2(o.id); y.perDagHa();
      tider.push(nu() - t0);
    }
    expect(y.ombyggen).toBe(1);                                      // inget av anropen byggde om något
    expect(median(tider)).toBeLessThan(5);
  });

  it('GRÄNS: 20 nya punkter på dagens spår (en minuts körning) kostar högst 10 ms HÄR att lägga in och måla', () => {
    const y = new AvverkadYta(konfig);
    y.mata(kallor, konfig); bygg(y);
    const sista = kallor[kallor.length - 1];
    const tider: number[] = [];
    let punkter = sista.punkter;
    for (let i = 0; i < 20; i++) {
      punkter = [...punkter, ...Array.from({ length: 20 }, (_, j) => ({ lat: punkter[punkter.length - 1].lat + 0.00001 * (j + 1), lng: punkter[punkter.length - 1].lng }))];
      const k = kallor.map((a) => (a === sista ? { ...a, punkter } : a));
      const t0 = nu();
      y.mata(k, konfig); bygg(y, 1000);
      tider.push(nu() - t0);
    }
    expect(y.ombyggen).toBe(1);
    expect(median(tider)).toBeLessThan(10);
  });

  // GRÄNS: första bygget (maskerna + alla dagars kanter) sprids i skivor. En skiva får ta högst budgeten + en liten överskjutning (ett radblock eller 32 kanter):
  // 6 ms budget → högst 25 ms HÄR. På H8 (10–20×) blir det ändå ett par hundra ms i värsta fall mot 7 600 för det gamla; i praktiken kör sidan en skiva per MessageChannel-
  // uppgift så att GPS, kartan och Chrome andas emellan. Testet faller om någon återgår till att bygga allt i ett svep (hela bygget tar här ~70 ms, inte under 25 i en skiva).
  it('GRÄNS: första bygget delas i skivor, ingen skiva tar mer än 25 ms (budget 6 ms)', () => {
    const y = new AvverkadYta(konfig);
    y.mata(kallor, konfig);
    let skivor = 0, langsta = 0, totalt = 0;
    while (true) {
      const t0 = nu();
      const klar = y.arbeta(AVVERKAT_SKIVA_MS);
      const d = nu() - t0;
      skivor++; totalt += d; langsta = Math.max(langsta, d);
      if (klar) break;
      if (skivor > 100_000) throw new Error('aldrig klar');
    }
    expect(skivor).toBeGreaterThan(2);                               // det delades faktiskt
    expect(langsta).toBeLessThan(25);
    expect(totalt).toBeGreaterThan(0);
  });

  it('en skiva respekterar klockan (injicerad): med budget 0 görs högst ett steg per anrop och bygget blir ändå klart och riktigt', () => {
    const y = new AvverkadYta(konfig);
    y.mata(kallor, konfig);
    let anrop = 0;
    const klocka = () => anrop++;                                    // varje läsning av klockan går framåt 1 ms
    let skivor = 0;
    while (!y.arbeta(0.5, klocka)) { if (++skivor > 1_000_000) throw new Error('aldrig klar'); }
    expect(skivor).toBeGreaterThan(50);                              // jämfört med den riktiga klockan (~11 skivor) → klockan styr
    {                                                                 // redan den FÖRSTA skivan stannar mitt i maskbygget (klockan läses efter varje steg)
      const z = new AvverkadYta(konfig); z.mata(kallor, konfig);
      const fore = z.info().steg;
      let a = 0; z.arbeta(0.5, () => a++);
      expect(fore).toBeGreaterThan(5);
      expect(z.info().steg).toBeGreaterThan(0);
      expect(z.info().steg).toBeLessThan(fore);
    }
    const facit = new AvverkadYta(konfig); facit.mata(kallor, konfig); bygg(facit);
    expect(y.totalM2()).toBe(facit.totalM2());
    for (const o of sc.omr) expect(y.omradeM2(o.id)).toBe(facit.omradeM2(o.id));
  });
});
