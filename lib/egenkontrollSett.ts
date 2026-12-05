// LUGN RUNDA (2026-12-05, Martin: "jag går runt på avverkningen och tittar och tar olika saker hela tiden").
// Ute på hygget frågar appen ingenting. Den håller i stället reda på vilka planpunkter man VARIT VID (GPS),
// och visar EN stilla ring runt närmaste punkt man inte varit vid. Vid Avsluta är det som man varit vid förvalt
// som Bra/OK, och det man aldrig var nära står överst utan förval — så rapporten till Vida aldrig säger Bra om
// något besiktaren inte såg.
//
// Ren logik. Avstånden kommer ur avstandPerPunkt (lib/egenkontrollFlode), samma som raden i dockan visar.

/** Inom så många meter räknas en punkt som besökt. GPS under träd ligger ofta 10–20 m fel. */
export const SETT_RADIE_M = 25;
/** Inom så många meter får närmaste obesökta punkt en ring på kartan. */
export const NARA_RADIE_M = 30;
/** En fix sämre än så räknas inte (då kan "framme" vara fel med mer än radien). */
export const MAX_NOGGRANNHET_M = 40;

export type Avstand = ReadonlyMap<string, { m: number }>;

/**
 * Lägg till de punkter man nu är framme vid. Returnerar den nya mängden och vilka som är NYA (för vibrationen).
 * Mängden krymper aldrig — en besökt punkt förblir besökt.
 */
export function stegaSett(
  sett: ReadonlySet<string>,
  avstand: Avstand,
  noggrannhet: number | null,
): { sett: ReadonlySet<string>; nya: string[] } {
  if (noggrannhet != null && noggrannhet > MAX_NOGGRANNHET_M) return { sett, nya: [] };
  const nya: string[] = [];
  for (const [id, a] of avstand) {
    if (a.m <= SETT_RADIE_M && !sett.has(id)) nya.push(id);
  }
  if (nya.length === 0) return { sett, nya };
  return { sett: new Set([...sett, ...nya]), nya };
}

/** Närmaste punkt inom NARA_RADIE_M som varken är besökt eller besvarad. Högst EN. */
export function naraPunkt(avstand: Avstand, sett: ReadonlySet<string>, besvarade: ReadonlySet<string>): string | null {
  let bast: { id: string; m: number } | null = null;
  for (const [id, a] of avstand) {
    if (sett.has(id) || besvarade.has(id) || a.m > NARA_RADIE_M) continue;
    if (!bast || a.m < bast.m) bast = { id, m: a.m };
  }
  return bast?.id ?? null;
}

// --- Lagring per runda (enheten) -------------------------------------------------------------------------------

const nyckel = (rundaId: string) => `ek_sett_v1:${rundaId}`;

export function lasSett(rundaId: string): Set<string> {
  try {
    const r = JSON.parse(localStorage.getItem(nyckel(rundaId)) ?? '[]');
    return new Set(Array.isArray(r) ? r.filter((x): x is string => typeof x === 'string') : []);
  } catch { return new Set(); }
}

export function sparaSett(rundaId: string, sett: ReadonlySet<string>): void {
  try { localStorage.setItem(nyckel(rundaId), JSON.stringify([...sett])); } catch { /* privat läge: bara i minnet */ }
}

// --- Avslutet ---------------------------------------------------------------------------------------------------

export type AvslutFraga = { id: string; del: 'plan' | 'utforande'; status: string | null; harPlats: boolean };

/**
 * Vad en obesvarad fråga är förvald till vid Avsluta.
 *  - Utförandefrågan (hela trakten, ingen plats) → Bra: man har gått runt.
 *  - Planpunkt man varit vid → OK.
 *  - Planpunkt med plats man ALDRIG var nära → inget förval; den står överst och måste besvaras.
 *  - Planpunkt utan plats på kartan (går inte att mäta) → inget förval.
 * Besvarade frågor har inget förval (svaret står).
 */
export function forval(f: AvslutFraga, sett: ReadonlySet<string>): 'bra' | 'ok' | null {
  if (f.status) return null;
  if (f.del === 'utforande') return 'bra';
  return f.harPlats && sett.has(f.id) ? 'ok' : null;
}
