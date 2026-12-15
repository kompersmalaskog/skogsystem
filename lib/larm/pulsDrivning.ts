// ANDNINGEN PÅ KARTAN (lib/larm/pulsKarta.pulsLeg): två skrivningar per period i stället för en klocka som skrev fem egenskaper var 100 ms. Se pulsLeg för resonemanget.
// Kartans övergångar använder cubic in-out, pulsFas ett cosinus — samma period, samma ytterlägen och samma mjuka ändar; mellanlägena skiljer som mest ~8 % av spannet (mätt i
// lib/larm/pulsDrivning.hytt.test.ts). Drivningen är en liten klass så att testerna kan prova den mot en låtsaskarta.
import { PULS_YTTERLAGEN, pulsLeg } from './pulsKarta';

export interface PulsKarta {
  getLayer(id: string): unknown;
  setPaintProperty(lager: string, egenskap: string, varde: unknown, options?: { validate?: boolean }): unknown;
}

/** Kartans förvalda övergång (MapLibre: 300 ms) — tillbaka till den när andningen slutar, så andra som ändrar samma egenskaper inte får vår. */
const FORVALD_OVERGANG = { duration: 300, delay: 0 };

export interface PulsVal {
  /** Andas högst så här länge, sedan stilla på mitten. Utelämnad = andas tills `stop()` (som före 2026-12-15). Slutet kommer vid nästa ytterläge, så den faktiska tiden är upp till en halvperiod längre. */
  maxMs?: number;
  /** Andningen började. */
  vidStart?: () => void;
  /** Andningen slutade: `aktivMs` = hur länge kartan andades, `orsak` = 'tid' (maxMs gick ut, pulsen står kvar stilla) eller 'stopp' (stop() anropades medan den andades). */
  vidKlar?: (aktivMs: number, orsak: 'tid' | 'stopp') => void;
}

export class PulsDrivning {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private igang = false;
  private startMs = 0;

  constructor(private readonly karta: PulsKarta, private readonly nu: () => number = Date.now, private readonly val: PulsVal = {}) {}

  /** Startar andningen från det läge den har vid `nu()` (utan hopp: första övergången börjar där egenskapen står). */
  start(): void {
    if (this.igang) return;
    this.igang = true;
    this.startMs = this.nu();
    this.val.vidStart?.();
    this.nastaLeg();
  }

  /** Stannar andningen. Pulsen står kvar där den är; kartans förvalda övergång sätts tillbaka. */
  stop(): void {
    const andades = this.igang;
    this.igang = false;
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    this.skriv((lager, k) => this.karta.setPaintProperty(lager, `${k}-transition`, FORVALD_OVERGANG, { validate: false }));
    if (andades) this.val.vidKlar?.(this.nu() - this.startMs, 'stopp');
  }

  /** Tiden är ute: ett sista mjukt steg till mitten (kartans förvalda övergång, 300 ms) och sedan ingenting mer — inga övergångar, ingen omritning. */
  private stilla(): void {
    this.igang = false;
    this.timer = null;
    this.skriv((lager, k, [lo, hi]) => {
      this.karta.setPaintProperty(lager, `${k}-transition`, FORVALD_OVERGANG, { validate: false });
      this.karta.setPaintProperty(lager, k, (lo + hi) / 2, { validate: false });
    });
    this.val.vidKlar?.(this.nu() - this.startMs, 'tid');
  }

  private nastaLeg(): void {
    if (!this.igang) return;
    if (this.val.maxMs != null && this.nu() - this.startMs >= this.val.maxMs) { this.stilla(); return; }
    const { mot, ms } = pulsLeg(this.nu());
    this.skriv((lager, k, [lo, hi]) => {
      this.karta.setPaintProperty(lager, `${k}-transition`, { duration: ms, delay: 0 }, { validate: false });
      this.karta.setPaintProperty(lager, k, mot === 1 ? hi : lo, { validate: false });
    });
    this.timer = setTimeout(() => this.nastaLeg(), ms);
  }

  private skriv(f: (lager: string, egenskap: string, ytter: [number, number]) => void): void {
    for (const [lager, egenskaper] of Object.entries(PULS_YTTERLAGEN)) {
      if (!this.karta.getLayer(lager)) continue;
      for (const [k, ytter] of Object.entries(egenskaper)) { try { f(lager, k, ytter); } catch { /* lagret kan vara på väg bort */ } }
    }
  }
}
