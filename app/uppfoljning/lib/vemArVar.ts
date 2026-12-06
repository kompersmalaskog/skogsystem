// Vem är var? — "Per skotare" på Uppföljnings startsida (Martin 2026-12-05).
// Ren logik: vilken skotare och skördare som kör på en trakt, och var en
// skotare kör när det inte är på sina egna trakter. Inga påhittade tal: utan
// data blir det ingen rad.
//
// Regler:
//  - "Nu" = senaste arbetsdag med lass/produktion högst NU_ARBETSDAGAR (2)
//    arbetsdagar bort (mån–fre; idag och igår räknas, fredag räknas på måndag).
//  - En skotares senaste dag avgörs av helikopter_lass. Samma dag vinner Opti-
//    och app-lass över manuella rader (en manuell rad är en summa utan datum
//    som hör till ett rapportdatum, inte en arbetsdag på platsen).
//  - Trakter där skotningen är klar räknas aldrig som "kör".
//  - Hyttspåret (appens GPS i hytten, en rad per maskin, roll, trakt och dag)
//    räknas som att maskinen var på trakten den dagen, också före första lasset.
//    Bara dagar med minst SPAR_MIN_PUNKTER punkter (en app som bara startats ger
//    0–3 punkter, en körd dag 20+). Lass och spår är "på plats"; manuella rader
//    är en summa utan riktig dag och gäller bara när inget annat finns.
import { svenskIdag } from './datum';

export const NU_ARBETSDAGAR = 2;

const MAN = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];

function utc(dag: string): number {
  const [a, m, d] = dag.split('-').map(Number);
  return Date.UTC(a, m - 1, d);
}

/** Antal arbetsdagar (mån–fre) efter `dag` till och med `idag`. Samma dag = 0. */
export function arbetsdagarSedan(dag: string, idag: string): number {
  let n = 0;
  for (let t = utc(dag) + 86400000; t <= utc(idag); t += 86400000) {
    const v = new Date(t).getUTCDay();
    if (v !== 0 && v !== 6) n++;
  }
  return n;
}

export function arNu(dag: string | null, idag: string): boolean {
  return !!dag && dag <= idag && arbetsdagarSedan(dag, idag) <= NU_ARBETSDAGAR;
}

/** "idag", "igår", annars "4 dec". */
export function dagText(dag: string, idag: string): string {
  if (dag === idag) return 'idag';
  if (utc(idag) - utc(dag) === 86400000) return 'igår';
  const [, m, d] = dag.split('-').map(Number);
  return `${d} ${MAN[m - 1]}`;
}

export interface LassRad { maskin_id: string | null; objekt_id: string | null; datum: string | null; kalla: string | null; volym_m3sub: number | null }

export interface SkotareSenast { datum: string; objektId: string | null }

export const SPAR_MIN_PUNKTER = 20;

/** En rad ur hyttspar, med traktens id i samma nyckel som lassen. */
export interface SparRad { maskin_id: string | null; objekt_id: string | null; roll: string | null; datum: string | null; antal_punkter: number | null }

/** Hyttspårets dagar som "lass"-rader (kalla 'spar', volym = punkterna, bara för att välja trakt). */
export function sparSomRader(spar: SparRad[], roll: 'skotare' | 'skordare'): LassRad[] {
  return spar
    .filter(r => r.roll === roll && r.maskin_id && r.objekt_id && r.datum && (Number(r.antal_punkter) || 0) >= SPAR_MIN_PUNKTER)
    .map(r => ({ maskin_id: r.maskin_id, objekt_id: r.objekt_id, datum: r.datum, kalla: 'spar', volym_m3sub: Number(r.antal_punkter) || 0 }));
}

/** Senaste dagen per trakt och maskin i hyttspåret för en roll: objekt → { maskinId, datum }. */
export function sparPerTrakt(spar: SparRad[], roll: 'skotare' | 'skordare'): Map<string, { maskinId: string; datum: string }> {
  const ut = new Map<string, { maskinId: string; datum: string; p: number }>();
  for (const r of sparSomRader(spar, roll)) {
    const f = ut.get(r.objekt_id!);
    const p = Number(r.volym_m3sub) || 0;
    if (!f || r.datum! > f.datum || (r.datum === f.datum && p > f.p)) ut.set(r.objekt_id!, { maskinId: r.maskin_id!, datum: r.datum!, p });
  }
  const res = new Map<string, { maskinId: string; datum: string }>();
  ut.forEach((v, k) => res.set(k, { maskinId: v.maskinId, datum: v.datum }));
  return res;
}

/** Den nyaste av två uppgifter om vem som är på en trakt. Samma dag vinner lassen/produktionen. */
export function nyast(a: MaskinPaTrakt | null, b: MaskinPaTrakt | null): MaskinPaTrakt | null {
  if (!a?.datum) return b?.datum ? b : a;
  if (!b?.datum) return a;
  return b.datum > a.datum ? b : a;
}

/**
 * Varje skotares senaste arbetsdag och var den körde den dagen.
 * Rader: lass (Opti/app/manuell) och hyttspår (kalla 'spar', se sparSomRader).
 * Lass och spår betyder att maskinen var där; finns någon sådan rad den dagen
 * räknas inte de manuella. Trakten väljs bland dagens trakter som inte är klara:
 * mest lassvolym, och har ingen av dem lass, flest spårpunkter. Är alla dagens
 * trakter klara blir objektId null.
 */
export function skotareSenast(rader: LassRad[], klara: Set<string>): Map<string, SkotareSenast> {
  const perMaskin = new Map<string, LassRad[]>();
  for (const r of rader) {
    if (!r.maskin_id || !r.datum) continue;
    const l = perMaskin.get(r.maskin_id);
    if (l) l.push(r); else perMaskin.set(r.maskin_id, [r]);
  }
  const ut = new Map<string, SkotareSenast>();
  perMaskin.forEach((lista, mid) => {
    const datum = lista.reduce((mx, r) => (r.datum! > mx ? r.datum! : mx), '');
    const dagens = lista.filter(r => r.datum === datum);
    const harRiktiga = dagens.some(r => r.kalla !== 'manuell');
    const urval = dagens.filter(r => (!harRiktiga || r.kalla !== 'manuell') && r.objekt_id && !klara.has(r.objekt_id));
    const harLass = urval.some(r => r.kalla !== 'spar');
    const vol = new Map<string, number>();
    for (const r of urval) {
      if (harLass && r.kalla === 'spar') continue;
      vol.set(r.objekt_id!, (vol.get(r.objekt_id!) || 0) + (Number(r.volym_m3sub) || 0));
    }
    let objektId: string | null = null;
    let max = -1;
    vol.forEach((v, id) => { if (v > max) { max = v; objektId = id; } });
    ut.set(mid, { datum, objektId });
  });
  return ut;
}

export interface MaskinPaTrakt { namn: string; datum: string | null }

/** En rad för en maskin på en trakt: grön när den kör där nu, annars grå "senast här". */
export function paTraktText(roll: 'Skotare' | 'Skördare', m: MaskinPaTrakt | null, idag: string, klart?: string | null): { text: string; nu: boolean } | null {
  // Är delen klar säger raden det — aldrig grön "kör nu" för en maskin som är färdig här.
  if (klart) {
    const vad = roll === 'Skördare' ? 'Skördat' : 'Skotat';
    return { text: `${vad} klart ${dagText(klart.slice(0, 10), idag)}${m?.namn ? ` · ${m.namn}` : ''}`, nu: false };
  }
  if (!m || !m.namn) return null;
  if (!m.datum) return null;
  if (arNu(m.datum, idag)) return { text: `${roll} ${m.namn} · ${dagText(m.datum, idag)}`, nu: true };
  return { text: `${roll} ${m.namn} senast här ${dagText(m.datum, idag)}`, nu: false };
}

/**
 * Raden under skotarens namn. Bara när något avviker:
 *  - varken lass eller spår på över två arbetsdagar → "Ingen körning sedan 20 nov" (orange)
 *  - kör på en trakt som inte är bland gruppens → "Kör Söftesmåla · igår" (grå)
 */
export function skotareStatus(
  s: SkotareSenast | undefined,
  egnaTrakter: Set<string>,
  objektNamn: (id: string) => string | null,
  idag: string = svenskIdag(),
): { text: string; varning: boolean } | null {
  if (!s) return null;
  if (!arNu(s.datum, idag)) return { text: `Ingen körning sedan ${dagText(s.datum, idag)}`, varning: true };
  if (s.objektId && !egnaTrakter.has(s.objektId)) {
    const namn = objektNamn(s.objektId);
    if (namn) return { text: `Kör ${namn} · ${dagText(s.datum, idag)}`, varning: false };
  }
  return null;
}
