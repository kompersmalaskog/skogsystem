// SYNTES LARMET? (larm_visat, Martin 2026-12-04): ett larmkort kan RITAS utan att föraren kan se det — Opti ligger över Skogsystem, eller kartan ligger i ett minifönster som är stängt.
// Därför sparas bredvid varje visning vad appen visste om fönstret just då, så att "kortet ritades" går att skilja från "föraren kunde se det". Inget ändras för föraren.
//
// Rå fakta (sparas alla, så reglen kan ändras i efterhand utan att datan tappas):
//   fonster_synligt — huvudfönstrets `document.visibilityState === 'visible'` (Chrome räknar ett helt övertäckt fönster som dolt)
//   fonster_aktivt   — `document.hasFocus()` i huvudfönstret
//   minikarta_oppen — minifönstret (Picture-in-Picture) är öppet
//   karta_i_mini    — kartan, och därmed larmet, ritas i minifönstret
// Härlett, `app_syntes`: kartan i stora fönstret → huvudfönstret måste vara synligt OCH ha fokus. Kartan i minifönstret → MÄTT (Martin 2026-12-14): sant bara om minifönstrets dokument är
// `visible` OCH larmraden finns i dess DOM när larmet visats (`matLarmRitning`, efter att sidan ritat om) — förut räknades det som sett så fort kartan låg i minifönstret, en antagen siffra.
// Hellre "syntes inte" för mycket än ett "syntes" som inte stämmer: fokus kräver att föraren har Skogsystem framför sig, inte bara bakom Opti.
// Före mätningen (medan sidan ännu inte hunnit rita) är app_syntes null för minikartan — okänt, aldrig ett antaget ja.

export interface FonsterLage { synligt: boolean | null; fokus: boolean | null }
export interface SynlighetIn { miniOppen: boolean; kartaIMini: boolean }
export interface LarmSynlighet {
  app_syntes: boolean | null;
  fonster_synligt: boolean | null;
  fonster_aktivt: boolean | null;
  minikarta_oppen: boolean;
  karta_i_mini: boolean;
}

/** Läser huvudfönstrets läge. Saknas dokumentet (test, server) eller kastar läsningen är värdet null — okänt, aldrig ett gissat ja eller nej. */
export function lasFonster(doc: Pick<Document, 'visibilityState' | 'hasFocus'> | null = typeof document !== 'undefined' ? document : null): FonsterLage {
  if (!doc) return { synligt: null, fokus: null };
  let synligt: boolean | null = null, fokus: boolean | null = null;
  try { synligt = doc.visibilityState === 'visible'; } catch { /* okänt */ }
  try { fokus = doc.hasFocus(); } catch { /* okänt */ }
  return { synligt, fokus };
}

export function larmSynlighet(i: SynlighetIn, f: FonsterLage = lasFonster()): LarmSynlighet {
  const karta_i_mini = i.kartaIMini && i.miniOppen;
  let app_syntes: boolean | null;
  if (karta_i_mini) app_syntes = null;   // mäts efter ritningen (matLarmRitning + appSyntesMatt)
  else if (f.synligt === null || f.fokus === null) app_syntes = f.synligt === false || f.fokus === false ? false : null;   // ett känt nej räcker; annars okänt
  else app_syntes = f.synligt && f.fokus;
  return { app_syntes, fonster_synligt: f.synligt, fonster_aktivt: f.fokus, minikarta_oppen: i.miniOppen, karta_i_mini };
}

/** Det som mäts i DOM efter att sidan ritat om: syns dokumentet där larmet ritas, och finns raden (kortet) och ramen i det? */
export interface LarmMatt { dokument_synligt: boolean | null; rad_ritad: boolean | null; ram_ritad: boolean | null }
export interface MatDok { visibilityState?: string; querySelector(sel: string): unknown }

/** Larmraden (minifönstret: smala raden eller det uppfällda kortet; stora fönstret: kortet) och ramen — mät dem i DOM, aldrig ur ett tillstånd. */
export const RAD_VAL_MINI = '[data-testid="mini-larm-rad"],[data-testid="mini-larm-oppen"]';
export const RAD_VAL_STOR = '[data-testid="larm-kort"]';
export const RAM_VAL = '[data-larm-ram]';

/** Okänt dokument eller en läsning som kastar ger null — aldrig ett gissat ja. */
export function matLarmRitning(dok: MatDok | null, kartaIMini: boolean): LarmMatt {
  if (!dok) return { dokument_synligt: null, rad_ritad: null, ram_ritad: null };
  let synligt: boolean | null = null, rad: boolean | null = null, ram: boolean | null = null;
  try { synligt = dok.visibilityState === 'visible'; } catch { /* okänt */ }
  try { rad = !!dok.querySelector(kartaIMini ? RAD_VAL_MINI : RAD_VAL_STOR); } catch { /* okänt */ }
  try { ram = !!dok.querySelector(RAM_VAL); } catch { /* okänt */ }
  return { dokument_synligt: synligt, rad_ritad: rad, ram_ritad: ram };
}

/**
 * app_syntes efter mätningen. Minifönstret: sant bara om dokumentet är synligt OCH raden finns i det; ett känt nej räcker för falskt; annars null.
 * Stora fönstret: som förut (synligt och fokus), men en rad som inte ritades (instruktionen hade platsen) är aldrig "syntes".
 */
export function appSyntesMatt(f: LarmSynlighet, m: LarmMatt): boolean | null {
  if (f.karta_i_mini) {
    if (m.dokument_synligt === true && m.rad_ritad === true) return true;
    if (m.dokument_synligt === false || m.rad_ritad === false) return false;
    return null;
  }
  if (f.app_syntes === false || m.rad_ritad === false) return false;
  return f.app_syntes;
}

/** Kolumnerna som kom med synlighetsmigrationen — tas bort ur en rad som skickas mot en databas där migrationen inte är körd än (visningen ska aldrig tappas för det). */
export const SYNLIGHET_KOLUMNER = ['app_syntes', 'fonster_synligt', 'fonster_aktivt', 'minikarta_oppen', 'karta_i_mini', 'dokument_synligt', 'rad_ritad', 'ram_ritad'] as const;
/** De tre som kom med mätningen (2026-12-14): saknas bara de (äldre migration körd) tas de bort ensamma, så app_syntes och resten inte tappas. */
export const MATT_KOLUMNER = ['dokument_synligt', 'rad_ritad', 'ram_ritad'] as const;
