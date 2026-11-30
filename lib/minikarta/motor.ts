// Minikarta (TESTSIDA, steg 1): motorn som äger allt som inte är gränssnitt — GPS-fixar (riktiga eller simulerade), ritning, det flytande fönstret, loggen.
// Den vet inget om React. Tre saker styr uppbyggnaden:
//   * INGET beror på requestAnimationFrame eller en timer för att RITA: en ritning startas av en GPS-fix (riktig GPS kommer som händelser från serieporten
//     eller geolocation) eller av klockslaget från en Worker (som simulerar en fix-ström och inte stryps av Chrome när sidan är dold). Den vanliga
//     `setInterval`-sonden finns bara för att MÄTA om Chrome stryper timers.
//   * Allt som testet ska besvara loggas med klockslag: synlighet i båda dokumenten, ritningar per minut, ritningstid, storleksförsök, hur och när fönstret
//     stängdes.
//   * Fönstrets knappar gör samma sak som sidans, eftersom föraren inte kan nå sidan när Dasa/Opti ligger överst.

import { byggPipInnehall, pipApi, PIP_BREDD, PIP_HOGD, PIP_KRYMP_HOGD, type PipInnehall, type PipVal } from './pipFonster';
import { forenklaGeometri, mittAv, type Forenklad } from './forenkla';
import { laggRitning, nyMatning, rund, sammanfatta, sammanfattningText, sekText, type Matning } from './matning';
import { nyRorelse, RORELSE, stegaRorelse, type Lage, type RorelseState } from './rorelse';
import { ritaMinikarta, STANDARD_RADIE_M, type RitUtfall } from './rita';
import { RutCache } from './rutor';
import { byggBana, nySim, simPosition, stegaSim, type SimBana, type SimState } from './simulering';
import type { LatLng } from './projektion';
import type { Logg } from './logg';

export type Kalla = 'sim' | 'riktig';
export type Visning = 'alltid' | 'foljer-innehall' | 'foljer-storlek';
export const SIM_FART_KMH = 4;
export const RIT_MIN_MS = 1000;            // högst en ritning per sekund
export const SAMMANFATTA_VAR_MS = 60_000;
export const JAMFOR_FAS_MS = 60_000;
export const RESIZE_UTAN_TRYCK_MS = 8_000;  // längre än Chromes 5 s "användaraktivitet" — annars är det inte "utan tryck"

export interface GpsFixIn { lat: number | null; lng: number | null; kurs: number | null; fart: number | null; giltig: boolean }
export interface GpsHandle { stop(): void; typ: string }
export interface MotorBeroenden {
  logg: Logg;
  gpsStart: (paFix: (f: GpsFixIn) => void) => GpsHandle;
  fartLogg?: (handelse: string, ms: number, detalj?: Record<string, number | string | null>) => void;
  /** Tickkälla: standard är en Worker. Testet kan skicka in en egen. */
  tick?: (f: (nu: number) => void) => () => void;
  fonsterApi?: () => ReturnType<typeof pipApi>;
  rutMall?: string;
  nu?: () => number;
  dpr?: () => number;
}

export interface Ogonblick {
  pipOppen: boolean; pipStod: boolean; pipOppetMs: number;
  huvudSyn: string; pipSyn: string; huvudFokus: boolean; pipFokus: boolean;
  kor: boolean; lage: Lage; visning: Visning; flyg: boolean; kalla: Kalla; kallaTyp: string;
  ritningarPerMin: number; senasteRitMs: number; timerGlappMs: number; langaUppgifter: number;
  jamfor: string | null; fartKmh: number | null; antalFixar: number; fixTyst: boolean;
}

/** Ren tickkälla ur en Worker: skickar klockslaget var sekund och påverkas inte av att huvudsidan är dold. Faller tillbaka på setInterval. */
export function workerTick(f: (nu: number) => void, logg: Logg): () => void {
  try {
    const url = URL.createObjectURL(new Blob(['setInterval(function(){postMessage(Date.now())},1000)'], { type: 'text/javascript' }));
    const w = new Worker(url);
    w.onmessage = (e) => f(Number(e.data) || Date.now());
    logg.add('Tick: Worker (1 Hz, oberoende av sidans timers)');
    return () => { w.terminate(); URL.revokeObjectURL(url); };
  } catch (e) {
    logg.add(`Tick: Worker gick inte (${(e as Error)?.message ?? e}) — sidans timer används, den kan strypas`);
    const id = setInterval(() => f(Date.now()), 1000);
    return () => clearInterval(id);
  }
}

export class MinikartaMotor {
  // — data
  private geometri: Forenklad | null = null;
  private bana: SimBana;
  private mitt: LatLng = { lat: 56.4, lng: 15.2 };
  // — inställningar
  kalla: Kalla = 'sim'; visning: Visning = 'alltid'; flyg = true; headingUp = true; radieM = STANDARD_RADIE_M;
  // — tillstånd
  private sim: SimState = nySim();
  private rorelse: RorelseState;
  private fix: { lat: number; lng: number; kurs: number; fart: number | null; tid: number } | null = null;
  private antalFixar = 0;
  private sistaRit = 0;
  private sistaUtfall: RitUtfall | null = null;
  private matning: Matning;
  private rutor: RutCache;
  private pip: Window | null = null;
  private pipInnehall: PipInnehall | null = null;
  private pipOppnadMs = 0;
  private stangerSjalv = false;
  private oppnareLamnar = false;
  private inline: HTMLCanvasElement | null = null;
  private stopTick: (() => void) | null = null;
  private gps: GpsHandle | null = null;
  private sonder: (() => void)[] = [];
  private lyssnare = new Set<() => void>();
  private sistaSammanfattning = 0;
  private timerGlappMax = 0;
  private langaUppgifter = 0;
  private jam: { fas: 'med' | 'utan'; start: number } | null = null;
  private jamResultat: string | null = null;
  private tick_ = 0;
  private krympt = false;
  private resizeLoggad = 0;

  constructor(private b: MotorBeroenden) {
    const nu = this.nu();
    this.bana = byggBana([], this.mitt);
    this.rorelse = nyRorelse('kor', nu);
    this.matning = nyMatning(nu);
    this.rutor = new RutCache(b.rutMall ?? '/api/forarkarta?layer=ortofoto&z={z}&x={x}&y={y}', () => { /* nästa ritning tar bilden */ });
  }

  private nu(): number { return this.b.nu ? this.b.nu() : Date.now(); }
  private dpr(): number { return this.b.dpr ? this.b.dpr() : (typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1); }
  private logg(t: string): void { this.b.logg.add(t, this.nu()); }
  private fart(h: string, ms: number, d?: Record<string, number | string | null>): void { try { this.b.fartLogg?.(h, ms, d); } catch { /* */ } }

  // ── inställningar ─────────────────────────────────────────────────────────────────────────────────────────────
  sattObjekt(geometri: unknown | null, reservMitt: LatLng | null): void {
    this.geometri = geometri ? forenklaGeometri(geometri as never) : null;
    const m = (this.geometri && mittAv(this.geometri.grans)) || reservMitt || this.mitt;
    this.mitt = m;
    this.bana = byggBana(this.geometri?.grans ?? [], m);
    this.sim = { ...nySim(), kor: this.sim.kor };
    this.fix = null;
    this.logg(`Objekt: ${this.geometri ? `${this.geometri.grans.length} gräns, ${this.geometri.ytor.length} hänsyn` : 'ingen geometri'} · bana ${Math.round(this.bana.langd)} m`);
    this.avisera();
  }
  sattKor(kor: boolean): void { this.sim = { ...this.sim, kor }; this.logg(`Simulering: ${kor ? 'KÖR' : 'STÅR STILL'}`); this.avisera(); }
  togglaKor(): void { this.sattKor(!this.sim.kor); }
  sattFlyg(p: boolean): void { this.flyg = p; this.logg(`Flygfoto: ${p ? 'på' : 'av'}`); this.uppdateraFonster(); this.avisera(); }
  togglaFlyg(): void { this.sattFlyg(!this.flyg); }
  sattVisning(v: Visning): void { this.visning = v; this.logg(`Läge: ${{ alltid: 'Alltid uppe', 'foljer-innehall': 'Följer maskinen (bara innehåll)', 'foljer-storlek': 'Följer maskinen (försöker ändra storlek)' }[v]}`); this.tillampaLage(true); this.avisera(); }
  sattKalla(k: Kalla): void {
    this.kalla = k;
    this.gps?.stop(); this.gps = null;
    if (k === 'riktig') {
      this.gps = this.b.gpsStart((f) => this.paRiktigFix(f));
      this.logg(`GPS: riktig (${this.gps.typ})`);
    } else this.logg('GPS: simulerad');
    this.avisera();
  }
  sattInline(c: HTMLCanvasElement | null): void { this.inline = c; }
  notera(text: string, fran = 'sidan'): void { this.logg(`NOTERA (${fran}): ${text || 'markering'} · ${this.synText()}`); this.fart('notera', 0, { text: text.slice(0, 80), fran }); }

  // ── start / stopp ─────────────────────────────────────────────────────────────────────────────────────────────
  start(): void {
    if (this.stopTick) return;
    const nu = this.nu();
    this.sistaSammanfattning = nu;
    this.stopTick = (this.b.tick ?? ((f) => workerTick(f, this.b.logg)))((t) => this.paTick(t));
    // Sonden: en vanlig timer som mäter hur mycket Chrome försenar den (strypning av dolda sidor syns här).
    let senast = performance.now();
    const sond = setInterval(() => {
      const n = performance.now(); const glapp = n - senast - 500; senast = n;
      if (glapp > this.timerGlappMax) this.timerGlappMax = glapp;
    }, 500);
    this.sonder.push(() => clearInterval(sond));
    try {
      const obs = new PerformanceObserver((l) => { this.langaUppgifter += l.getEntries().length; });
      obs.observe({ entryTypes: ['longtask'] });
      this.sonder.push(() => obs.disconnect());
    } catch { /* longtask stöds inte */ }
    const synBytte = () => { this.logg(`Synlighet: ${this.synText()}`); this.fart('synlighet', 0, { huvud: document.visibilityState, pip: this.pip?.document.visibilityState ?? null }); this.avisera(); };
    document.addEventListener('visibilitychange', synBytte); this.sonder.push(() => document.removeEventListener('visibilitychange', synBytte));
    const fokus = () => { this.logg(`Fokus huvudfönster: ${document.hasFocus() ? 'ja' : 'nej'}`); this.avisera(); };
    window.addEventListener('focus', fokus); window.addEventListener('blur', fokus);
    this.sonder.push(() => { window.removeEventListener('focus', fokus); window.removeEventListener('blur', fokus); });
    const lamnar = () => { this.oppnareLamnar = true; if (this.pip) this.logg(`Sidan lämnas/laddas om medan fönstret är öppet (öppet ${sekText(this.nu() - this.pipOppnadMs)}) — Chrome stänger fönstret`); };
    window.addEventListener('pagehide', lamnar); this.sonder.push(() => window.removeEventListener('pagehide', lamnar));
    this.logg(`Start · skärm ${Math.round(window.innerWidth)}×${Math.round(window.innerHeight)} · dpr ${this.dpr()} · kärnor ${navigator.hardwareConcurrency ?? '?'} · minne ${(navigator as unknown as { deviceMemory?: number }).deviceMemory ?? '?'} GB`);
  }
  stop(): void {
    this.stopTick?.(); this.stopTick = null;
    this.gps?.stop(); this.gps = null;
    for (const s of this.sonder.splice(0)) { try { s(); } catch { /* */ } }
    if (this.pip) this.stangPip(true);
  }

  // ── ström av positioner ───────────────────────────────────────────────────────────────────────────────────────
  private paTick(nu: number): void {
    this.tick_++;
    if (this.kalla === 'sim') {
      this.sim = stegaSim(this.sim, nu, SIM_FART_KMH);
      const p = simPosition(this.bana, this.sim.strackaM);
      this.paFix(p.pos.lat, p.pos.lng, p.kurs, this.sim.kor ? SIM_FART_KMH : 0, nu);
    }
    this.fonsterVakt(nu);
    this.sammanfattaVidBehov(nu);
    this.styrJamforelse(nu);
    this.uppdateraStatus();
    this.avisera();
  }
  private paRiktigFix(f: GpsFixIn): void {
    if (this.kalla !== 'riktig' || !f.giltig || f.lat == null || f.lng == null) return;
    const kurs = f.kurs ?? this.fix?.kurs ?? 0;
    this.paFix(f.lat, f.lng, kurs, f.fart, this.nu());
  }
  private paFix(lat: number, lng: number, kurs: number, fart: number | null, nu: number): void {
    this.fix = { lat, lng, kurs, fart, tid: nu };
    this.antalFixar++;
    const fore = this.rorelse.lage;
    this.rorelse = stegaRorelse(this.rorelse, fart, nu, RORELSE);
    if (this.rorelse.lage !== fore) { this.logg(`Rörelse: ${fore === 'kor' ? 'KÖR' : 'STILL'} → ${this.rorelse.lage === 'kor' ? 'KÖR' : 'STILL'} (${this.visning === 'alltid' ? 'ingen effekt, alltid uppe' : 'fönstret ändras'})`); this.tillampaLage(false); }
    if (nu - this.sistaRit >= RIT_MIN_MS) this.ritaNu(nu);
  }

  // ── ritning ───────────────────────────────────────────────────────────────────────────────────────────────────
  private visaKarta(): boolean { return this.visning === 'alltid' || this.rorelse.lage === 'kor'; }
  private mal(): { canvas: HTMLCanvasElement; w: number; h: number } | null {
    if (this.pip && this.pipInnehall) { const y = this.pipInnehall.yta(); return y.w > 0 && y.h > 0 ? { canvas: this.pipInnehall.canvas, ...y } : null; }
    if (this.inline) { const r = this.inline.getBoundingClientRect(); return r.width > 0 && r.height > 0 ? { canvas: this.inline, w: Math.round(r.width), h: Math.round(r.height) } : null; }
    return null;
  }
  ritaNu(nu: number): void {
    const f = this.fix;
    if (!f || !this.visaKarta()) return;
    const m = this.mal();
    if (!m) return;
    const dpr = this.dpr();
    const pw = Math.round(m.w * dpr), ph = Math.round(m.h * dpr);
    if (m.canvas.width !== pw || m.canvas.height !== ph) { m.canvas.width = pw; m.canvas.height = ph; }
    const ctx = m.canvas.getContext('2d');
    if (!ctx) return;
    this.sistaRit = nu;
    const t0 = performance.now();
    try {
      this.sistaUtfall = ritaMinikarta(ctx, { w: m.w, h: m.h, dpr, pos: { lat: f.lat, lng: f.lng }, kurs: f.kurs, fartKmh: f.fart, headingUp: this.headingUp, radieM: this.radieM, geometri: this.geometri, flyg: this.flyg, rutor: this.rutor, lage: this.rorelse.lage, kalla: this.kalla === 'sim' ? 'simulerad' : 'GPS' });
    } catch (e) { this.logg(`Ritfel: ${(e as Error)?.message ?? e}`); }
    laggRitning(this.matning, { t: nu, ms: performance.now() - t0, flyg: this.flyg });
  }

  // ── det flytande fönstret ─────────────────────────────────────────────────────────────────────────────────────
  pipStod(): boolean { return !!(this.b.fonsterApi ? this.b.fonsterApi() : pipApi()); }
  pipOppet(): boolean { return !!this.pip; }

  /** MÅSTE anropas direkt ur ett tryck (Chrome kräver användaraktivitet) — därför ingen await före requestWindow. */
  async oppnaPip(val: PipVal): Promise<void> {
    const api = this.b.fonsterApi ? this.b.fonsterApi() : pipApi();
    if (!api) { this.logg('Fönstret kan inte öppnas: webbläsaren saknar Document Picture-in-Picture'); return; }
    if (this.pip) { this.logg('Fönstret är redan öppet'); return; }
    const t0 = performance.now();
    const aktiv = (navigator as unknown as { userActivation?: { isActive: boolean } }).userActivation?.isActive;
    let w: Window;
    try {
      w = await api.requestWindow({ width: PIP_BREDD, height: PIP_HOGD, preferInitialWindowPlacement: val.preferInitialWindowPlacement, disallowReturnToOpener: val.disallowReturnToOpener });
    } catch (e) {
      this.logg(`Fönstret gick inte att öppna: ${(e as Error)?.name}: ${(e as Error)?.message} (aktivitet=${aktiv})`);
      this.fart('oppna-fel', 0, { fel: (e as Error)?.name ?? 'fel' });
      return;
    }
    this.pip = w; this.pipOppnadMs = this.nu(); this.stangerSjalv = false; this.oppnareLamnar = false; this.krympt = false;
    this.pipInnehall = byggPipInnehall(w.document, { onKor: () => this.togglaKor(), onFlyg: () => this.togglaFlyg(), onResize: () => this.forsokResize('fonster-tryck'), onNotera: () => this.notera('', 'fönstret') });
    this.uppdateraFonster();
    w.addEventListener('pagehide', () => this.paPipStangt());
    w.document.addEventListener('visibilitychange', () => { this.logg(`Synlighet: ${this.synText()}`); this.fart('synlighet', 0, { huvud: document.visibilityState, pip: w.document.visibilityState }); this.avisera(); });
    w.addEventListener('focus', () => this.logg('Fokus fönstret: ja'));
    w.addEventListener('blur', () => this.logg('Fokus fönstret: nej'));
    w.addEventListener('resize', () => { const n = this.nu(); if (n - this.resizeLoggad < 400) return; this.resizeLoggad = n; this.logg(`Fönstret ändrade storlek → ${w.innerWidth}×${w.innerHeight} (utanför ${w.outerWidth}×${w.outerHeight})`); });
    this.logg(`Fönstret ÖPPET (${Math.round(performance.now() - t0)} ms) · ${w.innerWidth}×${w.innerHeight} innanför · plats ${w.screenX},${w.screenY} · önskat ${PIP_BREDD}×${PIP_HOGD} · startplats ${val.preferInitialWindowPlacement ? 'Chromes standard' : 'senast (om Chrome minns)'} · tillbaka-knapp ${val.disallowReturnToOpener ? 'dold' : 'synlig'} · aktivitet ${aktiv} · ${this.synText()}`);
    this.fart('oppnad', 0, { b: w.innerWidth, h: w.innerHeight, x: w.screenX, y: w.screenY, init: val.preferInitialWindowPlacement ? 1 : 0 });
    this.ritaNu(this.nu());
    this.avisera();
  }
  stangPip(sjalv = true): void {
    if (!this.pip) return;
    this.stangerSjalv = sjalv;
    try { this.pip.close(); } catch { /* */ }
    this.paPipStangt();   // pagehide kommer normalt, men vi städar även om det uteblir
  }
  private paPipStangt(): void {
    if (!this.pip) return;
    const w = this.pip;
    const tid = this.nu() - this.pipOppnadMs;
    const orsak = this.stangerSjalv ? 'stängd av testet (Stäng-knappen)' : this.oppnareLamnar ? 'sidan laddades om / lämnades (Chrome stänger fönstret)' : 'stängd av föraren (krysset) eller av Chrome';
    this.logg(`Fönstret STÄNGT efter ${sekText(tid)}: ${orsak} · sista storlek ${w.innerWidth}×${w.innerHeight} · plats ${w.screenX},${w.screenY} · huvudsidan ${document.visibilityState}, fokus ${document.hasFocus() ? 'ja' : 'nej'}`);
    this.fart('stangd', tid, { orsak: this.stangerSjalv ? 'testet' : this.oppnareLamnar ? 'omladdning' : 'okand', b: w.innerWidth, h: w.innerHeight, x: w.screenX, y: w.screenY });
    this.pip = null; this.pipInnehall = null;
    this.avisera();
  }

  /** Visar/döljer innehållet och (i det läget) försöker ändra storlek — se Visning. */
  private tillampaLage(tvinga: boolean): void {
    const krymp = this.visning !== 'alltid' && this.rorelse.lage === 'still';
    if (krymp === this.krympt && !tvinga) return;
    const andrat = krymp !== this.krympt;
    this.krympt = krymp;
    this.uppdateraFonster();
    if (this.visning === 'foljer-storlek' && this.pip && andrat) this.forsokResize('auto', krymp ? PIP_KRYMP_HOGD : PIP_HOGD);
    if (!krymp) this.ritaNu(this.nu());
  }
  private uppdateraFonster(): void {
    const p = this.pipInnehall;
    if (!p) return;
    p.sattKrympt(this.krympt);
    p.sattKnappar(this.sim.kor, this.flyg);
  }
  private uppdateraStatus(): void {
    const p = this.pipInnehall;
    if (!p) return;
    const s = sammanfatta(this.matning, this.nu(), 60_000);
    p.sattStatus(`${this.kalla === 'sim' ? 'sim' : 'GPS'} ${this.rorelse.lage === 'kor' ? 'kör' : 'still'} · ${this.fix?.fart == null ? '–' : this.fix.fart.toFixed(1)} km/h · ritn/min ${s.antal} · öppet ${sekText(this.nu() - this.pipOppnadMs)}`);
    p.sattRad(`Högstubbar 3/8 · Evighetsträd 8/26 · Massa 4,5 m (test)`);
  }
  private fonsterVakt(_nu: number): void {
    if (!this.pip) return;
    if (this.pip.closed) this.paPipStangt();
  }

  /** Försök ändra fönstrets storlek och logga om det lyckades — och om användaraktivitet fanns (det är det testet frågar efter). */
  forsokResize(kalla: 'sidan-tryck' | 'fonster-tryck' | 'timer' | 'auto', hogd?: number): void {
    const w = this.pip;
    if (!w) { this.logg('Storleksförsök: inget fönster öppet'); return; }
    const mal = hogd ?? (w.innerHeight > 200 ? PIP_KRYMP_HOGD : PIP_HOGD);
    const fore = `${w.innerWidth}×${w.innerHeight}`;
    const akt = (x: Window) => { try { return (x.navigator as unknown as { userActivation?: { isActive: boolean } }).userActivation?.isActive ?? '?'; } catch { return '?'; } };
    const aktHuvud = akt(window), aktPip = akt(w);
    let fel = '';
    try { w.resizeTo(PIP_BREDD, mal); } catch (e) { fel = ` · FEL ${(e as Error)?.name}: ${(e as Error)?.message}`; }
    setTimeout(() => {
      const efter = this.pip ? `${this.pip.innerWidth}×${this.pip.innerHeight}` : 'stängt';
      const gick = efter !== fore;
      this.logg(`Storleksförsök [${kalla}] begärde ${PIP_BREDD}×${mal}: ${fore} → ${efter} ${gick ? '✔ ÄNDRADES' : '✘ ändrades inte'}${fel} · aktivitet huvud=${aktHuvud} fönster=${aktPip}`);
      this.fart('resize', Math.abs((this.pip?.innerHeight ?? 0) - Number(fore.split('×')[1])), { kalla, gick: gick ? 1 : 0, aktHuvud: String(aktHuvud), aktPip: String(aktPip), fel: fel ? 1 : 0 });
    }, 500);
  }
  /** Tre varianter av samma test: efter 8 s utan tryck, direkt i ett tryck på sidan, direkt i ett tryck i fönstret (knappen "Prova storlek" där). */
  provaResizeUtanTryck(): void {
    this.logg(`Storleksförsök utan tryck: väntar ${RESIZE_UTAN_TRYCK_MS / 1000} s så att användaraktiviteten (5 s) hunnit gå ut …`);
    setTimeout(() => this.forsokResize('timer'), RESIZE_UTAN_TRYCK_MS);
  }
  provaResizeMedTryck(): void { this.forsokResize('sidan-tryck'); }

  // ── jämförelse och sammanfattning ─────────────────────────────────────────────────────────────────────────────
  startaJamforelse(): void {
    if (this.jam) return;
    this.sim = { ...this.sim, kor: true }; this.visning = 'alltid'; this.rorelse = nyRorelse('kor', this.nu()); this.tillampaLage(true);
    this.flyg = true; this.jamResultat = null;
    this.jam = { fas: 'med', start: this.nu() };
    this.logg('CPU-jämförelse: 60 s MED flygfoto, sedan 60 s UTAN (kör, alltid uppe)');
    this.avisera();
  }
  private styrJamforelse(nu: number): void {
    if (!this.jam || nu - this.jam.start < JAMFOR_FAS_MS) return;
    const s = sammanfatta(this.matning, nu, JAMFOR_FAS_MS, this.jam.fas === 'med');
    if (this.jam.fas === 'med') {
      this.logg(`CPU MED flygfoto: ${sammanfattningText(s)}`);
      this.jamResultat = `med: ${sammanfattningText(s)}`;
      this.flyg = false; this.jam = { fas: 'utan', start: nu }; this.uppdateraFonster();
    } else {
      this.logg(`CPU UTAN flygfoto: ${sammanfattningText(s)}`);
      this.jamResultat = `${this.jamResultat} · utan: ${sammanfattningText(s)}`;
      this.fart('cpu-jamforelse', 0, { text: this.jamResultat.slice(0, 200) });
      this.jam = null;
    }
  }
  private synText(): string {
    const p = this.pip;
    return `huvud ${document.visibilityState}${document.hasFocus() ? '/fokus' : ''} · fönster ${p ? `${p.document.visibilityState}${p.document.hasFocus() ? '/fokus' : ''}` : '–'}`;
  }
  private sammanfattaVidBehov(nu: number): void {
    if (nu - this.sistaSammanfattning < SAMMANFATTA_VAR_MS) return;
    this.sistaSammanfattning = nu;
    const s = sammanfatta(this.matning, nu, 60_000);
    const sf = sammanfatta(this.matning, nu, 60_000, true);
    const su = sammanfatta(this.matning, nu, 60_000, false);
    const u = this.sistaUtfall;
    this.logg(`MINUT · ritn ${s.antal}/min (medel ${rund(s.medelMs)} ms, max ${rund(s.maxMs)} ms, ${rund(s.andelProcent, 2)} % av en kärna) · med flygfoto ${sf.antal} / utan ${su.antal} · rutor ${u ? `${u.rutorVisade} visade, ${u.rutorSaknas} saknas, z${u.zoom}` : '–'} · timerglapp max ${Math.round(this.timerGlappMax)} ms · långa uppgifter ${this.langaUppgifter} · ${this.synText()} · rörelse ${this.rorelse.lage}${this.pip ? ` · fönstret öppet ${sekText(nu - this.pipOppnadMs)}` : ''}`);
    this.fart('minut', Math.round(s.medelMs * 10), { ritn: s.antal, medelMs: Math.round(s.medelMs * 100) / 100, maxMs: Math.round(s.maxMs), glappMs: Math.round(this.timerGlappMax), lang: this.langaUppgifter, huvud: document.visibilityState, pip: this.pip?.document.visibilityState ?? null, flyg: this.flyg ? 1 : 0, lage: this.rorelse.lage });
    this.timerGlappMax = 0; this.langaUppgifter = 0;
  }

  // ── läsning för gränssnittet ──────────────────────────────────────────────────────────────────────────────────
  ogonblick(): Ogonblick {
    const nu = this.nu();
    const s = sammanfatta(this.matning, nu, 60_000);
    return {
      pipOppen: !!this.pip, pipStod: this.pipStod(), pipOppetMs: this.pip ? nu - this.pipOppnadMs : 0,
      huvudSyn: typeof document !== 'undefined' ? document.visibilityState : '–', pipSyn: this.pip?.document.visibilityState ?? '–',
      huvudFokus: typeof document !== 'undefined' && document.hasFocus(), pipFokus: !!this.pip && this.pip.document.hasFocus(),
      kor: this.sim.kor, lage: this.rorelse.lage, visning: this.visning, flyg: this.flyg, kalla: this.kalla, kallaTyp: this.gps?.typ ?? (this.kalla === 'sim' ? 'simulerad' : '–'),
      ritningarPerMin: s.antal, senasteRitMs: this.sistaRit ? nu - this.sistaRit : -1, timerGlappMs: Math.round(this.timerGlappMax), langaUppgifter: this.langaUppgifter,
      jamfor: this.jam ? `${this.jam.fas === 'med' ? 'med' : 'utan'} flygfoto · ${Math.max(0, Math.round((JAMFOR_FAS_MS - (nu - this.jam.start)) / 1000))} s kvar` : this.jamResultat,
      fartKmh: this.fix?.fart ?? null, antalFixar: this.antalFixar, fixTyst: this.fix ? nu - this.fix.tid > 5000 : true,
    };
  }
  prenumerera(f: () => void): () => void { this.lyssnare.add(f); return () => { this.lyssnare.delete(f); }; }
  private avisera(): void { for (const f of Array.from(this.lyssnare)) { try { f(); } catch { /* */ } } }
  /** Bara för test. */
  get raknadeTick(): number { return this.tick_; }
}
