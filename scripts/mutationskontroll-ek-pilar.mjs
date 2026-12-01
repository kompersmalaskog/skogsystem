// Mutationskontroll för planerarens pilar i egenkontrollens rundvy (2026-12-01, Martin: "allt ska vara med från vida och våra egna").
// Varje regel ska bli RÖD när EN sak ändras tillbaka. Motorn: scripts/mutationsmotor.mjs.
//
// Kör:  node scripts/mutationskontroll-ek-pilar.mjs   (EN tung körning åt gången: inte tillsammans med tsc/build/dev-server)
import { kor } from "./mutationsmotor.mjs";

const PILAR = "lib/egenkontrollPilar.ts";
const KARTA = "app/egenkontroll/RundKarta.tsx";

const TESTER = [
  "lib/egenkontrollPilar.test.ts",
  "lib/egenkontrollPilar.hytt.test.ts",
];

const M = [
  // ── urvalet: vilka pilar som hittas ──
  ["fällträden plockas inte ut (de ritas inte alls)", "    if (arFallTrad(m)) {", "    if (false && arFallTrad(m)) {", PILAR],
  ["kör-upp-pilarna plockas inte ut — Bondeskogs sex faller bort igen", "    if (arKorUpp(m)) {", "    if (false && arKorUpp(m)) {", PILAR],
  ["en pil utan koordinater ritas ändå (på gissad plats)", "      const t = tradPosUr(m, svgToLatLon);\n      if (t) trad.push(t);", "      const t = tradPosUr(m, svgToLatLon) ?? { id: String(m.id), stubbe: { lat: 0, lon: 0 }, vinkel: 0 };\n      trad.push(t);", PILAR],
  ["en kör-upp-pil utan båda ändarna ritas ändå", "      const k = korUppUr(m);\n      if (k) korUpp.push(k);", "      const k = korUppUr(m) ?? { id: String(m.id), start: { lat: 0, lon: 0 }, slut: { lat: 0, lon: 0 }, skal: 'inget', vagId: null };\n      korUpp.push(k);", PILAR],
  ["origot används inte: ett fällträd med bara x/y hamnar på 0,0", "tradPosUr(m, svgToLatLon)", "tradPosUr(m, () => ({ lat: 0, lon: 0 }))", PILAR],
  ["rollerna byter plats i källorna", "return { trad: tradData(p.trad), korUpp: korUppData(p.korUpp, null) };", "return { trad: tradData(p.korUpp as any), korUpp: korUppData(p.trad as any, null) };", PILAR],

  // ── styrkan: besiktaren ser ALLA pilar ──
  ["pilarna tonas ned efter avståndet till en maskin (som i hytten)", "korUppData(p.korUpp, null)", "korUppData(p.korUpp, { lat: 0, lon: 0 })", PILAR],

  // ── lagren ──
  ["den osynliga 36 px-träffytan läggs till igen (ett lager till att rita, inget att trycka på)", "...korUppLager().filter((l) => l.id !== KORUPP_TRAFF_LAGER)", "...korUppLager()", PILAR],
  ["fällträdets lager saknas (trädet ritas inte)", "return [...korUppLager().filter((l) => l.id !== KORUPP_TRAFF_LAGER), ...tradLager()];", "return [...korUppLager().filter((l) => l.id !== KORUPP_TRAFF_LAGER)];", PILAR],
  ["kör-upp-lagren saknas (pilarna ritas inte)", "return [...korUppLager().filter((l) => l.id !== KORUPP_TRAFF_LAGER), ...tradLager()];", "return [...tradLager()];", PILAR],
  ["en egen källa i stället för den delade (setData i rundvyn träffar inget)", "export { TRAD_KALLA as PIL_TRAD_KALLA, KORUPP_KALLA as PIL_KORUPP_KALLA };", "export const PIL_TRAD_KALLA = 'ek-trad'; export const PIL_KORUPP_KALLA = 'ek-korupp';", PILAR],

  // ── bilderna ──
  ["pilspetsens bild saknas i listan (spetsarna ritas aldrig)", "  { namn: KORUPP_SPETS_BILD, rita: () => ritaSpetsBild(), pixelRatio: KORUPP_SPETS_MATT.pixelRatio },\n", "", PILAR],
  ["trädets bild saknas i listan (trädet ritas aldrig)", "  { namn: TRAD_BILD, rita: () => ritaTradBild(false), pixelRatio: TRAD_BILD_MATT.pixelRatio },\n", "", PILAR],

  // ── inkopplingen i rundvyn ──
  ["pilarna byggs utan origo (allt hamnar fel)", "    if (!origo) return { trad: TOM, korUpp: TOM };\n    const svg = (x: number, y: number) => { const [lon, lat] = svgTillGeoJson(x, y, origo); return { lat, lon }; };", "    if (!origo) return { trad: TOM, korUpp: TOM };\n    const svg = (x: number, y: number) => ({ lat: y, lon: x });", KARTA],
  ["lagren läggs ÖVER kontrollpunkternas nummer (en pil döljer punkten)", "for (const spec of pilLager()) laggTillLager(map, spec, 'ek-p-nummer');", "for (const spec of pilLager()) laggTillLager(map, spec);", KARTA],
  ["källorna uppdateras inte när markeringarna ändras", "    map.getSource(PIL_KORUPP_KALLA)?.setData(pilGeo.korUpp);\n    map.getSource(PIL_TRAD_KALLA)?.setData(pilGeo.trad);\n", "", KARTA],
  ["pilGeo står inte i effektens beroenden (pilarna fryser vid mount)", "}, [punktGeo, nummerGeo, kontextGeo, pilGeo,", "}, [punktGeo, nummerGeo, kontextGeo,", KARTA],
  ["bilderna registreras EFTER lagren (symbollagret ritar ingenting)", "        for (const b of PIL_BILDER) {\n          if (map.hasImage(b.namn)) continue;\n          const bild = canvasToMapLibreImage(b.rita());\n          if (bild) map.addImage(b.namn, bild, { pixelRatio: b.pixelRatio });\n        }\n        map.addSource(PIL_KORUPP_KALLA, { type: 'geojson', data: pilGeo.korUpp });\n        map.addSource(PIL_TRAD_KALLA, { type: 'geojson', data: pilGeo.trad });\n        for (const spec of pilLager()) laggTillLager(map, spec, 'ek-p-nummer');", "        map.addSource(PIL_KORUPP_KALLA, { type: 'geojson', data: pilGeo.korUpp });\n        map.addSource(PIL_TRAD_KALLA, { type: 'geojson', data: pilGeo.trad });\n        for (const spec of pilLager()) laggTillLager(map, spec, 'ek-p-nummer');\n        for (const b of PIL_BILDER) {\n          if (map.hasImage(b.namn)) continue;\n          const bild = canvasToMapLibreImage(b.rita());\n          if (bild) map.addImage(b.namn, bild, { pixelRatio: b.pixelRatio });\n        }", KARTA],
];

kor({ filer: [PILAR, KARTA], tester: TESTER, standardFil: PILAR, mutationer: M });
