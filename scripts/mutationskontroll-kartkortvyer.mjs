// Mutationskontroll för trakt-kortet och markeringsmenyn (steg 4K-2, components/planering/TraktInfoKort.tsx och MarkerMenyKort.tsx): varje beteende ska bli RÖTT när EN sak ändras.
// Motorn: scripts/mutationsmotor.mjs.
//
// Kör:  node scripts/mutationskontroll-kartkortvyer.mjs   (EN tung körning åt gången: inte tillsammans med tsc/build/dev-server)
import { kor } from "./mutationsmotor.mjs";

const A = "components/planering/TraktInfoKort.tsx";
const B = "components/planering/MarkerMenyKort.tsx";
const SIDA = "components/planering/PlannerKarna.tsx";
const TESTER = ["components/planering/TraktInfoKort.render.test.tsx", "components/planering/MarkerMenyKort.render.test.tsx", "components/planering/kartKortVyer.vakter.test.ts",
  "lib/kortDel2.vakter.test.ts", "lib/kartKort.vakter.test.ts", "lib/vidaAvverkas.test.ts", "lib/egenYtaLarm.test.tsx", "lib/korvyText.test.ts", "lib/hornRedigering.test.ts", "lib/kartkommentar.radera.test.ts", "lib/markeringSkydd.vakter.test.ts"];

const M = [
  // trakt-kortet
  ["staplade ytor visas även när de hör till ett annat kort", "traktStapel.for === traktInfo ? traktStapel.extra : []", "traktStapel.extra", A],
  ["huvudkortet får aldrig en stapel", "return bygg(traktInfo, traktKortNyckel, traktKortVida, fler.length ? fler : undefined);", "return bygg(traktInfo, traktKortNyckel, traktKortVida, undefined);", A],
  ["Avverkas – larma inte gäller alla ytor", "traktInfo.kategori === 'hansyn' && kanMarkeraAvverkas(nyckel)", "kanMarkeraAvverkas(nyckel)", A],
  ["✕ stänger inte trakt-kortet", "onStang={stangTraktKort}", "onStang={() => {}}", A],
  ["ett avlägg får Vidas text som kommentar", "traktInfo.kategori === 'punkt' ? undefined : traktInfo.vidaKommentar", "traktInfo.vidaKommentar", A],
  ["trakt-kortet går inte genom kortPortal", "return kortPortal(", "return ((x: any) => x)(", A],
  ["Radera alla raderar bara den här delen", "raderaJusterade(boundaryId, true)", "raderaJusterade(boundaryId, false)", A],
  ["Justera gräns även för den som inte är admin", "isAdminRiktig && boundaryId == null", "boundaryId == null", A],
  ["Radera frågar aldrig (raderar direkt)", "<KortKnapp testid=\"trakt-kort-radera-denna\" text=\"Bara den här\" destruktiv onClick={() => raderaJusterade(boundaryId, false)} />", "", A],
  ["trakt-kortet har egen state", "}: Props) {\n  return (", "}: Props) {\n  const [_x] = useState(0);\n  return (", A],
  // markeringsmenyn
  ["menyn kraschar på en markering som saknas", "if (!marker) return null;", "", B],
  ["egna traktgränser visas även i markörkortet", "if (marker.isLine && marker.lineType === 'boundary') return null;", "", B],
  ["Ta bort anropar inte deleteMarker", "onClick={() => deleteMarker(marker.id)}", "onClick={() => {}}", B],
  ["grindkoden går att ändra i maskinläget", "readOnly={!objektListaVal}", "readOnly={false}", B],
  ["✕ stänger inte markeringsmenyn", "onStang={() => setMarkerMenuOpen(null)}", "onStang={() => {}}", B],
  ["markeringsmenyn går inte genom kortPortal", "return kortPortal(", "return ((x: any) => x)(", B],
  ["Numrera om basvägar finns även i maskinläget", "{objektListaVal && marker.isLine && marker.lineType === 'mainRoad' && (", "{marker.isLine && marker.lineType === 'mainRoad' && (", B],
  ["Viktigt-fältet visas även när kolumnen saknas", "kanViktigt={kk.viktigtStod}", "kanViktigt={true}", B],
  ["kortets grupp ignorerar markeringens typ", "const kortGrupp: FargGrupp = betydelse?.grupp ?? 'info';", "const kortGrupp: FargGrupp = 'info';", B],
  ["markeringsmenyn har egen state", "}: Props) {\n  return (", "}: Props) {\n  const [_x] = useState(0);\n  return (", B],
  ["markeringsmenyn läser localStorage", "}: Props) {\n  return (", "}: Props) {\n  localStorage.getItem('x');\n  return (", B],
  // sidan
  ["sidan flyttar tillbaka trakt-kortet", "<TraktInfoKort\n", "<TraktInfoKortX\n", SIDA],
  ["sidan flyttar tillbaka markeringsmenyn", "<MarkerMenyKort\n", "<MarkerMenyKortX\n", SIDA],
  ["sidan skickar inte med en prop till menyn", "        GALLRING_TRADSLAG={GALLRING_TRADSLAG}\n", "", SIDA],
  ["sidan skickar inte med en prop till trakt-kortet", "        traktKortVida={traktKortVida}\n        traktStapel={traktStapel}", "        traktStapel={traktStapel}", SIDA],
];

kor({ filer: [A, B, SIDA], tester: TESTER, standardFil: A, mutationer: M });
