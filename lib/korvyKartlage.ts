// KARTAN: FÖLJ RIKTNING eller NORR UPPÅT — förarens eget val i maskinläget (Daniel, Elefanten, 2026-12-01). Sparas per maskin.
//
//   Följ riktning (standard = som förut): kartan vrids efter körriktningen, maskinens pil pekar uppåt.
//   Norr uppåt: kartan vrids aldrig; maskinens pil (maskin-symbol, `icon-rotate` ur featurens heading, rotationsjustering mot kartan) vrids i stället efter kursen.
//
// Inga nya symboler på kartan i någon av inställningarna. Enda undantaget: vrids kartan för hand (två fingrar) visas en kompass tills man trycker på den —
// då tillbaka till valt läge och kompassen försvinner (components/planering/KartKompass).

export type Kartlage = 'folj' | 'norr';

export const KARTLAGEN: readonly { id: Kartlage; namn: string }[] = [
  { id: 'folj', namn: 'Följ riktning' },
  { id: 'norr', namn: 'Norr uppåt' },
];

export const KARTLAGE_NYCKEL = 'korvy_kartlage_v1';
export const kartlageNyckel = (maskinId: string | null | undefined): string => `${KARTLAGE_NYCKEL}:${maskinId || 'ingen'}`;

/** Allt som inte är exakt 'norr' är standardläget (Följ riktning) — ett trasigt värde ändrar aldrig kartan. */
export function tolkaKartlage(raw: string | null | undefined): Kartlage { return raw === 'norr' ? 'norr' : 'folj'; }

export function hamtaKartlage(maskinId: string | null | undefined): Kartlage {
  try {
    if (typeof localStorage === 'undefined') return 'folj';
    return tolkaKartlage(localStorage.getItem(kartlageNyckel(maskinId)));
  } catch { return 'folj'; }
}

/** Följ riktning är standard och sparas inte (nyckeln tas bort), så en framtida ändring av standarden når den som aldrig valt. */
export function sparaKartlage(maskinId: string | null | undefined, lage: Kartlage): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (lage === 'folj') localStorage.removeItem(kartlageNyckel(maskinId));
    else localStorage.setItem(kartlageNyckel(maskinId), 'norr');
  } catch { /* privat läge: valet gäller bara tills sidan laddas om */ }
}

/**
 * Kartans riktning (bearing) i körvyn. Norr uppåt = 0, alltid. Följ riktning = som förut: den vridna riktningen om kartan ska rotera, annars 0.
 * `foljBearing` är det sidan redan räknat för Följ riktning (lib/korvyKurs kartRiktning med dödband).
 */
export function kartaBearing(lage: Kartlage, kartRoterar: boolean, foljBearing: number): number {
  if (lage === 'norr') return 0;
  return kartRoterar ? foljBearing : 0;
}

/** Hur mycket kartan får skilja från målet innan kompassen anses vara "vriden för hand" (grader). Under detta är det bara en glidning. */
export const KOMPASS_TOLERANS_GRAD = 3;
