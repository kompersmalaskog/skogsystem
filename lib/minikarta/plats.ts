// MINIKARTAN MINNS PÅ PLATSEN (Martin 2026-12-01): fönstret ska öppnas där föraren senast lade det, tills hen flyttar det igen.
//
// Två delar, ingen gissning om vad Chrome tillåter — koden PROVAR och loggar vad som hände (utan tryck, sedan med tryck):
//  1. MINNA: fönstrets plats (screenX/screenY) läses av medan det är öppet. Flyttar föraren det (mer än PLATS_RORELSE_PX, stilla två avläsningar i rad) sparas den nya platsen
//     per maskin. Platsen Chrome själv väljer sparas ALDRIG (basen tas först när fönstret hunnit landa), så en nekad `moveTo` aldrig skriver över förarens val med Chromes standard.
//  2. LÄGGA TILLBAKA: direkt efter requestWindow anropas `moveTo(sparad plats)` — användaraktiviteten är då redan förbrukad av requestWindow, så det är "utan gest". Hamnar fönstret inte
//     på platsen inom PLATS_KONTROLL_MS loggas "ignoreras" och ett enda försök görs vid förarens första tryck i fönstret (då finns en gest i fönstret) — "med gest".
//     Varje utfall loggas (minikartans rad + fart_logg `minikarta:plats`), så det går att läsa i efterhand om Chrome 158 på maskinen lyder, bara på det ena sättet eller inte alls.
//
// Allt är harmlöst när Chrome säger nej: `moveTo` på ett fönster som inte får flyttas är en tyst no-op eller ett fel som fångas. Fönstret hamnar då där Chrome lägger det, som förut.

import { arRimligPlats, type PipPlats } from './pa';

export const PLATS_TOLERANS_PX = 12;     // hur nära önskad plats som räknas som "landade" (kantramar och skalning ger några px)
export const PLATS_RORELSE_PX = 6;       // mindre än så är ingen flytt
export const PLATS_POLL_MS = 1000;       // hur ofta platsen läses (fönstret har ingen "flyttad"-händelse)
export const PLATS_KONTROLL_MS = 900;    // så länge väntar vi på att ett moveTo ska synas (fönstret kan animeras fram)
export const PLATS_GEST_KONTROLL_MS = 600;

export type PlatsUtfall = 'ingen-sparad' | 'fungerade' | 'ignoreras' | 'kastade';

export interface PlatsBehov {
  las(): PipPlats | null;
  spara(p: PipPlats): void;
  logg(text: string): void;
  fart(handelse: string, ms: number, detalj?: Record<string, number | string | null>): void;
}

/** Det vi behöver av PiP-fönstret (delmängd av Window, så det går att prova med ett riktigt popup-fönster eller en låtsasversion). */
export type PlatsFonster = Pick<Window, 'screenX' | 'screenY' | 'innerWidth' | 'innerHeight' | 'moveTo' | 'setTimeout' | 'clearTimeout' | 'setInterval' | 'clearInterval'> & {
  document: Pick<Document, 'addEventListener' | 'removeEventListener'>;
};

const avst = (a: PipPlats, b: PipPlats) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

export class PlatsMinne {
  private mal: PipPlats | null = null;
  private bas: PipPlats | null = null;      // där fönstret stod när det hade landat; en flytt är en avvikelse från den
  private senast: PipPlats | null = null;   // förra avläsningen när fönstret verkar ha flyttats (sparas när den ligger still två avläsningar i rad)
  private paus = false;                     // medan vi själva flyttar fönstret läses inget av som förarens flytt
  private timers: number[] = [];
  private poll: number | null = null;
  private gestLyssnare: ((e: Event) => void) | null = null;
  private stoppad = false;

  constructor(private w: PlatsFonster, private d: PlatsBehov) {}

  private pos(): PipPlats { return { x: this.w.screenX, y: this.w.screenY }; }
  private tid(f: () => void, ms: number) { const id = this.w.setTimeout(() => { if (!this.stoppad) f(); }, ms); this.timers.push(id); }
  private text(p: PipPlats) { return `${p.x},${p.y}`; }

  start(): void {
    this.mal = this.d.las();
    if (!this.mal) {
      this.d.logg('Plats: ingen sparad än – Chrome väljer, vi minns var du lägger fönstret');
      this.d.fart('plats', 0, { utfall: 'ingen-sparad' });
      this.tid(() => { this.bas = this.pos(); }, PLATS_KONTROLL_MS);
    } else {
      this.forsok('utan gest');
    }
    this.poll = this.w.setInterval(() => this.lasAv(), PLATS_POLL_MS);
  }

  /** Ett försök att lägga fönstret på sparad plats. `sort` säger om det görs direkt efter öppningen (utan gest) eller ur förarens första tryck i fönstret. */
  private forsok(sort: 'utan gest' | 'med gest'): void {
    const mal = this.mal; if (!mal) return;
    const fore = this.pos();
    this.paus = true;
    let kast: string | null = null;
    try { this.w.moveTo(mal.x, mal.y); } catch (e) { kast = (e as Error)?.name ?? 'fel'; }
    const gest = sort === 'med gest' ? 1 : 0;
    this.tid(() => {
      const nu = this.pos();
      const landade = !kast && avst(nu, mal) <= PLATS_TOLERANS_PX;
      const utfall: PlatsUtfall = landade ? 'fungerade' : kast ? 'kastade' : 'ignoreras';
      this.d.logg(landade
        ? `Plats ${sort}: FUNGERADE – fönstret lades på ${this.text(mal)} (stod på ${this.text(fore)})`
        : `Plats ${sort}: ${kast ? `moveTo KASTADE ${kast}` : 'IGNORERAS'} – önskat ${this.text(mal)}, fönstret står på ${this.text(nu)} (före ${this.text(fore)})${sort === 'utan gest' ? ' · provar igen vid första trycket i fönstret' : ''}`);
      this.d.fart('plats', landade ? 1 : 0, { utfall, gest, mx: mal.x, my: mal.y, fx: nu.x, fy: nu.y, fore_x: fore.x, fore_y: fore.y, fel: kast });
      this.bas = nu;      // basen är där fönstret FAKTISKT står, vad vi än bad om: förarens flytt är en avvikelse från den, aldrig Chromes standardplats
      this.senast = null;
      this.paus = false;
      if (!landade && sort === 'utan gest') this.armaGest();
    }, sort === 'utan gest' ? PLATS_KONTROLL_MS : PLATS_GEST_KONTROLL_MS);
  }

  /** Ett enda försök till, i ett tryck i fönstret (tryck i fönstret ger fönstret en användargest). */
  private armaGest(): void {
    if (this.stoppad || this.gestLyssnare) return;
    const f = () => { this.avarmaGest(); if (!this.stoppad) this.forsok('med gest'); };
    this.gestLyssnare = f;
    this.w.document.addEventListener('pointerdown', f, { capture: true });
  }
  private avarmaGest(): void {
    if (!this.gestLyssnare) return;
    try { this.w.document.removeEventListener('pointerdown', this.gestLyssnare, { capture: true }); } catch { /* */ }
    this.gestLyssnare = null;
  }

  /** Vi ändrar själva fönstrets storlek (knappen Stora kartan / Visa karta): det som Chrome gör med platsen då är inte förarens flytt. Läs inte av under tiden och ta ny bas efteråt. */
  egenRorelse(ms: number): void {
    this.paus = true; this.senast = null;
    this.tid(() => { this.bas = this.pos(); this.senast = null; this.paus = false; }, ms);
  }

  /** Läs av platsen: flyttad bortom basen och stilla två avläsningar i rad = förarens nya plats. */
  private lasAv(): void {
    if (this.paus || !this.bas) return;
    const p = this.pos();
    if (!arRimligPlats(p)) return;
    if (avst(p, this.bas) <= PLATS_RORELSE_PX) { this.senast = null; return; }
    if (this.senast && avst(p, this.senast) <= 2) { this.sparaNy(p); return; }
    this.senast = p;
  }

  private sparaNy(p: PipPlats): void {
    this.d.spara(p);
    this.bas = p; this.senast = null;
    this.d.logg(`Plats sparad: ${this.text(p)} – fönstret öppnas där nästa gång`);
    this.d.fart('plats-sparad', 0, { x: p.x, y: p.y });
  }

  /** Fönstret stängs: sista chansen att spara en flytt som gjordes alldeles före stängningen. Aldrig om fönstret redan är tomt (Chrome nollar måtten vid stängning). */
  stopp(): void {
    if (this.stoppad) return;
    if (this.bas && !this.paus && this.w.innerWidth > 0 && this.w.innerHeight > 0) {
      const p = this.pos();
      if (arRimligPlats(p) && avst(p, this.bas) > PLATS_RORELSE_PX) { try { this.sparaNy(p); } catch { /* */ } }
    }
    this.stoppad = true;
    this.avarmaGest();
    for (const id of this.timers.splice(0)) { try { this.w.clearTimeout(id); } catch { /* */ } }
    if (this.poll != null) { try { this.w.clearInterval(this.poll); } catch { /* */ } this.poll = null; }
  }
}
