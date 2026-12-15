// LARMRAMEN (Martin 2026-12-14): textraden längst ner i minikartan syntes men uppfattades inte som ett larm — den var för diskret. Nu ligger en ram runt HELA fönstret i larmets färg
// så länge larmet gäller. Lugn och tydlig: ingen blinkning, inget ljud, tar inga tryck. Textraden/kortet finns kvar som förklaring.
//
//   Fara (röd)  — ramen ligger kvar så länge maskinen är inom larmavståndet (kortet finns) eller inne i en fara-yta, och försvinner av sig själv när man kört förbi. Fara har ALDRIG Uppfattat
//                 (beslutet 2026-10-22 står kvar: en knapp som inte tar bort faran lär föraren att Uppfattat inte fungerar).
//   Övrigt med Uppfattat (varning, kultur, natur, blött, Viktigt …) — samma ram i larmets egen färg, tills föraren tryckt Uppfattat (då är kortet sett och ramen försvinner).
// Larm utan Uppfattat och utan fara (lila/mörk) larmar aldrig, så de får aldrig någon ram.
import type { LarmKort } from './larm';

/** Tjockleken i px: tydlig utan att ta kartan (fönstret är litet). Samma i minifönstret och i stora kartan. */
export const LARM_RAM_PX = 6;
/** Fara-ytans ram har ingen egen färgad post (kortet visas bara en gång per inkörning): den är larmets röda. */
export const LARM_RAM_FARA_YTA_FARG = '#ff453a';   // = FARG.rod; hålls här så att logiken inte importerar designtokens (testas mot FARG.rod)

/** Färgen på ramen, eller null när ingen ram ska ligga. `kanSett` = det visade kortet väntar på Uppfattat. */
export function larmRamFarg(kort: Pick<LarmKort, 'grupp' | 'farg'> | null, kanSett: boolean, faraYtaInne: boolean): string | null {
  if (kort && (kort.grupp === 'fara' || kanSett)) return kort.farg;
  if (faraYtaInne) return LARM_RAM_FARA_YTA_FARG;
  return null;
}
