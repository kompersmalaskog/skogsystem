// GPS-TAKTEN (2026-12-05): hur ofta appen BEHANDLAR en GPS-fix. Mätningen efter #1310 (H8-mätningen, `fart_logg` `minikarta:minut`): Giant får ~500 fixar i minuten (8 Hz) och H8 ~1 400 (~23 Hz,
// troligen dubbletter via Eltima), och VARJE fix kör kameraföljet (easeTo), larmen, markörerna, minikartans varningar och GPS-pricken → kameran animerar 8–23 gånger i sekunden och
// långa tasks ligger kvar på 20–28 s per minut. En maskin som kör 3 m/s flyttar sig 0,4 m mellan två fixar på 8 Hz — information som ingen av dem behöver.
//
// Grinden är EN ren funktion och sitter FÖRST i sidans fix-hantering, innan något annat körs. Den släpper igenom en fix när
//   • den inte är en dubblett (exakt samma position som förra fixen — samma mening levererad två gånger), OCH
//   • det gått minst `MIN_INTERVALL_MS` (500 ms = högst 2 per sekund) sedan förra släppta fixen, OCH
//   • maskinen flyttat sig minst `MIN_STEG_M` sedan förra släppta fixen — ELLER det gått `HJARTSLAG_MS` (en stillastående maskin behandlas ändå ungefär en gång i sekunden, så tidsbaserade
//     regler — larmens "ute 30 min", fixens färskhet, spårvakten — tickar som förut och "GPS saknas" aldrig utlöses av att grinden kastar).
//
// SENASTE FIXEN GÄLLER: grinden släpper alltid den fix som kom, aldrig en gammal. En fix som kastas för att den kom för tidigt sparas som `vantar`; kommer ingen fix efter den kan
// anroparen släppa den med `spolaTakt` (sidans befintliga sekund-timer) — då används fortfarande den NYASTE som kom, inte en äldre. Utan en sådan timer (Chrome stryper timers i ett dolt
// fönster) är värsta fallet att positionen är ett intervall (≤ 0,5 s) gammal när strömmen tystnar, aldrig äldre.
//
// Allt är konfigurerbart per enhet (`hamtaTaktKonfig`, localStorage `gps_takt_v1`) och har inget beroende av React eller kartan.

export const GPS_TAKT = {
  /** Kortaste tid (ms) mellan två behandlade fixar. 500 = högst 2 per sekund. */
  MIN_INTERVALL_MS: 500,
  /** Mindre än så här (m) från förra behandlade fixen räknas som "stått still" — behandlas först när hjärtslaget gått. */
  MIN_STEG_M: 0.5,
  /** En fix behandlas ändå så här ofta (ms) även om maskinen står still. Under telefonens ~1 Hz, så en telefon aldrig tappar fixar av steget. */
  HJARTSLAG_MS: 800,
} as const;

export interface TaktKonfig { intervallMs: number; stegM: number; hjartslagMs: number }

export const STANDARD_TAKT: TaktKonfig = { intervallMs: GPS_TAKT.MIN_INTERVALL_MS, stegM: GPS_TAKT.MIN_STEG_M, hjartslagMs: GPS_TAKT.HJARTSLAG_MS };

export interface TaktFix { lat: number; lon: number }

export type TaktSkal = 'tagen' | 'dubblett' | 'for_tidigt' | 'litet_steg';

export interface TaktTillstand {
  /** Klockan (ms) när senaste BEHANDLADE fix släpptes igenom. */
  tagenNu: number | null;
  tagen: TaktFix | null;
  /** Senaste fixen som SETTS (behandlad eller kastad) — dubbletter jämförs mot den. */
  sedd: TaktFix | null;
  /** Den nyaste fixen som kastades men inte hunnit behandlas (null = inget väntar). */
  vantar: TaktFix | null;
}

export function nyttTakt(): TaktTillstand { return { tagenNu: null, tagen: null, sedd: null, vantar: null }; }

const SAMMA_GRAD = 1e-8;   // ≈ 1 mm: exakt samma mening en gång till, inte en ny mätning
const M_PER_GRAD = 111_320;

/** Avstånd i meter mellan två punkter nära varandra (plan approximation — grinden jämför några meter, aldrig mil). */
export function avstandM(a: TaktFix, b: TaktFix): number {
  const dy = (b.lat - a.lat) * M_PER_GRAD;
  const dx = (b.lon - a.lon) * M_PER_GRAD * Math.cos(((a.lat + b.lat) / 2) * Math.PI / 180);
  return Math.hypot(dx, dy);
}

export const arDubblett = (a: TaktFix | null, b: TaktFix): boolean => !!a && Math.abs(a.lat - b.lat) < SAMMA_GRAD && Math.abs(a.lon - b.lon) < SAMMA_GRAD;

/** Är det dags att släppa en fix som kom vid `nu`? (utan dubblettkontrollen — den görs av den som tar emot fixen). */
function dagsAttTa(t: TaktTillstand, fix: TaktFix, nu: number, k: TaktKonfig): TaktSkal {
  if (t.tagenNu == null || t.tagen == null) return 'tagen';
  const sedan = nu - t.tagenNu;
  if (sedan < 0) return 'tagen';   // klockan har hoppat bakåt: släpp hellre en fix för mycket än att fastna
  if (sedan < k.intervallMs) return 'for_tidigt';
  if (sedan < k.hjartslagMs && avstandM(t.tagen, fix) < k.stegM) return 'litet_steg';
  return 'tagen';
}

export interface TaktSvar { tillstand: TaktTillstand; skal: TaktSkal; ta: boolean }

/**
 * Ska den här fixen (som kom vid klockan `nu`) behandlas? Ren: ger nytt tillstånd, ändrar inget. `ta` = släpp igenom (och behandla den); annars `skal` säger varför den kastades.
 * En kastad fix (utom dubbletter) blir `vantar` så att den kan släppas senare om inget nyare kommer.
 */
export function stegaTakt(t: TaktTillstand, fix: TaktFix, nu: number, k: TaktKonfig = STANDARD_TAKT): TaktSvar {
  if (arDubblett(t.sedd, fix)) return { tillstand: { ...t, sedd: fix }, skal: 'dubblett', ta: false };
  const skal = dagsAttTa(t, fix, nu, k);
  if (skal === 'tagen') return { tillstand: { tagenNu: nu, tagen: fix, sedd: fix, vantar: null }, skal, ta: true };
  return { tillstand: { ...t, sedd: fix, vantar: fix }, skal, ta: false };
}

/**
 * Släpp en väntande fix om det är dags (anropas av en timer — inte av en ny fix). Returnerar fixen som ska behandlas, annars null. Den väntande är alltid den NYASTE som kom.
 */
export function spolaTakt(t: TaktTillstand, nu: number, k: TaktKonfig = STANDARD_TAKT): { tillstand: TaktTillstand; fix: TaktFix | null } {
  const v = t.vantar;
  if (!v || dagsAttTa(t, v, nu, k) !== 'tagen') return { tillstand: t, fix: null };
  return { tillstand: { tagenNu: nu, tagen: v, sedd: t.sedd, vantar: null }, fix: v };
}

/** Konfigurationen för den här enheten: standard, eller ett eget val i localStorage `gps_takt_v1` (`{ intervallMs, stegM, hjartslagMs }`; varje värde klamras till något rimligt). */
export function hamtaTaktKonfig(): TaktKonfig {
  try {
    if (typeof localStorage === 'undefined') return STANDARD_TAKT;
    const rå = localStorage.getItem('gps_takt_v1');
    if (!rå) return STANDARD_TAKT;
    const o = JSON.parse(rå);
    const tal = (v: unknown, lo: number, hi: number, std: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : std);
    const intervallMs = tal(o?.intervallMs, 0, 5000, STANDARD_TAKT.intervallMs);
    return { intervallMs, stegM: tal(o?.stegM, 0, 20, STANDARD_TAKT.stegM), hjartslagMs: Math.max(intervallMs, tal(o?.hjartslagMs, 0, 10_000, STANDARD_TAKT.hjartslagMs)) };
  } catch { return STANDARD_TAKT; }
}
