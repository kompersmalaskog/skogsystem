// Mutationskontroll för den gemensamma grunden (uppdelningens steg 2A, 2026-12-06): varje skydd ska bli RÖTT när EN sak ändras. Motorn: scripts/mutationsmotor.mjs.
//
// Kör:  node scripts/mutationskontroll-karta-grund.mjs   (EN tung körning åt gången: inte tillsammans med tsc/build/dev-server)
import { kor } from "./mutationsmotor.mjs";

const UTS = "lib/karta/utsattning.ts";
const KONST = "lib/karta/korvyKonstanter.ts";
const HJ = "lib/karta/hjalpare.ts";
const RDP = "lib/karta/hyttsparGallring.ts";
const ZON = "lib/karta/zonLager.ts";
const HOG = "lib/karta/hogLager.ts";
const KLICK = "lib/karta/klickKarta.ts";
const LIN = "lib/karta/linjer.ts";
const EXT = "lib/karta/extern.ts";
const SIDA = "app/planering/page.tsx";

const TESTER = ["lib/karta/utsattning.golden.test.tsx", "lib/karta/grund.test.ts", "lib/karta/karta.vakter.test.ts"];

const M = [
  // ── golden: utsättningen sparar samma JSON ──
  ["avlägget tappar sin vägkontroll (roadCheck)", "if (typ === 'landing') m.roadCheck = { status: 'loading', tillstand: 'ej_sokt' };", "", UTS],
  ["alla symboler får en antal-räknare", "if (typ === 'landing') m.roadCheck", "m.antal = 1; if (typ === 'landing') m.roadCheck", UTS],
  ["markeringen får ett extra fält (t.ex. vilken vy som satte den)", "return m;", "m.vy = 'maskin'; return m;", UTS],
  ["id:t byts mot en annan tid", "const m: any = nyMarkering(typ, id, x, y);", "const m: any = nyMarkering(typ, id + 1, x, y);", UTS],
  ["x och y byter plats", "const m: any = nyMarkering(typ, id, x, y);", "const m: any = nyMarkering(typ, id, y, x);", UTS],
  ["sidan skapar symbolen för hand i stället för genom nySymbolUtsattning", "const m: any = nySymbolUtsattning(typ, id, x, y);", "const m: any = { id, type: typ, x, y, isMarker: true, comment: '' };", SIDA],
  ["sidan anropar nyMarkering direkt i placeraSymbol", "const m: any = nySymbolUtsattning(typ, id, x, y);", "const m: any = nyMarkering(typ, id, x, y);", SIDA],

  // ── de flyttade pinnarna ──
  ["fällningsradien ändras", "export const FALLNINGSRADIE_M = 40;", "export const FALLNINGSRADIE_M = 41;", KONST],
  ["hänsynsytans fyllning i maskinen ändras", "export const KORVY_HANSYN_FYLLNING = 0.06;", "export const KORVY_HANSYN_FYLLNING = 0.07;", KONST],
  ["närhets-zoomen räknas mot fel radie", "narhetsZoom(dist, grund, FALLNINGSRADIE_M)", "narhetsZoom(dist, grund, 30)", KONST],
  ["testbannerns höjd ändras", "export const TESTBANNER_HOJD_PX = 36;", "export const TESTBANNER_HOJD_PX = 40;", KONST],
  ["farotyperna räknas inte ur gruppen Fara", "SYMBOL_GRUPP[t] === 'fara'", "SYMBOL_GRUPP[t] === 'natur'", KONST],
  ["innehålls-hashen räknar bara typen", "const s = `${m.type ?? ''}|${m.comment ?? ''}`;", "const s = `${m.type ?? ''}`;", HJ],
  ["iOS-vakten glömmer standalone", "return iOS && !!standalone;", "return iOS;", HJ],
  ["körspårets gallring tappar tolerans (alla punkter kvar)", "if (maxD > epsM && maxI > 0)", "if (maxD >= 0 && maxI > 0)", RDP],
  ["körspårets gallring behåller aldrig mellanpunkter", "if (maxD > epsM && maxI > 0) { keep[maxI] = true;", "if (false && maxI > 0) { keep[maxI] = true;", RDP],
  ["avsluts-skyddets glapp ändras", "export const HYTTSPAR_MAX_GAP_MS = 20 * 60 * 1000;", "export const HYTTSPAR_MAX_GAP_MS = 10 * 60 * 1000;", RDP],
  ["zonlagren tappar kanten", "'zone-outline-casing', 'zone-outline'", "'zone-outline'", ZON],
  ["högarna syns från fel zoom", "export const HOGAR_FRAN_ZOOM = 15;", "export const HOGAR_FRAN_ZOOM = 14;", HOG],
  ["högarnas halvskiva läggs aldrig", "id: 'skotar-hogar-halv', type: 'symbol'", "id: 'skotar-hogar-halv', type: 'circle'", HOG],
  ["klick-vinnaren frågar lager som inte finns", "ALLA_KLICK_LAGER.filter((l) => map.getLayer(l))", "ALLA_KLICK_LAGER", KLICK],
  ["basvägs-sammanslagningens avstånd ändras", "export const MERGE_ANDPUNKT_M = 18;", "export const MERGE_ANDPUNKT_M = 25;", LIN],
  ["polygon-linjetyperna tappar naturvård", "new Set<string>(['boundary', 'nature'])", "new Set<string>(['boundary'])", LIN],
  ["externa länkar öppnas i samma flik", "window.open(url, '_blank', 'noopener,noreferrer')", "window.open(url)", EXT],
];

kor({ filer: [UTS, KONST, HJ, RDP, ZON, HOG, KLICK, LIN, EXT, SIDA], tester: TESTER, standardFil: UTS, mutationer: M });
