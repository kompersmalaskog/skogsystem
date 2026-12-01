// KÖRSPÅRENS TJOCKLEK — förarens eget val i maskinläget (Daniel, Elefanten, 2026-12-01).
//
// I förarens Lager: Tunn · Mellan · Bred, SEPARAT för skördarens spår och skotarens spår. Valet sparas per maskin och gäller tills det ändras.
// Standard = Mellan = exakt som förut (kartSpar utan tjocklek är byte för byte det gamla). Planeringsvyn och övriga kartor använder aldrig det här.
//
// Vad som är "skördarens" respektive "skotarens" spår på kartan (lib/korsparKlart): skördarens spår är det lila bandet; skotarens är det ljusa
// bandet där skördaren inte kört (featurens `ute`) och den vita mittlinjen där den kört i skördarens band (`klar`). Därför styr skotarens val
// ute-bandet och mittlinjen, och skördarens val det lila bandet.

export type Tjocklek = 'tunn' | 'mellan' | 'bred';
export type SparRollTj = 'skordare' | 'skotare';
export interface SparTjocklek { skordare: Tjocklek; skotare: Tjocklek }

export const TJOCKLEKAR: readonly { id: Tjocklek; namn: string }[] = [
  { id: 'tunn', namn: 'Tunn' },
  { id: 'mellan', namn: 'Mellan' },
  { id: 'bred', namn: 'Bred' },
];

/** Faktor på bandets bredd i meter. Mellan = 1 = som förut. */
export const TJOCKLEK_FAKTOR: Record<Tjocklek, number> = { tunn: 0.55, mellan: 1, bred: 1.6 };

export const STANDARD_TJOCKLEK: SparTjocklek = { skordare: 'mellan', skotare: 'mellan' };

export const TJOCKLEK_NYCKEL = 'korvy_spartjocklek_v1';
export const tjocklekNyckel = (maskinId: string | null | undefined): string => `${TJOCKLEK_NYCKEL}:${maskinId || 'ingen'}`;

const arTjocklek = (v: unknown): v is Tjocklek => v === 'tunn' || v === 'mellan' || v === 'bred';

/** Tolkar det sparade värdet. Allt som inte är ett giltigt val blir Mellan (standard) — aldrig ett kast. */
export function tolkaTjocklek(raw: string | null | undefined): SparTjocklek {
  if (!raw) return { ...STANDARD_TJOCKLEK };
  try {
    const j = JSON.parse(raw);
    return {
      skordare: arTjocklek(j?.skordare) ? j.skordare : 'mellan',
      skotare: arTjocklek(j?.skotare) ? j.skotare : 'mellan',
    };
  } catch { return { ...STANDARD_TJOCKLEK }; }
}

export function hamtaTjocklek(maskinId: string | null | undefined): SparTjocklek {
  try {
    if (typeof localStorage === 'undefined') return { ...STANDARD_TJOCKLEK };
    return tolkaTjocklek(localStorage.getItem(tjocklekNyckel(maskinId)));
  } catch { return { ...STANDARD_TJOCKLEK }; }
}

/** Sparar valet. Är båda Mellan tas nyckeln bort (så en senare ändring av standarden når den som aldrig rört valet). */
export function sparaTjocklek(maskinId: string | null | undefined, v: SparTjocklek): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (arStandardTjocklek(v)) localStorage.removeItem(tjocklekNyckel(maskinId));
    else localStorage.setItem(tjocklekNyckel(maskinId), JSON.stringify(v));
  } catch { /* privat läge: valet gäller bara tills sidan laddas om */ }
}

export const arStandardTjocklek = (v: SparTjocklek | null | undefined): boolean => !v || (v.skordare === 'mellan' && v.skotare === 'mellan');
