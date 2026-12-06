// Påminnelser om markägarens tidskrav — REN logik (Martin 2026-12-03: "en varning en månad innan, sen en när det är två veckor kvar osv",
// "påminnelsen ska gå till admin så dom kan planera in avverkningarna"). Ingen databas, ingen klocka: idag skickas in.
// Producenten (./paminnelse-ko + /api/tidskrav/paminnelse) köar raderna i notis_kö; /api/notis/flush bygger texten med tidskravMeddelande.
//
// MÅLDAGEN = dagen arbetet senast måste vara igång: "under månad" = månadens första dag, "senast" = dagen. "Tidigast" påminns aldrig
// (det är en spärr, inget löfte med slut).
// STEGEN: 30, 14 och 7 dagar före måldagen, och "tiden gick ut" dagen efter sista dagen. Ett steg gäller från sin dag tills nästa
// tar över — en missad cron-dag eller ett krav som läggs in med 10 dagar kvar tappar alltså ingen påminnelse (då kommer 14-steget
// direkt, med de verkliga dagarna i texten). Varje steg skickas EN gång per krav och datum (dedup-nyckeln); flyttas datumet gäller stegen igen.
// TYST när trakten pågår eller är klar, eller kravet är avbockat — utom "tiden gick ut", som kommer även om trakten pågår (löftet är brutet).

import { lage, paborjat, fonster, mening, vemVar, datumText, dagarMellan, type Tidskrav, type TidskravTrakt } from './tidskrav';

export const TIDSKRAV_NOTIS_TYP = 'tidskrav';
export const STEG = [30, 14, 7] as const;
export type Steg = (typeof STEG)[number] | 'over';

/** Måldagen påminnelserna räknar mot (null = tidigast-krav, påminns inte). */
export function maldag(k: Pick<Tidskrav, 'nar_typ' | 'datum'>): string | null {
  const f = fonster(k);
  return k.nar_typ === 'manad' ? f.fran : k.nar_typ === 'senast' ? f.till : null;
}

/** Vilket steg gäller idag för så här många dagar kvar? Det minsta steget som rymmer dagarna. Över 30 → inget. */
export function stegFor(dagarKvar: number): Exclude<Steg, 'over'> | null {
  if (!Number.isFinite(dagarKvar) || dagarKvar < 0) return null;
  for (const s of [...STEG].reverse()) if (dagarKvar <= s) return s; // 7, 14, 30
  return null;
}

export interface TidskravPaminnelse {
  nyckel: string;
  steg: Steg;
  kravId: string;
  /** Trakten, eller markägaren och platsen när trakten inte finns än. */
  namn: string;
  mening: string;
  markagare: string | null;
  maldag: string;
  dagarKvar: number;
  /** null = vet inte (okopplat krav) */
  paborjat: boolean | null;
}

export function tidskravPaminnelser(krav: readonly Tidskrav[], trakt: (id: string) => (TidskravTrakt & { namn?: string | null }) | null, idag: string): TidskravPaminnelse[] {
  const ut: TidskravPaminnelse[] = [];
  for (const k of krav) {
    const md = maldag(k); if (!md) continue;
    const o = k.objekt_id ? trakt(k.objekt_id) : null;
    if (lage(k, o, idag).ton === 'klar') continue; // avbockat eller gjort
    const p = paborjat(k.vad, o);
    const till = fonster(k).till!;
    const namn = vemVar(k, o?.namn ?? null);
    const bas = { kravId: k.id, namn, mening: mening(k, idag), markagare: o?.namn ? k.markagare : null, maldag: md };
    if (dagarMellan(till, idag) === 1) { // dagen efter sista dagen, en gång
      ut.push({ ...bas, nyckel: `${k.id}|${k.datum}|over`, steg: 'over', dagarKvar: -1, paborjat: p === 'pagar' ? true : p === 'ej' ? false : null });
      continue;
    }
    if (p === 'pagar') continue;
    const kvar = dagarMellan(idag, md);
    const s = stegFor(kvar); if (!s) continue;
    ut.push({ ...bas, nyckel: `${k.id}|${k.datum}|${s}`, steg: s, dagarKvar: kvar, paborjat: p === 'ej' ? false : null });
  }
  return ut;
}

/** Det som lagras i notis_kö.payload — texten byggs FÄRSKT vid utskick (som övriga typer). */
export interface TidskravPayload { krav_id: string; namn: string; mening: string; markagare: string | null; maldag: string; dagar_kvar: number; steg: Steg; paborjat: boolean | null }
export const tidskravPayload = (p: TidskravPaminnelse): TidskravPayload => ({
  krav_id: p.kravId, namn: p.namn, mening: p.mening, markagare: p.markagare, maldag: p.maldag, dagar_kvar: p.dagarKvar, steg: p.steg, paborjat: p.paborjat,
});

/** "1 månad kvar", "2 veckor kvar", "1 vecka kvar", annars dagarna. */
export function kvarText(dagar: number): string {
  if (dagar >= 28 && dagar <= 31) return '1 månad kvar';
  if (dagar === 14) return '2 veckor kvar';
  if (dagar === 7) return '1 vecka kvar';
  if (dagar === 0) return 'i dag';
  return dagar === 1 ? '1 dag kvar' : `${dagar} dagar kvar`;
}

/**
 * Pushtexten. Titel "Markägaren vill · Bondeskog", brödtext t.ex.
 *   "Slutavverkning senast 15 dec – 2 veckor kvar. Inte påbörjat. Lovat Anna Berg."
 *   "Gallring i februari – 1 månad kvar till 1 feb. Inte påbörjat."
 *   "GROT senast 2 dec – tiden gick ut igår."
 * Tryck öppnar kalendern i Översikten på kravet.
 */
export function tidskravMeddelande(payload: Partial<TidskravPayload> | null | undefined, idag: string): { title: string; body: string; url: string; tag: string } {
  const p = payload || {};
  const namn = (p.namn ?? '').trim() || 'okänd trakt';
  const men = (p.mening ?? '').trim() || 'Markägarens krav';
  const md = p.maldag && /^\d{4}-\d{2}-\d{2}$/.test(p.maldag) ? p.maldag : null;
  const manad = / i [a-zåäö]+( \d{4})?$/.test(men); // "Gallring i februari": säg dagen arbetet måste börja
  const delar: string[] = [];
  if (p.steg === 'over') delar.push(`${men} – tiden gick ut igår${p.paborjat ? ', pågår fortfarande' : ''}.`);
  else {
    const dagar = typeof p.dagar_kvar === 'number' ? p.dagar_kvar : NaN;
    delar.push(`${men} – ${Number.isFinite(dagar) ? kvarText(dagar) : 'snart'}${manad && md ? ` till ${datumText(md, idag)}` : ''}.`);
    if (p.paborjat === false) delar.push('Inte påbörjat.');
  }
  if (p.markagare) delar.push(`Lovat ${p.markagare}.`);
  return {
    title: `Markägaren vill · ${namn}`,
    body: delar.join(' '),
    url: p.krav_id ? `/oversikt?tidskrav=${encodeURIComponent(p.krav_id)}` : '/oversikt',
    tag: `tidskrav-${p.krav_id ?? namn}-${p.steg ?? ''}`,
  };
}
