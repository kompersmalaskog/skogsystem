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

export class PulsDrivning {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private igang = false;

  constructor(private readonly karta: PulsKarta, private readonly nu: () => number = Date.now) {}

  /** Startar andningen från det läge den har vid `nu()` (utan hopp: första övergången börjar där egenskapen står). */
  start(): void {
    if (this.igang) return;
    this.igang = true;
    this.nastaLeg();
  }

  stop(): void {
    this.igang = false;
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    this.skriv((lager, k) => this.karta.setPaintProperty(lager, `${k}-transition`, FORVALD_OVERGANG, { validate: false }));
  }

  private nastaLeg(): void {
    if (!this.igang) return;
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
