// TID TILL FÖRSTA KARTBILD (2026-12-01). Förarna ser kartan först när den första bilden är ritad med sina rutor. Mäts på kartans egna händelser:
//   skapad = kartan skapades (sidan hade då laddat så här länge)
//   load   = stilen inläst och första ritningen gjord (bakgrunden kan vara en platt färg här)
//   idle   = allt som begärdes är inläst och ritat: första RIKTIGA kartbilden
// Allt i ms sedan sidan började laddas, utan den tid fönstret var dolt (lib/fart/synlighet). EN rad per sidladdning, slag 'karta', namn 'forsta-bild', ms = idle.
// Blir kartan aldrig klar (nät som saknas) skrivs raden efter FORSTA_BILD_MAX_MS med detalj.aldrig = 1.
import type { FartRad } from './fartLogg';
import type { Synlighet } from './synlighet';

export const FORSTA_BILD_NAMN = 'forsta-bild';
export const FORSTA_BILD_MAX_MS = 60_000;

export interface MatKarta { once(typ: 'load' | 'idle', f: () => void): unknown }
export interface ForstaBildIn {
  karta: MatKarta;
  vy: string;
  /** performance.now() */
  nu: () => number;
  synlighet: Pick<Synlighet, 'aktivMs' | 'dolt'> | null;
  rapportera: (rad: FartRad) => void;
  /** Så länge väntar vi på `idle` innan raden skrivs som "aldrig". */
  vantaMaxMs?: number;
  setTimeoutFn?: (f: () => void, ms: number) => unknown;
  clearTimeoutFn?: (id: any) => void;
}

/** Startar mätningen. Returnerar en avbrytare (kartan togs bort innan den blev klar: ingen rad). */
export function mataForstaKartbild(i: ForstaBildIn): () => void {
  const aktiv = (t: number) => (i.synlighet ? i.synlighet.aktivMs(t) : t);
  const skapad = aktiv(i.nu());
  let load: number | null = null;
  let klar = false;
  const detaljer = (extra: Record<string, number>): Record<string, number> => {
    const d = i.synlighet ? Math.round(i.synlighet.dolt(i.nu())) : 0;
    return { skapad: Math.round(skapad), ...(load != null ? { load: Math.round(load) } : {}), ...(d > 0 ? { dold: d } : {}), ...extra };
  };
  i.karta.once('load', () => { load = aktiv(i.nu()); });
  const set = i.setTimeoutFn ?? ((f, ms) => setTimeout(f, ms));
  const clear = i.clearTimeoutFn ?? ((id) => clearTimeout(id));
  const timer = set(() => {
    if (klar) return;
    klar = true;
    i.rapportera({ slag: 'karta', namn: FORSTA_BILD_NAMN, ms: i.vantaMaxMs ?? FORSTA_BILD_MAX_MS, vy: i.vy, detalj: detaljer({ aldrig: 1 }) });
  }, i.vantaMaxMs ?? FORSTA_BILD_MAX_MS);
  i.karta.once('idle', () => {
    if (klar) return;
    klar = true;
    clear(timer);
    const idle = aktiv(i.nu());
    i.rapportera({ slag: 'karta', namn: FORSTA_BILD_NAMN, ms: idle, vy: i.vy, detalj: detaljer({ idle: Math.round(idle) }) });
  });
  return () => { klar = true; clear(timer); };
}
