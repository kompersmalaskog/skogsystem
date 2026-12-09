// Mutationskontroll för ritverktygens rena delar (uppdelningens steg 2B-5, 2026-12-08): varje skydd ska bli RÖTT när EN sak ändras. Motorn: scripts/mutationsmotor.mjs.
//
// Kör:  node scripts/mutationskontroll-ritning.mjs   (EN tung körning åt gången)
import { kor } from "./mutationsmotor.mjs";

const RIT = "lib/karta/ritning.ts";
const SIDA = "app/planering/page.tsx";

const TESTER = ["lib/karta/ritning.golden.test.tsx", "lib/karta/ritning.vakter.test.ts", "lib/gpsSparYta.test.ts", "lib/basvag.test.ts"];

const M = [
  // ── objektet som sparas ──
  ["färgen läggs på alla linjetyper, inte bara basväg", "...(lineType === 'mainRoad' && opt.farg ? { farg: opt.farg } : {}),", "...(opt.farg ? { farg: opt.farg } : {}),", RIT],
  ["GPS-spårade linjer märks inte gpsRecorded", "    isLine: true,\n    ...(opt.gpsRecorded ? { gpsRecorded: true } : {}),\n    ...(lineType", "    isLine: true,\n    ...(lineType", RIT],
  ["gallringens trädslag läggs på alla zoner", "...(zoneType === 'gallring' && opt.gallringTradslag ? { tradslag: opt.gallringTradslag } : {}),", "...(opt.gallringTradslag ? { tradslag: opt.gallringTradslag } : {}),", RIT],
  ["zonen tappar isZone", "    path,\n    isZone: true,", "    path,", RIT],
  ["pilen får fel startvinkel", "    rotation: 0,\n    angle: 0,\n    isArrow: true,", "    rotation: 0,\n    angle: 90,\n    isArrow: true,", RIT],
  ["pilens lng och lat byter plats", "    lng: ll.lon,\n    lat: ll.lat,", "    lng: ll.lat,\n    lat: ll.lon,", RIT],
  ["eget område tappar GPS-märket", "...(opt.gpsRecorded ? { gpsRecorded: true } : {}) };", " };", RIT],
  ["eget område sparas som linje", "return { id, isLine: true, lineType: 'boundary', nummer, path,", "return { id, isLine: true, lineType: 'nature', nummer, path,", RIT],

  // ── stängningsregeln ──
  ["fångradien ändras", "export const FANG_PX = 15;", "export const FANG_PX = 20;", RIT],
  ["tryck på exakt 15 px stänger", "return Math.sqrt(dx * dx + dy * dy) < FANG_PX;", "return Math.sqrt(dx * dx + dy * dy) <= FANG_PX;", RIT],
  ["avståndet räknas bara i x", "const dy = a.y - b.y;", "const dy = 0;", RIT],
  ["zon är inte längre alltid yta", "return isZoneMode || (isDrawMode", "return false || (isDrawMode", RIT],
  ["linje som yta kräver inte längre ritläge", "(isDrawMode && POLYGON_LINE_TYPES.has(drawType || ''))", "POLYGON_LINE_TYPES.has(drawType || '')", RIT],
  ["en linje sluts redan vid två punkter", "POLYGON_LINE_TYPES.has(drawType) && currentDrawCoords.length >= 3;", "POLYGON_LINE_TYPES.has(drawType) && currentDrawCoords.length >= 2;", RIT],
  ["en yta sparas redan vid två punkter", "if (currentDrawCoords.length > 2 && zoneType) {", "if (currentDrawCoords.length > 1 && zoneType) {", RIT],
  ["en linje sparas redan vid en punkt", "if (coords.length > 1 && drawType) {\n      saveToHistory([...markers]);", "if (coords.length > 0 && drawType) {\n      saveToHistory([...markers]);", RIT],
  ["linjen sparas utan att historiken (Ångra) får sitt steg", "saveToHistory([...markers]);\n      const svgPath = coords.map(([lng, lat]) => latLonToSvg(lat, lng));\n      const newLine", "const svgPath = coords.map(([lng, lat]) => latLonToSvg(lat, lng));\n      const newLine", RIT],
  ["x och y byter plats i den ritade linjen", "const svgPath = coords.map(([lng, lat]) => latLonToSvg(lat, lng));\n      const newLine", "const svgPath = coords.map(([lng, lat]) => latLonToSvg(lng, lat));\n      const newLine", RIT],
  ["zonläget nollställs aldrig efter avslut", "    setIsZoneMode(false);\n    setZoneType(null);\n    setGallringTradslag(null);\n    setIsDrawing(false);\n    setDrawPaused(false);\n  };\n\n  const finishLine = () => {", "    setZoneType(null);\n    setGallringTradslag(null);\n    setIsDrawing(false);\n    setDrawPaused(false);\n  };\n\n  const finishLine = () => {", RIT],

  // ── förhandsvisningen ──
  ["förhandsvisningen blir polygon redan vid två punkter", "const showAsPolygon = isPolygonType && currentDrawCoords.length >= 3;\n    const feature", "const showAsPolygon = isPolygonType && currentDrawCoords.length >= 2;\n    const feature", RIT],
  ["stängningslinjen ritas för linjer också", "if (closeSrc && isPolygonType && currentDrawCoords.length >= 2) {", "if (closeSrc && currentDrawCoords.length >= 2) {", RIT],
  ["hörnpunkterna tappar sitt index", "properties: { index: i },", "properties: {},", RIT],
  ["en enda punkt visas inte", "if (currentDrawCoords.length === 1) {", "if (currentDrawCoords.length === 7) {", RIT],
  ["stängningskällan töms aldrig", "    if (s3) s3.setData({ type: 'FeatureCollection', features: [] });", "", RIT],
  ["frihandsdraget visas som polygon för linjer", "const showAsPolygon = isPolygonType && coords.length >= 3;", "const showAsPolygon = coords.length >= 3;", RIT],

  // ── sidans koppling ──
  ["sidan ritar förhandsvisningen med fel yttyp", "uppdateraRitForhandsvisning(map, currentDrawCoords, arPolygonRitning(isZoneMode, isDrawMode, drawType));", "uppdateraRitForhandsvisning(map, currentDrawCoords, false);", SIDA],
  ["sidan stänger aldrig en frihandsyta mot första punkten", "if (narFirstaPunkten((c) => map.project(c as any), simplified[0], simplified[simplified.length - 1])) {", "if (false) {", SIDA],
  ["GPS-spårat område sparas utan GPS-märke", "nyGransOmrade(Date.now(), numreringRef.current.nastaGransNr, r.ring, { gpsRecorded: true })", "nyGransOmrade(Date.now(), numreringRef.current.nastaGransNr, r.ring)", SIDA],
  ["GPS-spårad yta sparas utan GPS-märke", "nyZon(Date.now(), zt, r.ring, { gpsRecorded: true })", "nyZon(Date.now(), zt, r.ring)", SIDA],
  ["pilen byggs med fel typ", "const newArrow = nyPil(Date.now(), arrowType, svgPos, arrowLL);", "const newArrow = nyPil(Date.now(), 'drivedirection', svgPos, arrowLL);", "lib/karta/ritKlick.ts"],
  ["GPS-spårad basväg sparas utan färg", "nyLinje(Date.now(), gpsLineType, [...gpsPathRef.current], { gpsRecorded: true, farg: gpsFargRef.current })", "nyLinje(Date.now(), gpsLineType, [...gpsPathRef.current], { gpsRecorded: true })", SIDA],
];

kor({ filer: [RIT, SIDA, "lib/karta/ritKlick.ts"], tester: TESTER, standardFil: RIT, mutationer: M });
