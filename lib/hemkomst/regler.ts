// Säker hemkomst — reglerna på ETT ställe (2026-12-08). Ren modul: ingen databas, inget nät.
//
// Föraren trycker "Jag går ut" med en tid "Hem senast". Klockan surrar PAMINN_FORE_MIN före och frågar "Allt bra?"
// (lokal notis på klockan, fungerar utan täckning). Har ingen tryckt "Jag är hemma" LARM_EFTER_MIN efter "Hem senast"
// larmar servern. Tystnad = larm: servern väntar aldrig på att klockan ska säga något.

export const PAMINN_FORE_MIN = 15;
export const LARM_EFTER_MIN = 15;
export const FORLANG_MIN = 60;
/** Kortaste och längsta pass man kan starta. Under 15 min hinner påminnelsen inte komma; över 16 h är det en felinmatning. */
export const MIN_PASS_MIN = 15;
export const MAX_PASS_TIM = 16;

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
};

/** Läget i ord-ordning: ute (allt väl), sen (efter Hem senast men före larm), larm (larmet har gått eller ska gå), hemma. */
export type Lage = 'ute' | 'sen' | 'larm' | 'hemma';

export function passLage(p: Pick<Pass, 'hem_senast' | 'avslutad_tid' | 'larm_tid'>, nu: number): Lage {
  if (p.avslutad_tid) return 'hemma';
  if (p.larm_tid) return 'larm';
  const hem = Date.parse(p.hem_senast);
  if (nu >= hem + LARM_EFTER_MIN * MIN) return 'larm';
  if (nu >= hem) return 'sen';
  return 'ute';
}

/** Ska servern larma nu? Bara pågående pass utan larm, när fristen gått ut. */
export function skaLarma(p: Pick<Pass, 'hem_senast' | 'avslutad_tid' | 'larm_tid'>, nu: number): boolean {
  return !p.avslutad_tid && !p.larm_tid && nu >= Date.parse(p.hem_senast) + LARM_EFTER_MIN * MIN;
}

/** Den tidpunkt servern larmar om ingen svarar. */
export const larmTid = (hemSenast: string): number => Date.parse(hemSenast) + LARM_EFTER_MIN * MIN;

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
