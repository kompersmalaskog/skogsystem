// NÄR EGENKONTROLLEN BÖRJADE I APPEN — ett datum, ett svar, ett ställe.
//
// VARFÖR: märket på Egenkontroll-kortet på startsidan (`antalVantande` ur
// `hamtaVantande`) räknade varje avslutat objekt som saknade en KLAR runda.
// I prod 2026-12-01 stod det 43 — 48 avslutade objekt minus 5 klara rundor —
// och efter att de 17 test-rundorna nollades 48. Ett märke som säger 48 är
// ingen uppgift, det är en vägg: ingen går 48 rundor, så talet slutar betyda
// något och kortet blir ett rött streck man vänjer sig vid.
//
// Beslut Martin 2026-12-01: 1 december 2026. Objekt som avslutades före det
// datumet räknas inte som kö.
//
// ÄRLIGHETEN: fakturans motsvarighet (`lib/faktura/start.ts`) får säga
// "fakturerades utanför appen", för de trakterna ÄR fakturerade — Martin
// skickade fakturorna själv. Här är det inte sant. De 47 objekten är inte
// besiktade någon annanstans; egenkontrollen har varit i bygge sedan augusti
// och fem rundor blev klara. Raden säger därför bara att de inte räknas som
// kö, och påstår ingenting om huruvida någon tittat på dem.
//
// FACIT PROD 2026-12-01, efter nollningen:
//   avslutade objekt med datum        48
//   därav avslutade 1 dec eller senare 1   ← märket
//   därav avslutade före 1 dec        47   ← den dämpade raden
//
// VAD DATUMET STYR — och inte:
//   TYSTAR   `antalVantande`, alltså märket på startsidan och raden i
//            "Behöver dig". En kö på 47 resor är ingen uppgift.
//   RÖR INTE månadens stickprov. Det drar FÖRRA månadens avslutade objekt —
//            i december alltså november, som ligger före datumet. Det är
//            hela rytmen i stickprovet (man besiktar förra månadens arbete
//            den här månaden), och december-dragningen 2026 är exakt de tre
//            objekt Martin ska gå: Steglehylte, Tröjemåla 1:115, Tröjemåla
//            AU, inom 8,9 km. Tystade vi dem vore vyn tom.
//   RÖR INTE "Starta på ett annat objekt". Varje objekt går att välja som
//            förut — datumet tar bort en kö, aldrig en möjlighet.
//   RÖR INTE listan, kategorierna Påbörjade/Klara eller någon runda. Inget
//            försvinner ur datan och inget försvinner ur vyn.
//
// Ändra datumet HÄR. Ingen annan fil får ha ett eget startdatum.

import { startText } from '@/lib/faktura/start'

/** Första dagen appen räknar egenkontroll som kö. ISO, svensk dag. */
export const EGENKONTROLL_START = '2026-12-01'

/** "1 december 2026" — så datumet står likadant överallt det nämns. */
export const EGENKONTROLL_START_TEXT = startText(EGENKONTROLL_START)

/**
 * Räkna allt, oavsett datum. Bara för tester vars fixturer är daterade före
 * startdatumet — appen skickar aldrig in det.
 */
export const RAKNA_ALLT = '1970-01-01'

/**
 * Avslutades objektet före appen började räkna egenkontroll som kö?
 *
 * Utan avslutsdatum är svaret NEJ: ett objekt vi inte kan datera är inte
 * bevisligen gammalt. (De listas inte alls — `antalUtanDatum` säger hur
 * många de är — men regeln ska ändå inte gissa.)
 */
export function foreStart(
  avslutat: string | null | undefined,
  start: string = EGENKONTROLL_START,
): boolean {
  if (!avslutat) return false
  return avslutat.slice(0, 10) < start
}
