// "Rundan är klar" (tavla 5 i skissen "Egenkontroll – ny skiss", Martin 2026-12-06): det avslutsarket säger innan rundan låses.
// Ren — sidan (app/egenkontroll/[objektId]/page.tsx) ritar bara.
//
// Tre saker:
//  1. TALEN — samma räkning som A4-rapporten: punkterna (aldrig observationerna, de räknas aldrig i talen).
//     Bra = 'bra' (utförande) + 'ok' (plan). Godkänt står för sig, bara när det finns. Bättre = 'battre'. Avvikelse = 'avvikelse'.
//  2. DET SOM INTE VAR BRA — punkter OCH observationer med 'battre'/'avvikelse', avvikelserna först. En rad var, med
//     kommentaren och om det finns en bild. Det är det man ska kunna läsa igenom innan man låser.
//  3. HÄNSYNEN UTAN BILD — har trakten hänsyn att visa (planens naturvårdspunkter eller utförandefrågan om naturhänsyn)
//     men ingen bild på någon av dem, och ingen observation "Natur" med bild, säger arket det. Efteråt går bilden inte att ta:
//     man har kört därifrån. En påminnelse, aldrig en spärr.

import { OBSERVATION_TYP_ETIKETT, arObservationTyp } from './egenkontrollObservation';

export type KlarPunkt = {
  id: string;
  del: string;
  grupp: string | null;
  punkt_typ: string | null;
  rubrik: string;
  status: string | null;
  avvikelse_typ: string | null;
  kommentar: string | null;
};

export type KlarTal = { bra: number; godkant: number; battre: number; avvikelse: number };

export function klarTal(punkter: ReadonlyArray<Pick<KlarPunkt, 'status'>>): KlarTal {
  const t: KlarTal = { bra: 0, godkant: 0, battre: 0, avvikelse: 0 };
  for (const p of punkter) {
    if (p.status === 'bra' || p.status === 'ok') t.bra++;
    else if (p.status === 'godkant') t.godkant++;
    else if (p.status === 'battre') t.battre++;
    else if (p.status === 'avvikelse') t.avvikelse++;
  }
  return t;
}

export type InteBraRad = { id: string; namn: string; text: string | null; allvar: 'avvikelse' | 'battre'; harFoto: boolean };

/** En observations namn är dess typ ("Körspår"); en punkts namn är dess rubrik. */
function namnFor(p: KlarPunkt, observation: boolean): string {
  if (observation && arObservationTyp(p.avvikelse_typ)) return OBSERVATION_TYP_ETIKETT[p.avvikelse_typ];
  return p.rubrik;
}

export function inteBra(
  punkter: ReadonlyArray<KlarPunkt>,
  observationer: ReadonlyArray<KlarPunkt>,
  fotoPerPunkt: Readonly<Record<string, readonly string[]>>,
): InteBraRad[] {
  const rader: InteBraRad[] = [];
  const ta = (p: KlarPunkt, observation: boolean) => {
    if (p.status !== 'avvikelse' && p.status !== 'battre') return;
    const text = p.kommentar?.trim() || null;
    rader.push({ id: p.id, namn: namnFor(p, observation), text, allvar: p.status, harFoto: (fotoPerPunkt[p.id]?.length ?? 0) > 0 });
  };
  for (const p of punkter) ta(p, false);
  for (const o of observationer) ta(o, true);
  // Avvikelserna först; inom samma allvar den ordning de kom (punkterna i rundans ordning, sedan observationerna).
  return rader.map((r, i) => ({ r, i })).sort((a, b) => (a.r.allvar === b.r.allvar ? a.i - b.i : a.r.allvar === 'avvikelse' ? -1 : 1)).map((x) => x.r);
}

export const HANSYN_GRUPP = 'Naturvård';
export const HANSYN_UTFORANDE = 'naturhansyn_utforande';

export type HansynBild = { saknas: false } | { saknas: true; vad: string[] };

/**
 * Saknas en bild på hänsynen? `vad` = hänsynen som finns på trakten (planpunkternas rubriker, utan dubbletter, i ordning),
 * eller tomt när bara utförandefrågan finns. Ingen hänsyn på trakten = ingen påminnelse.
 */
export function hansynBild(
  punkter: ReadonlyArray<KlarPunkt>,
  observationer: ReadonlyArray<KlarPunkt>,
  fotoPerPunkt: Readonly<Record<string, readonly string[]>>,
): HansynBild {
  const harFoto = (id: string) => (fotoPerPunkt[id]?.length ?? 0) > 0;
  const plan = punkter.filter((p) => p.del === 'plan' && p.grupp === HANSYN_GRUPP);
  const utforande = punkter.filter((p) => p.punkt_typ === HANSYN_UTFORANDE);
  if (plan.length === 0 && utforande.length === 0) return { saknas: false };
  if ([...plan, ...utforande].some((p) => harFoto(p.id))) return { saknas: false };
  if (observationer.some((o) => o.avvikelse_typ === 'hansyn' && harFoto(o.id))) return { saknas: false };
  const vad: string[] = [];
  for (const p of plan) if (!vad.includes(p.rubrik)) vad.push(p.rubrik);
  return { saknas: true, vad };
}

/** "Rävemåla · alla 9 punkter bedömda" */
export function klarUnderrad(namn: string, antalPunkter: number): string {
  return `${namn} · ${antalPunkter === 1 ? 'den enda punkten bedömd' : `alla ${antalPunkter} punkter bedömda`}`;
}
