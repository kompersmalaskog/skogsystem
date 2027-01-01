// Mutationskontroll för useLarmPin (steg 4N-1 del 3: lib/hooks/useLarmPin.ts + sidans anrop): varje beteende ska bli RÖTT när EN sak ändras.
// Motorn: scripts/mutationsmotor.mjs.
//
// Känd överlevare (dubbelt skydd, ekvivalent): "bilden skapas även när den finns" — efter canvasen skyddar en andra `!map.hasImage` själva addImage-anropet.
//
// Kör:  node scripts/mutationskontroll-larmpin.mjs   (EN tung körning åt gången; rör components/planering/PlannerKarna.tsx — kör aldrig medan en golden-körning pågår)
import { kor } from "./mutationsmotor.mjs";

const HOOK = "lib/hooks/useLarmPin.ts";
const SIDA = "components/planering/PlannerKarna.tsx";
const TESTER = ["lib/hooks/useLarmPin.test.tsx", "lib/hooks/larmPin.vakter.test.ts", "lib/lagerOrdning.test.ts"];

const GUARD = "if (skotningDrawingRef.current || omradeRitningRef.current || hornEditActiveRef.current || korvyFigurAktivRef.current || selectedSymbolRef.current || plusRadOppenRef.current) return;";
const utan = (ref) => GUARD.replace(`${ref}.current || `, "").replace(` || ${ref}.current`, "");

const M = [
  // bild, källa, lager
  ["märkets bild byts", "'icon-image': 'larm-pin-icon'", "'icon-image': 'larm-pin-ikon'", HOOK],
  ["träffytan gäller inte objektets egen", "filter: ['==', ['get', 'objektets'], true]", "filter: ['==', ['get', 'objektets'], false]", HOOK],
  ["träffytan är för smal", "'circle-radius': 22", "'circle-radius': 2", HOOK],
  ["träffytan läggs inte överst", "      if (map.getLayer('larm-pin-hit')) map.moveLayer('larm-pin-hit');\n", "", HOOK],
  ["märket läggs inte överst", "      if (map.getLayer('larm-pin')) map.moveLayer('larm-pin');\n", "", HOOK],
  ["bilden skapas även när den finns", "if (!map.hasImage('larm-pin-icon')) {\n        const S = 72;", "{\n        const S = 72;", HOOK],
  ["källan skapas även när den finns", "if (!map.getSource('larm-pin-source')) {", "{", HOOK],
  ["effekt 1 körs innan kartan är redo", "if (!map || !mapLibreReady) return;\n    try {\n      if (!map.hasImage", "if (!map) return;\n    try {\n      if (!map.hasImage", HOOK],
  ["fel i uppsättningen kastas vidare", "catch (e) { console.error('[Larm-pin] setup-fel:', e); }", "catch (e) { throw e; }", HOOK],
  // tryck → popup
  ["ritning av urvalsyta stoppar inte popupen", GUARD, utan("skotningDrawingRef"), HOOK],
  ["områdesritning stoppar inte popupen", GUARD, utan("omradeRitningRef"), HOOK],
  ["hörnredigering stoppar inte popupen", GUARD, utan("hornEditActiveRef"), HOOK],
  ["figur stoppar inte popupen", GUARD, utan("korvyFigurAktivRef"), HOOK],
  ["vald symbol stoppar inte popupen", GUARD, utan("selectedSymbolRef"), HOOK],
  ["öppen plusdocka stoppar inte popupen", GUARD, utan("plusRadOppenRef"), HOOK],
  ["flytt av larmplatsen stoppar inte popupen", "if (larmPlacering) return; // mitt i en flytt", "// mitt i en flytt", HOOK],
  ["trycket märks inte som feature-tryck", "      featureClickedRef.current = true;\n", "", HOOK],
  ["raderingsfrågan nollas inte", "      setLarmConfirmDelete(false);\n", "", HOOK],
  ["popupen öppnas inte", "setLarmPopupOpen(true);", "setLarmPopupOpen(false);", HOOK],
  ["pekaren blir ingen hand", "map.getCanvas().style.cursor = 'pointer';", "map.getCanvas().style.cursor = '';", HOOK],
  ["klicklyssnaren städas inte", "      map.off('click', 'larm-pin-hit', onLarmClick);\n", "", HOOK],
  ["lyssnaren byts inte när flytten börjar", "}, [mapLibreReady, larmPlacering]);", "}, [mapLibreReady]);", HOOK],
  // positioner
  ["alla larmplatser kan tryckas", "properties: { objektets: p.objektets }", "properties: { objektets: true }", HOOK],
  ["koordinaterna är i fel ordning", "coordinates: [p.lng, p.lat]", "coordinates: [p.lat, p.lng]", HOOK],
  ["positionerna skrivs inte om vid nya larmplatser", "}, [larmPunkterAlla, mapLibreReady]);", "}, [mapLibreReady]);", HOOK],
  ["positionerna skrivs innan kartan är redo", "if (!map || !mapLibreReady) return;\n    const src: any", "if (!map) return;\n    const src: any", HOOK],
  ["effekt 3 hamnar före effekt 2", "  // === Larmkoordinat-pin: uppdatera position när koordinaten ändras (tom = ingen pin) ===", "  // === Larmkoordinat-pin: uppdatera position när koordinaten ändras (tom = ingen pin) ===\n  useEffect(() => {}, []);", HOOK],
  // sidan
  ["sidan anropar inte useLarmPin", "  useLarmPin({\n    mapInstanceRef, mapLibreReady, larmPlacering, larmPunkterAlla,\n    skotningDrawingRef, omradeRitningRef, hornEditActiveRef, korvyFigurAktivRef, selectedSymbolRef, plusRadOppenRef, featureClickedRef,\n    setLarmConfirmDelete, setLarmPopupOpen,\n  });\n", "", SIDA],
  ["sidan anropar useLarmPin två gånger", "  // === Skotning polygon-ritning (canvas overlay", "  useLarmPin({ mapInstanceRef, mapLibreReady, larmPlacering, larmPunkterAlla, skotningDrawingRef, omradeRitningRef, hornEditActiveRef, korvyFigurAktivRef, selectedSymbolRef, plusRadOppenRef, featureClickedRef, setLarmConfirmDelete, setLarmPopupOpen });\n  // === Skotning polygon-ritning (canvas overlay", SIDA],
  ["sidan lägger tillbaka positionseffekten", "  // === Skotning polygon-ritning (canvas overlay", "  useEffect(() => { const s: any = mapInstanceRef.current?.getSource('larm-pin-source'); s?.setData({}); }, [larmPunkterAlla]);\n  // === Skotning polygon-ritning (canvas overlay", SIDA],
  ["sidan skickar fel popup-sättare", "    setLarmConfirmDelete, setLarmPopupOpen,\n  });", "    setLarmConfirmDelete, setLarmConfirmDelete,\n  });", SIDA],
];

kor({ filer: [HOOK, SIDA], tester: TESTER, standardFil: HOOK, mutationer: M });
