// Säker hemkomst — reglerna på ETT ställe (2026-12-08). Ren modul: ingen databas, inget nät.
//
// Två frister, samma regel — tystnad = larm, servern väntar aldrig på att klockan ska säga något:
//  1. HEM SENAST. Passet startar av sig självt när maskinen kör (kalla 'maskin'); så länge maskinen skickar hyttspår flyttas
//     Hem senast fram till sista signalen + MASKIN_TYST_MIN + körtiden hem + HEM_MARGINAL_MIN. Eller "Jag går ut" på klockan
//     med en egen tid (kalla 'manuell'). iPhone-appen stänger passet när föraren kommer hem. Annars: larm LARM_EFTER_MIN efter.
//  2. ALLT BRA? Medan föraren är borta från maskinen (iPhone-appen märker det) eller gör ett farligt jobb (ett tryck på
//     klockan) ska ett svar komma var KONTROLL_MIN:e minut. Inget svar KONTROLL_SVAR_MIN efter frågan: larm.
// Påminnelserna ligger lokalt på klockan och telefonen (fungerar utan täckning).

export const PAMINN_FORE_MIN = 15;
export const LARM_EFTER_MIN = 15;
export const FORLANG_MIN = 60;
/** Kortaste och längsta pass man kan starta. Under 15 min hinner påminnelsen inte komma; över 16 h är det en felinmatning. */
export const MIN_PASS_MIN = 15;
export const MAX_PASS_TIM = 16;
/** Så länge får maskinen vara tyst innan servern räknar med att föraren är på väg hem. Längsta luckan i hyttspåren 1–8 dec 2026: 71 min (en gång). */
export const MASKIN_TYST_MIN = 45;
export const HEM_MARGINAL_MIN = 30;
/** En maskinsignal äldre än så här startar inget nytt pass (den är från förut, inte "maskinen kör nu"). */
export const MASKIN_FARSK_MIN = 15;
export const KONTROLL_MIN = 20;
/** Motorsåg (Martin 2026-12-08): tätare frågor. 15 och inte 10 — nära en tankning, och 10 ger falsklarm mitt i en fällning. */
export const MOTORSAG_MIN = 15;
export type KontrollOrsak = 'borta' | 'riskjobb' | 'motorsag';
export const kontrollIntervall = (orsak: KontrollOrsak | null | undefined): number => (orsak === 'motorsag' ? MOTORSAG_MIN : KONTROLL_MIN);
export const KONTROLL_SVAR_MIN = 2;
/** "Har sällskap" (markägaren, en kollega): frågorna pausas så länge. Fallavkänningen och Hem senast gäller som vanligt. */
export const SALLSKAP_MIN = 60;
/** Körtid: fågelväg × 1,4 (vägfaktor) i 60 km/h, minst 10 minuter. Avsiktligt grovt och utan nätanrop — marginalen tar resten. */
export const VAGFAKTOR = 1.4;
export const SNITT_KMH = 60;
export const MIN_RESTID_MIN = 10;

const MIN = 60_000;

export type Pass = {
  id: string;
  medarbetare_id: string;
  startad_tid: string;
  hem_senast: string;
  avslutad_tid: string | null;
  larm_tid: string | null;
  senaste_lat: number | null;
  senaste_lng: number | null;
  senaste_pos_tid: string | null;
  senast_hord_tid: string;
  kalla?: 'manuell' | 'maskin';
  kontroll_orsak?: KontrollOrsak | null;
  kontroll_start?: string | null;
  kontroll_senast?: string | null;
};

type Frist = Pick<Pass, 'hem_senast' | 'avslutad_tid' | 'larm_tid'> & { kontroll_senast?: string | null };

/** När servern larmar om ingen svarar: den första av Hem senast + LARM_EFTER_MIN och svaret på "Allt bra?". */
export function larmGrans(p: Frist): number {
  const hem = Date.parse(p.hem_senast) + LARM_EFTER_MIN * MIN;
  const k = p.kontroll_senast ? Date.parse(p.kontroll_senast) : Infinity;
  return Math.min(hem, k);
}

/** Läget i ord-ordning: ute (allt väl), sen (efter Hem senast men före larm), larm (larmet har gått eller ska gå), hemma. */
export type Lage = 'ute' | 'sen' | 'larm' | 'hemma';

export function passLage(p: Frist, nu: number): Lage {
  if (p.avslutad_tid) return 'hemma';
  if (p.larm_tid) return 'larm';
  if (nu >= larmGrans(p)) return 'larm';
  if (nu >= Date.parse(p.hem_senast)) return 'sen';
  return 'ute';
}

/** Ska servern larma nu? Bara pågående pass utan larm, när en frist gått ut. */
export function skaLarma(p: Frist, nu: number): boolean {
  return !p.avslutad_tid && !p.larm_tid && nu >= larmGrans(p);
}

/** Nästa frist för "Allt bra?": KONTROLL_MIN till frågan + KONTROLL_SVAR_MIN att svara. */
export const nastaKontroll = (nu: number, orsak: KontrollOrsak | null | undefined): string =>
  new Date(nu + (kontrollIntervall(orsak) + KONTROLL_SVAR_MIN) * MIN).toISOString();
export const sallskapKontroll = (nu: number): string => new Date(nu + (SALLSKAP_MIN + KONTROLL_SVAR_MIN) * MIN).toISOString();

// ---------------------------------------------------------------------------------------------------------------------------
// Automatiken: maskinen och hembasen
// ---------------------------------------------------------------------------------------------------------------------------

export function fagelvagKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const r = (g: number) => (g * Math.PI) / 180;
  const a = Math.sin(r(lat2 - lat1) / 2) ** 2 + Math.cos(r(lat1)) * Math.cos(r(lat2)) * Math.sin(r(lng2 - lng1) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function restidMin(fran: { lat: number; lng: number }, hem: { lat: number; lng: number }): number {
  const km = fagelvagKm(fran.lat, fran.lng, hem.lat, hem.lng) * VAGFAKTOR;
  return Math.max(MIN_RESTID_MIN, Math.ceil((km / SNITT_KMH) * 60));
}

/** Hem senast för ett automatiskt pass: sista maskinsignalen + tystnad + körtid + marginal. */
export function autoHemSenast(sistaSignal: string, restid: number): string {
  return new Date(Date.parse(sistaSignal) + (MASKIN_TYST_MIN + restid + HEM_MARGINAL_MIN) * MIN).toISOString();
}

export type Signal = { tid: string; lat: number | null; lng: number | null };
export type Atgard =
  | { typ: 'starta'; hem_senast: string }
  | { typ: 'flytta'; hem_senast: string }
  | { typ: 'inget' };

/**
 * Vad servern ska göra med en förares pass när maskinen skickat en signal i dag.
 *  - Inget pass öppet: starta, om signalen är färsk och nyare än dagens senast avslutade pass (kom hem, åkte ut igen).
 *  - Ett pass öppet: flytta Hem senast FRAMÅT (aldrig bakåt), bara automatiska pass och bara innan larmet gått.
 *    En maskin som rör sig stänger aldrig ett larm — bara föraren gör det.
 */
export function automatik(
  oppet: Pick<Pass, 'hem_senast' | 'larm_tid' | 'kalla'> | null,
  senastAvslutad: string | null,
  signal: Signal,
  hem: { lat: number; lng: number },
  nu: number,
): Atgard {
  const tid = Date.parse(signal.tid);
  if (!Number.isFinite(tid)) return { typ: 'inget' };
  const pos = giltigPosition(signal.lat, signal.lng);
  const ny = autoHemSenast(signal.tid, pos ? restidMin(pos, hem) : MIN_RESTID_MIN * 6);
  if (!oppet) {
    if (nu - tid > MASKIN_FARSK_MIN * MIN) return { typ: 'inget' };
    if (senastAvslutad && Date.parse(senastAvslutad) >= tid) return { typ: 'inget' };
    return { typ: 'starta', hem_senast: ny };
  }
  if (oppet.kalla !== 'maskin' || oppet.larm_tid) return { typ: 'inget' };
  return Date.parse(ny) > Date.parse(oppet.hem_senast) ? { typ: 'flytta', hem_senast: ny } : { typ: 'inget' };
}

/** Felet i ord, eller null när tiden går att starta med. */
export function hemSenastFel(hemSenast: unknown, nu: number): string | null {
  if (typeof hemSenast !== 'string' || !Number.isFinite(Date.parse(hemSenast))) return 'Välj en tid';
  const t = Date.parse(hemSenast);
  if (t < nu + MIN_PASS_MIN * MIN) return `Välj en tid minst ${MIN_PASS_MIN} minuter fram`;
  if (t > nu + MAX_PASS_TIM * 60 * MIN) return `Välj en tid inom ${MAX_PASS_TIM} timmar`;
  return null;
}

/** "+1 timme": från den senare av Hem senast och nu, så en förlängning efter tiden aldrig hamnar i det förflutna. */
export function forlangd(hemSenast: string, nu: number): string {
  return new Date(Math.max(Date.parse(hemSenast), nu) + FORLANG_MIN * MIN).toISOString();
}

export function giltigPosition(lat: unknown, lng: unknown): { lat: number; lng: number } | null {
  if (typeof lat !== 'number' || typeof lng !== 'number') return null;
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  if (lat === 0 && lng === 0) return null;
  return { lat, lng };
}

// ---------------------------------------------------------------------------------------------------------------------------
// Texter (svensk tid)
// ---------------------------------------------------------------------------------------------------------------------------

const KLOCKA = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm', hour: '2-digit', minute: '2-digit' });
export const klockslag = (iso: string | number): string => KLOCKA.format(new Date(iso));

export const koordinat = (lat: number, lng: number): string => `${lat.toFixed(5)}, ${lng.toFixed(5)}`;

/** Länk som öppnar positionen i telefonens karta (Apple Kartor på iPhone, webbkarta annars). */
export const kartLank = (lat: number, lng: number): string => `https://maps.apple.com/?ll=${lat},${lng}&q=${encodeURIComponent('Senast sedd')}`;

export function fornamnAv(namn: string | null | undefined): string {
  const n = (namn ?? '').trim();
  return n ? n.split(/\s+/)[0] : 'En förare';
}

/** Pushen till admin och mottagarna. Säger vad som hänt och vad man ska göra — ring först. */
export function larmText(p: Pass, namn: string | null): { title: string; body: string } {
  const vem = fornamnAv(namn);
  const kontroll = p.kontroll_senast && p.kontroll_orsak && Date.parse(p.kontroll_senast) <= Date.parse(p.hem_senast) + LARM_EFTER_MIN * MIN;
  if (kontroll) {
    const vad = p.kontroll_orsak === 'motorsag' ? 'Började köra motorsåg' : p.kontroll_orsak === 'riskjobb' ? 'Började ett farligt jobb' : 'Gick från maskinen';
    const pos = p.senaste_lat != null && p.senaste_lng != null && p.senaste_pos_tid ? `Senast sedd ${klockslag(p.senaste_pos_tid)}.` : 'Ingen position.';
    return { title: `${vem} svarar inte`, body: `${vad} ${klockslag(p.kontroll_start ?? p.kontroll_senast!)} och svarar inte på Allt bra?. ${pos} Ring ${vem} nu.` };
  }
  const delar = [
    `Skulle vara hemma ${klockslag(p.hem_senast)} och har inte svarat.`,
    p.senaste_lat != null && p.senaste_lng != null && p.senaste_pos_tid
      ? `Senast sedd ${klockslag(p.senaste_pos_tid)}.`
      : 'Ingen position.',
    `Ring ${vem} nu.`,
  ];
  return { title: `${vem} har inte kommit hem`, body: delar.join(' ') };
}

/** När föraren svarar efter ett larm: avblås. Hemma, eller ute med en ny tid. */
export function hemmaText(p: Pass, namn: string | null): { title: string; body: string } {
  const vem = fornamnAv(namn);
  if (p.avslutad_tid) return { title: `${vem} är hemma`, body: `${vem} tryckte Jag är hemma ${klockslag(p.avslutad_tid)}. Larmet är över.` };
  return { title: `${vem} har svarat`, body: `${vem} är ute men mår bra. Ny tid hem ${klockslag(p.hem_senast)}. Larmet är över.` };
}
