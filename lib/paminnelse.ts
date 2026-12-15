/**
 * Påminnelsetrappan för datum som går ut (fordonskontroller, avtal): 30, 7 och 0 dagar.
 *
 * TRÖSKEL, inte exakt dag. Förut matchade rutterna `dagar_fore` mot exakt 30/7/0 — missades dagen (cron nere, ingen fick
 * pushen, fordonet lades in med 27 dagar kvar) försvann påminnelsen för alltid och tyst. Nu är steget det TÄTASTE
 * som gäller (`dagarKvar <= steg`), och dedupraden (kontroll_id/avtal_id + datum + dagar_fore) avgör om det redan gått ut.
 * En försenad körning hämtar alltså igen i stället för att hoppa över.
 *
 * Bara ETT steg per körning och post, det tätaste: ett fordon som läggs in med 5 dagar kvar får en påminnelse
 * ("om 5 dagar"), inte två. Det glesare steget (30) räknas då som passerat och väcks aldrig i efterhand.
 * Går datumet ut och är passerat (`dagarKvar < 0`) gäller steg 0 — en gång per datum — så en utgången kontroll som
 * aldrig påmints inte glöms bort. Ett nytt datum (förnyad kontroll) ger nya dedupnycklar.
 */
export const PAMINNELSE_STEG = [30, 7, 0] as const;
export type PaminnelseSteg = (typeof PAMINNELSE_STEG)[number];

/** Hela dagar från `idag` till `datum` (båda YYYY-MM-DD). Räknas på UTC-midnatt, så sommartid påverkar inte. */
export function dagarKvar(datum: string, idag: string): number {
  return Math.round((Date.parse(`${datum}T00:00:00Z`) - Date.parse(`${idag}T00:00:00Z`)) / 86_400_000);
}

/** Det tätaste steget som gäller (30, 7 eller 0), eller null när det är mer än 30 dagar kvar. */
export function paminnelseSteg(dagar: number): PaminnelseSteg | null {
  if (!Number.isFinite(dagar)) return null;
  const tatast = [...PAMINNELSE_STEG].reverse().find((s) => dagar <= s);
  return tatast === undefined ? null : tatast;
}

/** Tiden i klartext efter VERKLIGA dagar kvar (inte stegets): "om 27 dagar", "om 1 dag", "idag", "för 3 dagar sedan". */
export function paminnelseTid(dagar: number): { passerat: boolean; text: string } {
  if (dagar === 0) return { passerat: false, text: 'idag' };
  if (dagar === 1) return { passerat: false, text: 'om 1 dag' };
  if (dagar > 1) return { passerat: false, text: `om ${dagar} dagar` };
  if (dagar === -1) return { passerat: true, text: 'för 1 dag sedan' };
  return { passerat: true, text: `för ${-dagar} dagar sedan` };
}

/** Rubrik: "Besiktning om 27 dagar — ABC123" / "Besiktning går ut idag — …" / "Besiktning gick ut för 3 dagar sedan — …". */
export function paminnelseRubrik(etikett: string, dagar: number, identifierare: string): string {
  const t = paminnelseTid(dagar);
  if (dagar === 0) return `${etikett} går ut idag — ${identifierare}`;
  if (t.passerat) return `${etikett} gick ut ${t.text} — ${identifierare}`;
  return `${etikett} ${t.text} — ${identifierare}`;
}
