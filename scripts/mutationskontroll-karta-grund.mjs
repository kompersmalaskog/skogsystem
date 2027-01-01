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
const MARK = "lib/karta/markorLager.ts";
const SIDA = "components/planering/PlannerKarna.tsx";
const GRUND = "lib/karta/kartaGrund.ts";
const STIL = "lib/karta/kartaStil.ts";

const TESTER = ["lib/karta/utsattning.golden.test.tsx", "lib/karta/grund.test.ts", "lib/karta/karta.vakter.test.ts", "lib/karta/markorLager.golden.test.ts", "lib/karta/kartaGrund.golden.test.ts"];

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

  // ── markeringarnas kartlager (steg 2B-3): golden mot originalets features och lagerspecar ──
  ["körvyn ritar symbolerna med fel närhetsgräns (nearby)", "nearby = dist <= 120;", "nearby = dist <= 100;", MARK],
  ["fällningsradien ersätts med fel tal", "withinRadius = dist <= FALLNINGSRADIE_M;", "withinRadius = dist <= 30;", MARK],
  ["Klar-dämpningen hoppas över", "slaPa: dampaPa });", "slaPa: false });", MARK],
  ["Viktigt tonas ned av avstånd som övriga", "KORVY_FARO_TYPER.has(String(m.type)) || viktigtNycklar.has(markerNyckel(m.id))", "KORVY_FARO_TYPER.has(String(m.type))", MARK],
  ["vägsymbol-spöket tappas", "if (vagSpokeSymboler.has(String(m.id))) opacity = VAGSYMBOL_SPOKE_OPACITET;", "", MARK],
  ["prickarna visas även när lagret är av i körvyn", "&& !prickarSynliga(overlays)) return false;", "&& false) return false;", MARK],
  ["odlingsröset blir en vanlig symbol", "const prick = arAlltidPrick(m.type);", "const prick = false;", MARK],
  ["körvyns lilla symbol blir full storlek", "const liten = korvyActive && arPrick(m.type);", "const liten = false;", MARK],
  ["kommentartecknet läser inte fotot", "harFoto(m), viktigtNycklar.has(markerNyckel(m.id)));", "false, viktigtNycklar.has(markerNyckel(m.id)));", MARK],
  ["x och y byter plats i koordinaten", "svgToLatLon(m.x, m.y)", "svgToLatLon(m.y, m.x)", MARK],
  ["symbollagret tappar sin sorteringsnyckel (fara överst)", "'symbol-sort-key': symbolSortKey(Array.from(KORVY_FARO_TYPER)),", "", MARK],
  ["symbollagret visar prickar också", "filter: ['!=', ['get', 'prick'], true],", "", MARK],
  ["träffytan för symbol med kommentar blir lika liten", "TRAFF_RADIE_MED_KOMMENTAR_PX, TRAFF_RADIE_PX]", "TRAFF_RADIE_PX, TRAFF_RADIE_PX]", MARK],
  ["körvyns namn syns inte under faror", "'text-size': 14,", "'text-size': 12,", MARK],
  ["prickens kant ändras", "'circle-stroke-width': 1.5,", "'circle-stroke-width': 2,", MARK],
  ["sidan skickar aldrig maskinens position till markeringarna", "korvyPos: korvyActive ? gps.pos() : null, svgToLatLon,", "korvyPos: null, svgToLatLon,", SIDA],
  // ── kartans init (steg 2B-4): stil, grundlager, ordning, anrop ──
  ["flygfotots rutstorlek ändras", "tileSize: 256,\n        maxzoom: 18,", "tileSize: 512,\n        maxzoom: 18,", STIL],
  ["flygfotots maxzoom ändras", "tileSize: 256,\n        maxzoom: 18,", "tileSize: 256,\n        maxzoom: 17,", STIL],
  ["bakgrundsfärgen ändras", "'background-color': '#e8e8e8'", "'background-color': '#ffffff'", STIL],
  ["flygfoto syns inte när det är valt", "mapType === 'satellite' ? 'visible' : 'none'", "mapType === 'satellite' ? 'none' : 'visible'", STIL],
  ["Lantmäteriets lager tappar sin nedtoning", "paint: kartBasPaint('lantmateriet')", "paint: {}", STIL],
  ["linjekällan skapas inte", "map.addSource('lines-source', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });", "", GRUND],
  ["Vidas geometrikälla skapas inte", "map.addSource('trakt-geo-source', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });", "", GRUND],
  ["markörkällan skapas inte", "map.addSource('markers-source', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });", "", GRUND],
  ["symbollagret läggs inte till", "map.addLayer(markersLayerSpec());", "", GRUND],
  ["kraftledningens lager får fel id", "kraftledningLager('trakt-geo-source', 'trakt-kraftledning',", "kraftledningLager('trakt-geo-source', 'trakt-kraftledn',", GRUND],
  ["körbarhetslagret tappar sin opacitet", "paint: { 'raster-opacity': 0.7 }, layout: { visibility: 'none' } }, 'zone-fill');", "paint: { 'raster-opacity': 0.3 }, layout: { visibility: 'none' } }, 'zone-fill');", GRUND],
  ["sidan skapar stilen för hand i stället för byggKartaStil", "const mapStyleConfig = useRef(byggKartaStil(mapType));", "const mapStyleConfig = useRef({ version: 8, sources: {}, layers: [] } as any);", SIDA],
  ["sidan lägger aldrig grundlagren", "    laggTillKartaGrund(map, mapType);\n", "", SIDA],
  ["grundlagren läggs före ordningsinstallationen", "installeraLagerOrdning(map);", "laggTillKartaGrund(map, mapType); installeraLagerOrdning(map);", SIDA],
  ["kartan blir aldrig klar (setMapLibreReady saknas)", "setMapLibreReady(true);\n", "\n", SIDA],
];

kor({ filer: [UTS, KONST, HJ, MARK, RDP, ZON, HOG, KLICK, LIN, EXT, SIDA, GRUND, STIL], tester: TESTER, standardFil: UTS, mutationer: M });
