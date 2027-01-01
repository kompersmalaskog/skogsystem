// AVVERKAD YTA, INKREMENTELLT (2026-12-03). Ersätter att räkna om hela rastret för alla dagars spår vid varje anrop.
//
// BAKGRUND. `raknaAvverkat` (components/planering/PlannerKarna.tsx) kördes var 30:e sekund och gjorde 1 + (antal områden) + (antal dagar) FULLA rastreringar av skördarens
// alla spår: en för hela trakten, en per område och en per dag (tempot, "kumulativt över alla dagar"). H8-mätningen 2026-12-03 (fart_logg minikarta:minut) visade
// 7,6–7,9 s PER ANROP och ~22 s låst per minut — på Santhe med ca 9 000 historiska punkter, 11 områden och 20 dagar blir det ca 30 rastreringar à 250 ms.
// Rastret ändras ALDRIG bakåt (spåret bara växer), så det räcker att lägga till det nya.
//
// HUR. Ett rutnät med FAST ursprung (traktens och områdenas gemensamma ruta, ruta 2 m som förut — `AVVERKAT_BUFFERT_M` 10 m runt varje kant) byggs en gång.
// Varje ruta minns första dagen som körts över den (`val`, dagnummer). Räknarna uppdateras när en ruta FÖRSTA gången täcks (eller täcks av en tidigare dag):
//   · hela trakten      = antal täckta rutor inom traktens ringar (`inTrakt`), eller alla om trakten saknar gräns (som avverkadAreaM2)
//   · per område        = täckta rutor inom just områdets ring (bitmask per ruta, upp till 32 områden per ord)
//   · per dag (tempot)  = histogram över första-dagen för rutor inom NÅGOT område — kumulativ summa dag för dag = exakt det gamla "union av dagarna hittills"
// Därför är ett läsanrop O(antal områden + antal dagar), inte O(spårpunkter).
//
// NYA PUNKTER läggs till stegvis: varje källa (en dag ur databasen, eller det som den här maskinen loggat live) minns hur långt den kommit; nästa anrop
// lägger bara till punkterna efter det. Hoppar spåret bakåt (kortare än förut, annan sista punkt) räknas allt om från början — spåret är append-only, men
// kontrollen kostar nästan inget. Kantregeln är samma som hyttsparTillLinjer: två punkter i följd bildar en kant om de ligger högst 200 m isär
// (`HYTTSPAR_SEGMENT_GAP_M`); en ensam punkt utan granne ritas inte.
//
// HUVUDTRÅDEN. Arbetet görs i skivor (`arbeta(budgetMs)`) som sidan schemalägger med MessageChannel (lib/avverkadSchema) — en skiva tar några ms, aldrig sekunder.
// Första bygget på en seg maskin (≈ ett gammalt anrop) sprids alltså över många skivor i stället för att frysa sidan. Resultaten är giltiga först när
// `klar()` är sann; sidan visar förra värdet tills dess.
//
// SKILLNAD MOT avverkadAreaM2 (mätt i avverkadYta.test.ts mot det gamla på riktiga spår): rutnätets ursprung är fast i stället för spårets ruta, så rutornas
// kanter ligger annorlunda mot arealen — samma mätosäkerhet som en rutstorlek på 2 m alltid haft (några promille), aldrig en systematisk skillnad.

import { AVVERKAT_BUFFERT_M, type Punkt } from './avverkadAreal';
import { HYTTSPAR_SEGMENT_GAP_M } from './hyttspar';

const JORDRADIE_M = 6371008.8;
const MAX_RUTOR = 4_000_000;
const RAD = Math.PI / 180;
/** Så många rutrader fylls per steg när ringarna läggs in i rutnätet. */
const RADBLOCK = 64;

export interface YtaOmrade { id: string; ring: readonly Punkt[] }
export interface YtaKonfig {
  /** Traktens ringar ([lng,lat]); tom/saknas = ingen klippning av hela trakten. */
  ringar: readonly (readonly Punkt[])[];
  omraden: readonly YtaOmrade[];
  bufferM?: number;
  cellM?: number;
}
/** En punkt ur hyttspåret (samma form som lib/hyttspar HyttPunkt, bara det som behövs). */
export interface SparPunkt { lat: number; lng: number }
export interface YtaKalla {
  /** Stabilt namn per källa: `db:2026-11-30` eller `live`. */
  id: string;
  /** Dagnummer (se dagNummer) — samma för databasens rad och det som loggas live för samma dag. */
  dag: number;
  /** Räknas källan med i områdena och tempot (dagar t.o.m. idag)? Hela trakten räknar alla. */
  framsteg: boolean;
  punkter: readonly SparPunkt[];
}

export function dagNummer(datum: string): number {
  const [a, b, c] = datum.split('-').map(Number);
  const t = Date.UTC(a, (b || 1) - 1, c || 1);
  return Number.isFinite(t) ? Math.max(1, Math.round(t / 86_400_000)) : 1;
}

/** Dagnumret tillbaka till 'YYYY-MM-DD' (tempots datum i lib/omradeFramsteg). */
export function datumFranDag(dag: number): string { return new Date(dag * 86_400_000).toISOString().slice(0, 10); }

/** Så många millisekunder får en skiva arbeta innan sidan får andas (lib/avverkadSchema). */
export const AVVERKAT_SKIVA_MS = 6;

const gilt = (p: SparPunkt | null | undefined): p is SparPunkt => !!p && Number.isFinite(p.lat) && Number.isFinite(p.lng);
function haversine(a: SparPunkt, b: SparPunkt): number {
  const dLat = (b.lat - a.lat) * RAD, dLng = (b.lng - a.lng) * RAD;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dLng / 2) ** 2;
  return 2 * JORDRADIE_M * Math.asin(Math.min(1, Math.sqrt(s)));
}

interface KallaTillstand {
  dag: number;
  framsteg: boolean;
  /** Hur många punkter ur källan som är inlagda i kön (inte nödvändigtvis målade än). */
  koat: number;
  /** Sista giltiga punkten som lagts i kön — kantens ena ände nästa gång, och kontrollen att spåret inte skrivits om. */
  sista: SparPunkt | null;
  /** Lika många punkter som `koat` räknade fram till sista punkten, för kontrollen. */
  sistaIndex: number;
}
interface Jobb { kalla: KallaTillstand; punkter: readonly SparPunkt[]; fran: number; till: number; forra: SparPunkt | null }

export class AvverkadYta {
  private buffert: number;
  private cell = 2;
  private nx = 0; private ny = 0; private x0 = 0; private y0 = 0;
  private lng0 = 0; private lat0 = 0; private kx = 1; private ky = 1;
  private harRutnat = false;
  private utanRingar = false;
  private tot = new Uint8Array(0);          // täckt av NÅGON källa
  private val = new Uint16Array(0);         // första dagen (bland framsteg-källor) som körts över rutan, 0 = ingen
  private inTrakt = new Uint8Array(0);      // inom traktens ringar (alla 1 utan ringar)
  private inUnion = new Uint8Array(0);      // inom NÅGOT område
  private omrMask = new Uint32Array(0);     // bit per område, W ord per ruta
  private W = 0;
  private antalOmraden = 0;
  private omradeId: string[] = [];
  private omrCount: number[] = [];
  private totCount = 0;
  private dagHist = new Int32Array(65536);
  private dagMin = 65535; private dagMax = 0;
  private kantAntal = 0;
  private kallor = new Map<string, KallaTillstand>();
  private kon: Jobb[] = [];
  /** Maskbygget (ringarna fylls i rutnätet) delat i små steg som körs före första målningen — så inte heller det fryser sidan. */
  private steg: (() => void)[] = [];
  private nyckel = '';
  private behovOmbygge = false;
  /** Antal gånger rutnätet byggts om (tester och mätning). */
  ombyggen = 0;

  constructor(private konfig: YtaKonfig) {
    this.buffert = konfig.bufferM ?? AVVERKAT_BUFFERT_M;
  }

  /** Samma konfiguration = samma rutnät. Ändras ringarna/områdena byter nyckeln och motorn bygger om. */
  static nyckelFor(k: YtaKonfig): string {
    const rf = (r: readonly Punkt[]) => `${r.length}:${r.length ? `${r[0][0].toFixed(6)},${r[0][1].toFixed(6)}|${r[r.length - 1][0].toFixed(6)},${r[r.length - 1][1].toFixed(6)}|${r[r.length >> 1][0].toFixed(6)}` : ''}`;
    return `${k.ringar.map(rf).join(';')}#${k.omraden.map((o) => `${o.id}=${rf(o.ring)}`).join(';')}#${k.bufferM ?? ''}#${k.cellM ?? ''}`;
  }

  // ═══ RUTNÄTET ══════════════════════════════════════════════════════════════════════════════════════════════════════════════════

  private proj = (lng: number, lat: number): [number, number] => [(lng - this.lng0) * this.kx, (lat - this.lat0) * this.ky];

  /** Bygger rutnätet över ringarnas gemensamma ruta (trakt + områden). Utan ringar: spårets ruta + 1 km marginal (ger ombyggnad om spåret går utanför). */
  private byggRutnat(kallor: readonly YtaKalla[]): void {
    this.ombyggen++;
    const ringar = this.konfig.ringar.map((r) => r.filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]))).filter((r) => r.length >= 3);
    const omrRingar = this.konfig.omraden.map((o) => ({ id: o.id, ring: o.ring.filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1])) as Punkt[] })).filter((o) => o.ring.length >= 3);
    this.utanRingar = ringar.length === 0;
    // projektionens mitt: medelvärdet av alla ringhörn (fast per konfiguration); utan ringar spårets första punkt
    let sLng = 0, sLat = 0, n = 0;
    for (const r of ringar) for (const p of r) { sLng += p[0]; sLat += p[1]; n++; }
    for (const o of omrRingar) for (const p of o.ring) { sLng += p[0]; sLat += p[1]; n++; }
    if (n === 0) for (const k of kallor) for (const p of k.punkter) { if (gilt(p)) { sLng += p.lng; sLat += p.lat; n++; break; } }
    if (n === 0) { this.harRutnat = false; return; }
    this.lng0 = sLng / n; this.lat0 = sLat / n;
    this.kx = JORDRADIE_M * Math.cos(this.lat0 * RAD) * RAD; this.ky = JORDRADIE_M * RAD;

    let ax0 = Infinity, ay0 = Infinity, ax1 = -Infinity, ay1 = -Infinity;
    const ut = (lng: number, lat: number) => { const [x, y] = this.proj(lng, lat); if (x < ax0) ax0 = x; if (x > ax1) ax1 = x; if (y < ay0) ay0 = y; if (y > ay1) ay1 = y; };
    for (const r of ringar) for (const p of r) ut(p[0], p[1]);
    for (const o of omrRingar) for (const p of o.ring) ut(p[0], p[1]);
    if (this.utanRingar && omrRingar.length === 0) {
      for (const k of kallor) for (const p of k.punkter) if (gilt(p)) ut(p.lng, p.lat);
      if (!(ax1 >= ax0)) { this.harRutnat = false; return; }
      ax0 -= 1000; ay0 -= 1000; ax1 += 1000; ay1 += 1000;
    }
    this.x0 = ax0; this.y0 = ay0;
    const w = ax1 - ax0, h = ay1 - ay0;
    if (!(w > 0) || !(h > 0)) { this.harRutnat = false; return; }
    this.cell = Math.max(this.konfig.cellM ?? 2, Math.sqrt((w * h) / MAX_RUTOR));
    this.nx = Math.max(1, Math.ceil(w / this.cell)); this.ny = Math.max(1, Math.ceil(h / this.cell));
    const N = this.nx * this.ny;
    this.tot = new Uint8Array(N); this.val = new Uint16Array(N);
    this.inTrakt = new Uint8Array(N); this.inUnion = new Uint8Array(N);
    this.antalOmraden = omrRingar.length;
    this.omradeId = omrRingar.map((o) => o.id); this.omrCount = omrRingar.map(() => 0);
    this.W = Math.max(1, Math.ceil(this.antalOmraden / 32));
    this.omrMask = this.antalOmraden > 0 ? new Uint32Array(N * this.W) : new Uint32Array(0);
    this.totCount = 0; this.kantAntal = 0; this.dagHist.fill(0); this.dagMin = 65535; this.dagMax = 0;

    this.steg.length = 0;
    if (this.utanRingar) this.inTrakt.fill(1);
    else for (const r of ringar) this.koaFyllning(r, (i) => { this.inTrakt[i] = 1; });
    omrRingar.forEach((o, idx) => this.koaFyllning(o.ring, (i) => { this.inUnion[i] = 1; this.omrMask[i * this.W + (idx >> 5)] |= (1 << (idx & 31)) >>> 0; }));
    this.harRutnat = true;
  }

  /** Scanline med jämn/udda-regeln på rutornas mitt — samma sak som punktIRing på varje rutas mitt, men O(rader × kanter + fyllda rutor). Delas i radblock som körs som egna steg. */
  private koaFyllning(ring: readonly Punkt[], satt: (index: number) => void): void {
    const p = ring.map((q) => this.proj(q[0], q[1]));
    let ymin = Infinity, ymax = -Infinity;
    for (const q of p) { if (q[1] < ymin) ymin = q[1]; if (q[1] > ymax) ymax = q[1]; }
    const r0 = Math.max(0, Math.floor((ymin - this.y0) / this.cell)), r1 = Math.min(this.ny - 1, Math.ceil((ymax - this.y0) / this.cell));
    for (let a = r0; a <= r1; a += RADBLOCK) this.steg.push(() => this.fyllRader(p, a, Math.min(r1, a + RADBLOCK - 1), satt));
  }
  private fyllRader(p: [number, number][], ra: number, rb: number, satt: (index: number) => void): void {
    const m = p.length;
    const xs: number[] = [];
    for (let iy = ra; iy <= rb; iy++) {
      const y = this.y0 + (iy + 0.5) * this.cell;
      xs.length = 0;
      for (let i = 0, j = m - 1; i < m; j = i++) {
        const yi = p[i][1], yj = p[j][1];
        if ((yi > y) !== (yj > y)) xs.push(p[i][0] + ((y - yi) * (p[j][0] - p[i][0])) / (yj - yi));
      }
      if (xs.length < 2) continue;
      xs.sort((u, v) => u - v);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        let u = Math.ceil((xs[k] - this.x0) / this.cell - 0.5), v = Math.ceil((xs[k + 1] - this.x0) / this.cell - 0.5) - 1;
        if (u < 0) u = 0; if (v > this.nx - 1) v = this.nx - 1;
        for (let ix = u; ix <= v; ix++) satt(iy * this.nx + ix);
      }
    }
  }

  // ═══ MATA IN SPÅR ══════════════════════════════════════════════════════════════════════════════════════════════════════════════

  /**
   * Ger motorn alla källor (databasens dagar + det som loggats live). Bara det som är NYTT sedan förra anropet läggs i kön; det mesta av tiden är det noll eller
   * några punkter. Är konfigurationen ny, eller har någon källa skrivits om, byggs allt om (och matas om från början i samma anrop).
   * Returnerar sant om något nytt lades i kön (sidan behöver då schemalägga arbete).
   */
  mata(kallor: readonly YtaKalla[], konfig?: YtaKonfig): boolean {
    if (konfig) {
      const n = AvverkadYta.nyckelFor(konfig);
      if (n !== this.nyckel) { this.konfig = konfig; this.buffert = konfig.bufferM ?? AVVERKAT_BUFFERT_M; this.nyckel = n; this.nollstall(); }
    } else if (!this.nyckel) this.nyckel = AvverkadYta.nyckelFor(this.konfig);
    if (this.behovOmbygge) this.nollstall();
    // en källa som skrivits om (kortare, ändrad sista punkt, annan dag) kräver ombyggnad — kollas innan något köas
    for (const k of kallor) {
      const t = this.kallor.get(k.id);
      if (!t) continue;
      if (t.dag !== k.dag || t.framsteg !== k.framsteg || k.punkter.length < t.koat || !this.sistaStammer(t, k)) { this.nollstall(); break; }
    }
    let nytt = false;
    if (!this.harRutnat) { this.byggRutnat(kallor); }
    for (const k of kallor) {
      let t = this.kallor.get(k.id);
      if (!t) { t = { dag: k.dag, framsteg: k.framsteg, koat: 0, sista: null, sistaIndex: -1 }; this.kallor.set(k.id, t); }
      if (k.punkter.length > t.koat) {
        // kantens första punkt är sista giltiga punkten förra gången (om den fanns)
        this.kon.push({ kalla: t, punkter: k.punkter, fran: t.koat, till: k.punkter.length, forra: t.sista });
        // sista giltiga punkten i det nya stycket, för nästa anrop
        for (let i = k.punkter.length - 1; i >= t.koat; i--) if (gilt(k.punkter[i])) { t.sista = k.punkter[i]; t.sistaIndex = i; break; }
        t.koat = k.punkter.length;
        nytt = true;
      }
    }
    return nytt;
  }

  private sistaStammer(t: KallaTillstand, k: YtaKalla): boolean {
    if (t.sistaIndex < 0 || !t.sista) return true;
    const p = k.punkter[t.sistaIndex];
    return !!p && p.lat === t.sista.lat && p.lng === t.sista.lng;
  }

  private nollstall(): void {
    this.kon.length = 0; this.steg.length = 0; this.kallor.clear(); this.harRutnat = false; this.behovOmbygge = false;
    this.totCount = 0; this.kantAntal = 0; this.dagHist.fill(0); this.dagMin = 65535; this.dagMax = 0;
  }

  /** Något väntar på att målas. */
  klar(): boolean { return this.kon.length === 0 && this.steg.length === 0; }

  /** Arbetar högst `budgetMs` millisekunder. Returnerar sant när kön är tom. */
  arbeta(budgetMs: number, nu: () => number = () => (typeof performance !== 'undefined' ? performance.now() : Date.now())): boolean {
    const slut = nu() + budgetMs;
    let kant = 0;
    while (this.steg.length > 0) { this.steg.shift()!(); if (nu() >= slut) return false; }   // masken först: målningen läser den
    while (this.kon.length > 0) {
      const j = this.kon[0];
      let forra = j.forra;
      let i = j.fran;
      for (; i < j.till; i++) {
        const p = j.punkter[i];
        if (!gilt(p)) continue;
        if (forra) {
          const avst = haversine(forra, p);
          if (!(Number.isFinite(avst) && avst > HYTTSPAR_SEGMENT_GAP_M)) this.markeraKant(forra, p, j.kalla);
        }
        forra = p;
        if ((++kant & 31) === 0 && nu() >= slut) { i++; break; }
      }
      if (i >= j.till) { this.kon.shift(); }
      else { j.fran = i; j.forra = forra; return false; }
    }
    return true;
  }

  private markeraKant(a: SparPunkt, b: SparPunkt, kalla: KallaTillstand): void {
    if (!this.harRutnat) return;
    const [ax, ay] = this.proj(a.lng, a.lat), [bx, by] = this.proj(b.lng, b.lat);
    this.kantAntal++;
    const buf = this.buffert, cell = this.cell, nx = this.nx, ny = this.ny, x0 = this.x0, y0 = this.y0;
    const minx = Math.min(ax, bx) - buf, maxx = Math.max(ax, bx) + buf, miny = Math.min(ay, by) - buf, maxy = Math.max(ay, by) + buf;
    const ix0 = Math.max(0, Math.floor((minx - x0) / cell)), ix1 = Math.min(nx - 1, Math.floor((maxx - x0) / cell));
    const iy0 = Math.max(0, Math.floor((miny - y0) / cell)), iy1 = Math.min(ny - 1, Math.floor((maxy - y0) / cell));
    // utan ringar och utan områden är rutnätet spårets egen ruta + marginal: går en kant utanför den byggs det om vid nästa mata() (allt matas om)
    if (this.utanRingar && this.antalOmraden === 0 && (minx < x0 || maxx > x0 + nx * cell || miny < y0 || maxy > y0 + ny * cell)) this.behovOmbygge = true;
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy, b2 = buf * buf;
    const ord = kalla.dag, fram = kalla.framsteg;
    for (let iy = iy0; iy <= iy1; iy++) {
      const cy = y0 + (iy + 0.5) * cell;
      for (let ix = ix0; ix <= ix1; ix++) {
        const cx = x0 + (ix + 0.5) * cell;
        let t = l2 > 0 ? ((cx - ax) * dx + (cy - ay) * dy) / l2 : 0;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const px = ax + t * dx - cx, py = ay + t * dy - cy;
        if (px * px + py * py > b2) continue;
        this.satt(iy * nx + ix, ord, fram);
      }
    }
  }

  private satt(idx: number, ord: number, fram: boolean): void {
    if (this.tot[idx] === 0) { this.tot[idx] = 1; if (this.inTrakt[idx]) this.totCount++; }
    if (!fram) return;
    const v = this.val[idx];
    if (v !== 0 && ord >= v) return;
    this.val[idx] = ord;
    if (this.inUnion[idx]) { if (v !== 0) this.dagHist[v]--; this.dagHist[ord]++; if (ord < this.dagMin) this.dagMin = ord; if (ord > this.dagMax) this.dagMax = ord; }
    if (v === 0 && this.antalOmraden > 0) {
      const W = this.W, base = idx * W;
      for (let w = 0; w < W; w++) {
        let bits = this.omrMask[base + w];
        while (bits !== 0) { const lag = bits & -bits; this.omrCount[(w << 5) + 31 - Math.clz32(lag)]++; bits ^= lag; }
      }
    }
  }

  // ═══ RESULTAT ══════════════════════════════════════════════════════════════════════════════════════════════════════════════════

  /** Något spår har målats (minst en kant). */
  harSpar(): boolean { return this.kantAntal > 0; }
  /** Avverkad yta i hela trakten, m². */
  totalM2(): number { return this.totCount * this.cell * this.cell; }
  /** Avverkad yta inom ett område, m² (0 om området inte finns). */
  omradeM2(id: string): number { const i = this.omradeId.indexOf(id); return i < 0 ? 0 : this.omrCount[i] * this.cell * this.cell; }
  /** Ny yta (ha) per dag inom något område: varje dags tillskott mot dagarna före — exakt det gamla `perDag` i beraknaFramsteg. Dagar med ≤ 0,01 ha tas inte med. */
  perDagHa(): { dag: number; ha: number }[] {
    const ut: { dag: number; ha: number }[] = [];
    if (this.antalOmraden === 0) return ut;
    const ruta = this.cell * this.cell;
    let kum = 0, fore = 0;
    for (let d = this.dagMin; d <= this.dagMax; d++) {
      const n = this.dagHist[d];
      if (n === 0) continue;
      kum += n;
      const nu = (kum * ruta) / 10000, ny = nu - fore;
      fore = nu;
      if (ny > 0.01) ut.push({ dag: d, ha: ny });
    }
    return ut;
  }
  /** Rutstorlek och antal (tester, mätning). */
  info(): { cell: number; rutor: number; kon: number; steg: number } { return { cell: this.cell, rutor: this.nx * this.ny, kon: this.kon.length, steg: this.steg.length }; }
}
