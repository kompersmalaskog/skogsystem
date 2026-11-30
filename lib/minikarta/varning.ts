// MINIKARTAN VARNAR (Martin 2026-11-30): när maskinen närmar sig fara eller kultur/RAÄ, kör in i en hänsynsyta eller närmar sig traktgränsen blinkar fönstrets
// kant i färgen för vad det är — diskret vid ca 50 m, tydligare vid ca 20 m. Inget ljud, ingen ruta som täcker kartan. EN gång per närmande, aldrig tjat.
// Ren logik: avstånden kommer in (sidan räknar dem ur larmets objektlista), ett steg per GPS-fix.

import { GRUPPER } from '../larm/grupper';
import { FARG } from '../design/tokens';

export type VarnTyp = 'fara' | 'kultur' | 'hansyn' | 'grans' | 'viktigt';
export type Niva = 0 | 1 | 2;

export interface VarnKalla { id: string; typ: VarnTyp; /** meter till närmaste punkt; 0 = inne i ytan */ avstandM: number; text?: string }
export interface VarnHandelse { id: string; typ: VarnTyp; niva: 1 | 2; farg: string; text: string | null }
export type VarnState = Readonly<Record<string, Niva>>;

/** Gränserna är FÖRSLAG (diskret 50 m, tydligare 20 m enligt beställningen); traktgränsen och hänsynsytan har egna. `rearm*`: så långt bort måste det vara innan samma sak får varna igen. */
export const TROSKLAR: Record<VarnTyp, { l1: number; l2: number; rearm1: number; rearm2: number }> = {
  fara: { l1: 50, l2: 20, rearm1: 70, rearm2: 30 },
  kultur: { l1: 50, l2: 20, rearm1: 70, rearm2: 30 },
  hansyn: { l1: -1, l2: 0, rearm1: 15, rearm2: 15 },        // bara själva inkörningen
  grans: { l1: 25, l2: 10, rearm1: 40, rearm2: 15 },
  viktigt: { l1: 50, l2: -1, rearm1: 70, rearm2: 70 },      // orange Viktigt lyfts en gång när man kommer nära
};

export const VARN_FARG: Record<VarnTyp, string> = {
  fara: GRUPPER.fara.farg,
  kultur: GRUPPER.kultur.farg,
  hansyn: GRUPPER.natur.farg,
  grans: FARG.gul,
  viktigt: FARG.orange,
};

/** Rangordning när flera kommer samma sekund: fara först. */
const RANG: Record<VarnTyp, number> = { fara: 0, kultur: 1, hansyn: 2, viktigt: 3, grans: 4 };

export const nivaFor = (typ: VarnTyp, d: number): Niva => {
  const t = TROSKLAR[typ];
  if (!Number.isFinite(d)) return 0;
  return d <= t.l2 ? 2 : d <= t.l1 ? 1 : 0;
};

/**
 * Ett steg. `state` = högsta nivå som redan har visats i det här närmandet, per källa. En källa som kommer högre än så ger en händelse (en gång); den får visa sig igen
 * först när maskinen varit bortom `rearm` (hysteres, så GPS-brus vid en gräns inte ger nya varningar). Källor som försvunnit ur listan glöms.
 */
export function stegaVarning(state: VarnState, kallor: readonly VarnKalla[]): { state: VarnState; handelser: VarnHandelse[] } {
  const ny: Record<string, Niva> = {};
  const handelser: VarnHandelse[] = [];
  for (const k of kallor) {
    const t = TROSKLAR[k.typ];
    const sett: Niva = state[k.id] ?? 0;
    const n = nivaFor(k.typ, k.avstandM);
    let nu: Niva = sett;
    if (k.avstandM > t.rearm1) nu = 0;
    else if (k.avstandM > t.rearm2 && sett === 2) nu = 1;
    if (n > nu) {
      nu = n;
      handelser.push({ id: k.id, typ: k.typ, niva: n as 1 | 2, farg: VARN_FARG[k.typ], text: k.text ?? null });
    }
    if (nu > 0) ny[k.id] = nu;
  }
  handelser.sort((a, b) => b.niva - a.niva || RANG[a.typ] - RANG[b.typ]);
  return { state: ny, handelser };
}
