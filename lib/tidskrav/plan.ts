// MARKÄGARENS LÖFTE MOT PLANEN — ren logik (Martin 2026-12-04: Månadsplanen ska visa egen skotning och markägarens löften).
// Planen (helikopterns klar.ts) säger när maskinen börjar och blir klar på trakten; kravet (markagare_tidskrav) säger vad som är lovat.
// Den här filen jämför dem — EN regel, så Månadsplanens sida, PDF och bild säger samma sak.
//
//   senast / under månad  blir maskinen klar efter sista dagen → orange "8 dagar sent"; i tid → "✓"
//   tidigast              börjar maskinen före dagen → orange "börjar för tidigt"; annars bara dagen
//   inget klar-datum      (saknar prognos, ingen maskin) → det sägs, aldrig ett påhittat ✓
// Avbockade krav räknas inte. Påbörjat/klart för trakten finns redan i planen: en klar trakt finns inte i planen.

import { dagarMellan, datumText, fonster, mening, narText, type Tidskrav } from './tidskrav';

/** Det planen vet om en trakt, för den roll kravet gäller. */
export interface TraktIPlan {
  /** Maskinens namn ("Giant"); null = ingen maskin. */
  maskin: string | null;
  fran: string | null;
  till: string | null;
  /** Klar-datumet bygger på appens G15-förslag ("ca"). */
  ca: boolean;
}

export interface Lofte { krav: Tidskrav; kort: string; lang: string | null; sent: boolean }

/** Kravet mot planen: kort rad till trakten ("Lovat 20 dec · 8 dagar sent"), och en Att göra-rad när det inte håller. */
export function lofteMotPlan(k: Tidskrav, p: TraktIPlan | null, idag: string): Lofte {
  const f = fonster(k);
  const ca = p?.ca ? 'ca ' : '';
  if (k.nar_typ === 'tidigast') {
    const tidigt = !!(p?.fran && f.fran && dagarMellan(p.fran, f.fran) > 0);
    return {
      krav: k, sent: tidigt,
      kort: `Tidigast ${datumText(f.fran!, idag)}${tidigt ? ' · börjar för tidigt' : ''}`,
      lang: tidigt ? `${mening(k, idag)} – ${p!.maskin ?? 'maskinen'} börjar ${ca}${datumText(p!.fran!, idag)}.` : null,
    };
  }
  const dag = datumText(f.till!, idag);
  const lovat = k.nar_typ === 'manad' ? `Lovat ${narText(k, idag)}` : `Lovat ${dag}`;
  if (!p || !p.maskin) return { krav: k, sent: false, kort: `${lovat} · ingen maskin`, lang: `${mening(k, idag)} – ingen maskin har trakten.` };
  if (!p.till) return { krav: k, sent: false, kort: `${lovat} · klar-datum saknas`, lang: null };
  const sen = dagarMellan(f.till!, p.till);
  if (sen > 0) {
    return {
      krav: k, sent: true,
      kort: `${lovat} · ${sen === 1 ? '1 dag' : `${sen} dagar`} sent`,
      lang: `${mening(k, idag)} – ${p.maskin} blir ${p.maskin.includes(' och ') ? 'klara' : 'klar'} ${ca}${datumText(p.till, idag)}.`,
    };
  }
  return { krav: k, sent: false, kort: `${lovat} ✓`, lang: null };
}

/** Alla öppna krav på en trakt mot planen, det som inte håller först. */
export function loftenForTrakt(krav: readonly Tidskrav[], objektId: string, p: (k: Tidskrav) => TraktIPlan | null, idag: string): Lofte[] {
  return krav
    .filter((k) => k.objekt_id === objektId && !k.klar_at)
    .map((k) => lofteMotPlan(k, p(k), idag))
    .sort((a, b) => Number(b.sent) - Number(a.sent) || a.krav.datum.localeCompare(b.krav.datum));
}

/** Rollen planen ska läsas för: slutavverkning och gallring är skördarens, GROT och energiklippning den som kör dem. */
export const rollForKrav = (vad: Tidskrav['vad']): 'skordare' | 'skotare' | 'alla' =>
  vad === 'slutavverkning' || vad === 'gallring' ? 'skordare' : 'alla';
