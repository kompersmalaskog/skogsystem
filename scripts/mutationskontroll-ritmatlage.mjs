// Mutationskontroll för Rita/Mät-läget (steg 4J, lib/hooks/useRitMatLage.ts): varje beteende ska bli RÖTT när EN sak ändras. Motorn: scripts/mutationsmotor.mjs.
//
// Kör:  node scripts/mutationskontroll-ritmatlage.mjs   (EN tung körning åt gången: inte tillsammans med tsc/build/dev-server)
import { kor } from "./mutationsmotor.mjs";

const HOOK = "lib/hooks/useRitMatLage.ts";
const SIDA = "components/planering/PlannerKarna.tsx";
const TESTER = ["lib/hooks/useRitMatLage.test.tsx", "lib/hooks/ritMatLage.vakter.test.ts", "lib/enRad.vakter.test.ts", "lib/korvyMeny.test.ts", "lib/plusArk.vakter.test.ts", "lib/ritlageSparr.vakter.test.ts", "lib/linjeRedigering.vakter.test.ts"];

const M = [
  // uppdateraMatlager
  ["utan mätkälla kastas", "if (!src) return;\n    const features", "const features", HOOK],
  ["en yta med två punkter blir polygon", "yta && coords.length >= 3\n", "yta && coords.length >= 2\n", HOOK],
  ["polygonen sluts inte", "[[...coords, coords[0]]]", "[[...coords]]", HOOK],
  ["linjen ritas för en punkt", "if (coords.length >= 2) {\n      features.push({", "if (coords.length >= 1) {\n      features.push({", HOOK],
  ["punkterna ritas inte", "for (const c of coords) features.push({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: c } });", "", HOOK],
  ["källan skrivs inte", "src.setData({ type: 'FeatureCollection', features });", "", HOOK],
  // start/avsluta
  ["sträcka startar yta-läget", "setMeasureMode(!yta);\n    setMeasureAreaMode(yta);", "setMeasureMode(yta);\n    setMeasureAreaMode(!yta);", HOOK],
  ["start rensar inte gamla punkter", "setMeasureGeo([]);\n    setMeasureLocked(null);\n    uppdateraMatlager([], yta);", "setMeasureLocked(null);\n    uppdateraMatlager([], yta);", HOOK],
  ["start rensar inte lås", "setMeasureGeo([]);\n    setMeasureLocked(null);\n    uppdateraMatlager([], yta);", "setMeasureGeo([]);\n    uppdateraMatlager([], yta);", HOOK],
  ["start stänger inte menyn", "setMenuOpen(false);\n    setMenuHeight(0);\n    setActiveCategory(null);", "setMenuHeight(0);\n    setActiveCategory(null);", HOOK],
  ["figuren sätts inte", "setFigur({ yta });\n    setKorvyFollowPaused(true);", "setKorvyFollowPaused(true);", HOOK],
  ["kartan står inte still", "setKorvyFollowPaused(true);   // kartan står still", "setKorvyFollowPaused(false);   // kartan står still", HOOK],
  ["avslut släpper inte kartan", "setFigur(null);\n    setKorvyFollowPaused(false);", "setFigur(null);", HOOK],
  ["avslut rensar inte mätlagret", "const avslutaFigur = () => {   // × — mätningen stängs, ingenting sparas\n    rensaMatning();", "const avslutaFigur = () => {   // × — mätningen stängs, ingenting sparas", HOOK],
  ["avslut lämnar mät-läget på", "setMeasureMode(false); setMeasureAreaMode(false);\n    setFigur(null);", "setFigur(null);", HOOK],
  ["rensning lämnar punkterna", "setMeasureGeo([]);\n    setMeasureLocked(null);\n    uppdateraMatlager([], false);", "setMeasureLocked(null);\n    uppdateraMatlager([], false);", HOOK],
  // lås / ångra
  ["en sträcka låses med en punkt", "figur.yta ? 3 : 2", "figur.yta ? 3 : 1", HOOK],
  ["en yta låses med två punkter", "figur.yta ? 3 : 2", "figur.yta ? 2 : 2", HOOK],
  ["lås utan figur", "if (figur && measureGeoRef.current.length", "if (measureGeoRef.current.length", HOOK],
  ["lås bär fel typ", "setMeasureLocked({ yta: figur.yta })", "setMeasureLocked({ yta: !figur.yta })", HOOK],
  ["ångra öppnar inte låset", "const angraMatning = () => { setMeasureLocked(null); angraSista(); };", "const angraMatning = () => { angraSista(); };", HOOK],
  ["ångra tar bort första punkten", "prev.slice(0, -1)", "prev.slice(1)", HOOK],
  // ett läge i taget
  ["figuren avslutas inte", "if (figur) avslutaFigur();", "", HOOK],
  ["ritningen avbryts inte", "if (isDrawMode || isZoneMode || currentDrawCoords.length > 0) cancelDrawing();", "if (isDrawMode || currentDrawCoords.length > 0) cancelDrawing();", HOOK],
  ["symbolen släpps inte", "if (selectedSymbol) setSelectedSymbol(null);", "", HOOK],
  ["pilen avslutas utan att typen rensas", "if (isArrowMode) { setIsArrowMode(false); setArrowType(null); }", "if (isArrowMode) { setIsArrowMode(false); }", HOOK],
  ["område-ritningen avslutas inte", "if (omradeRitning) setOmradeRitning(false);", "", HOOK],
  ["körläget avslutas inte", "if (korLage) setKorLage(false);", "", HOOK],
  ["linjeredigeringen stängs inte", "if (linjeRed.aktiv) linjeRed.stang();", "", HOOK],
  ["högstrecket avslutas inte", "if (hogStreck) setHogStreck(false);", "", HOOK],
  ["högvalet töms inte", "if (hogValt) setHogValt(null);", "", HOOK],
  // klick-effekten
  ["klick utan redo karta", "if (!map || !mapLibreReady) return;\n    if ((!measureMode", "if (!map) return;\n    if ((!measureMode", HOOK],
  ["klick registreras utan mätning", "if ((!measureMode && !measureAreaMode) || measureLocked) return;", "if (measureLocked) return;", HOOK],
  ["klick registreras med låst mätning", "if ((!measureMode && !measureAreaMode) || measureLocked) return;", "if (!measureMode && !measureAreaMode) return;", HOOK],
  ["klicket är inte märkt för ritläget", "const onClick = tillatIRitlage((e: any) => {", "const onClick = ((e: any) => {", HOOK],
  ["tryckradien är för liten", "const TRYCK_RADIE_PX = 28;", "const TRYCK_RADIE_PX = 2;", HOOK],
  ["dubbeltryck-fönstret är för kort", "const DUBBELTRYCK_MS = 700;", "const DUBBELTRYCK_MS = 1;", HOOK],
  ["punkt sätts med lat och lng omvända", "[...prev, [ll.lng, ll.lat]]", "[...prev, [ll.lat, ll.lng]]", HOOK],
  ["första punkten stänger även en sträcka", "if (yta && geo.length >= 3 && nara(geo[0]))", "if (geo.length >= 3 && nara(geo[0]))", HOOK],
  ["första punkten stänger med två punkter", "if (yta && geo.length >= 3 && nara(geo[0]))", "if (yta && geo.length >= 2 && nara(geo[0]))", HOOK],
  ["dubbeltryck utan tillräckligt med punkter", "if (geo.length >= minPunkterNu && nu - sistaPaSista < DUBBELTRYCK_MS)", "if (nu - sistaPaSista < DUBBELTRYCK_MS)", HOOK],
  ["dubbeltryck utan tidsgräns", "if (geo.length >= minPunkterNu && nu - sistaPaSista < DUBBELTRYCK_MS)", "if (geo.length >= minPunkterNu)", HOOK],
  ["tryck på sista punkten sätter en ny punkt", "if (geo.length >= 1 && nara(geo[geo.length - 1])) {", "if (geo.length >= 100 && nara(geo[geo.length - 1])) {", HOOK],
  ["tiden för dubbeltryck nollas inte", "sistaPaSista = 0;\n      setMeasureGeo(prev", "setMeasureGeo(prev", HOOK],
  ["lyssnaren tas inte bort", "map.off('click', onClick);", "", HOOK],
  ["dubbeltrycks-zoomen stängs inte", "map.doubleClickZoom.disable(); // dubbeltryck", "// dubbeltryck", HOOK],
  ["dubbeltrycks-zoomen sätts inte på igen", "if (map.doubleClickZoom) map.doubleClickZoom.enable();", "", HOOK],
  ["klick-effekten ritas inte om vid nytt lås", "}, [measureMode, measureAreaMode, measureLocked, mapLibreReady]); // eslint-disable-line react-hooks/exhaustive-deps", "}, [measureMode, measureAreaMode, mapLibreReady]); // eslint-disable-line react-hooks/exhaustive-deps", HOOK],
  ["klickets lås-ref uppdateras inte", "figurKlarRef.current = lasMatning;", "", HOOK],
  ["punkt-refen uppdateras inte", "measureGeoRef.current = measureGeo;", "", HOOK],
  // korset
  ["korset läggs på utan mätning", "!(measureMode || measureAreaMode) || measureLocked) return;\n    const c", "measureLocked) return;\n    const c", HOOK],
  ["korset tas inte bort", "return () => c.classList.remove('mat-kors');", "return () => {};", HOOK],
  ["korset ligger kvar när mätningen är låst", "!(measureMode || measureAreaMode) || measureLocked) return;\n    const c", "!(measureMode || measureAreaMode)) return;\n    const c", HOOK],
  // sidan
  ["sidan flyttar tillbaka hooken", "= useRitMatLage({", "= useRitMatLageX({", SIDA],
];

kor({ filer: [HOOK, SIDA], tester: TESTER, standardFil: HOOK, mutationer: M });
