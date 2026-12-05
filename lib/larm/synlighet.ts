// SYNTES LARMET? (larm_visat, Martin 2026-12-04): ett larmkort kan RITAS utan att föraren kan se det — Opti ligger över Skogsystem, eller kartan ligger i ett minifönster som är stängt.
// Därför sparas bredvid varje visning vad appen visste om fönstret just då, så att "kortet ritades" går att skilja från "föraren kunde se det". Inget ändras för föraren.
//
// Rå fakta (sparas alla, så reglen kan ändras i efterhand utan att datan tappas):
//   fonster_synligt — huvudfönstrets `document.visibilityState === 'visible'` (Chrome räknar ett helt övertäckt fönster som dolt)
//   fonster_aktivt   — `document.hasFocus()` i huvudfönstret
//   minikarta_oppen — minifönstret (Picture-in-Picture) är öppet
//   karta_i_mini    — kartan, och därmed larmet, ritas i minifönstret
// Härlett, `app_syntes`: kartan i minifönstret → ja (PiP ligger alltid överst medan det är öppet); annars måste huvudfönstret vara synligt OCH ha fokus.
// Hellre "syntes inte" för mycket än ett "syntes" som inte stämmer: fokus kräver att föraren har Skogsystem framför sig, inte bara bakom Opti.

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
  if (karta_i_mini) app_syntes = true;
  else if (f.synligt === null || f.fokus === null) app_syntes = f.synligt === false || f.fokus === false ? false : null;   // ett känt nej räcker; annars okänt
  else app_syntes = f.synligt && f.fokus;
  return { app_syntes, fonster_synligt: f.synligt, fonster_aktivt: f.fokus, minikarta_oppen: i.miniOppen, karta_i_mini };
}

/** Kolumnerna som kom med synlighetsmigrationen — tas bort ur en rad som skickas mot en databas där migrationen inte är körd än (visningen ska aldrig tappas för det). */
export const SYNLIGHET_KOLUMNER = ['app_syntes', 'fonster_synligt', 'fonster_aktivt', 'minikarta_oppen', 'karta_i_mini'] as const;
