// Mutationskontroll för ritverktygens tryckhanterare (uppdelningens steg 2B-6a, 2026-12-08): varje skydd ska bli RÖTT när EN sak ändras. Motorn: scripts/mutationsmotor.mjs.
//
// Kör:  node scripts/mutationskontroll-ritklick.mjs   (EN tung körning åt gången)
import { kor } from "./mutationsmotor.mjs";

const KLICK = "lib/karta/ritKlick.ts";
const SIDA = "app/planering/page.tsx";

const TESTER = ["lib/karta/ritKlick.test.ts", "lib/karta/ritKlick.vakter.test.ts"];

const M = [
  // ── larmplats ──
  ["larmplatsen sparas med fel antal decimaler", "setInfoLarmLat(lat.toFixed(6));", "setInfoLarmLat(lat.toFixed(5));", KLICK],
  ["larmplatsens längd och bredd byter plats", "setInfoLarmLng(lng.toFixed(6));", "setInfoLarmLng(lat.toFixed(6));", KLICK],
  ["larmplatsen märks inte som egen", "setInfoLarmKalla('egen');", "setInfoLarmKalla('vida');", KLICK],
  ["larmplats-läget släpps aldrig", "setLarmPlacering(false);", "", KLICK],
  ["traktpanelen öppnas alltid efter flytt", "if (larmPlaceringFromRef.current === 'trakt') setTraktOpen(true);", "setTraktOpen(true);", KLICK],
  ["larmplatsen vibrerar inte", "if (navigator.vibrate) navigator.vibrate(30);", "", KLICK],
  ["larmplatsen går inte längre före symbolen", "if (larmPlacering) {\n      const { lat, lng } = e.lngLat;", "if (larmPlacering && !selectedSymbol) {\n      const { lat, lng } = e.lngLat;", KLICK],

  // ── symbol ──
  ["symbolen läggs ut även i ritläge", "if (!isDrawingMode && (selectedSymbol || (isArrowMode && arrowType))) {", "if ((selectedSymbol || (isArrowMode && arrowType))) {", KLICK],
  ["symbolen läggs på fel plats", "placeraSymbolRef.current?.(selectedSymbol, lngLat.lat, lngLat.lng);", "placeraSymbolRef.current?.(selectedSymbol, lngLat.lng, lngLat.lat);", KLICK],
  ["symbolen läggs inte ut", "placeraSymbolRef.current?.(selectedSymbol, lngLat.lat, lngLat.lng);\n        return;", "return;", KLICK],

  // ── pil ──
  ["tvåtrycks-pilar sätts även här", "if (isArrowMode && arrowType && tvaTryckTyper.includes(arrowType)) return;", "", KLICK],
  ["pilen sparar ingen historik (Ångra)", "saveToHistory([...markers]);\n        const arrowLL", "const arrowLL", KLICK],
  ["pilen byggs med fel typ", "const newArrow = nyPil(Date.now(), arrowType, svgPos, arrowLL);", "const newArrow = nyPil(Date.now(), 'drivedirection', svgPos, arrowLL);", KLICK],
  ["pilen läggs först i stället för sist", "setMarkers((prev: any[]) => [...prev, newArrow]);", "setMarkers((prev: any[]) => [newArrow, ...prev]);", KLICK],
  ["pilläget släpps inte efter pilen", "setIsArrowMode(false);\n        setArrowType(null);", "setArrowType(null);", KLICK],
  ["pilens typ nollställs inte", "setIsArrowMode(false);\n        setArrowType(null);", "setIsArrowMode(false);", KLICK],

  // ── tryck på tom karta ──
  ["menyn stängs trots att ett drag just avslutats", "if (!justEndedDrag.current && markerMenuOpen) {", "if (markerMenuOpen) {", KLICK],
  ["menyn stängs aldrig av ett tryck på tom karta", "setMarkerMenuOpen(null);", "", KLICK],
  ["tryck i ritläge stänger menyn", "if (!isDrawingMode) {\n      if (!justEndedDrag.current", "if (true) {\n      if (!justEndedDrag.current", KLICK],

  // ── sidans koppling ──
  ["sidan skickar inte längre de tvåtrycks-typerna", "tvaTryckTyper: [KORUPP_TYP, TRAD_TYP]", "tvaTryckTyper: []", SIDA],
  ["sidan märker inte tryckhanteraren för ritläget", "const onClick = tillatIRitlage(skapaRitKlick(", "const onClick = (skapaRitKlick(", SIDA],
];

kor({ filer: [KLICK, SIDA], tester: TESTER, standardFil: KLICK, mutationer: M });
