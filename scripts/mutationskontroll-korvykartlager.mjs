// Mutationskontroll för körvyns kartlager (steg 3E-1, lib/hooks/useKorvyKartlager.ts): varje beteende ska bli RÖTT när EN sak ändras. Motorn: scripts/mutationsmotor.mjs.
//
// Kör:  node scripts/mutationskontroll-korvykartlager.mjs   (EN tung körning åt gången: inte tillsammans med tsc/build/dev-server)
import { kor } from "./mutationsmotor.mjs";

const HOOK = "lib/hooks/useKorvyKartlager.ts";
const TESTER = ["lib/hooks/useKorvyKartlager.test.tsx"];

// Utelämnad med flit: "andras spår får fel art" — kartSpar(art, …) ignorerar `art` idag (_art), så mutanten är likvärdig och kan inte dödas.
const M = [
  ["icon-size boostas aldrig i körvy", "korvyActive ? korvyBoostedSize : baseSize);\n      if (map.getLayer(TECKEN_HORN_LAGER))", "baseSize);\n      if (map.getLayer(TECKEN_HORN_LAGER))", HOOK],
  ["whitelisten sparar visibility vid varje körning (ingen guard)", "if (!korvyPrevVisRef.current) {", "if (true) {", HOOK],
  ["restore tar inte tillbaka visibility", "try { if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', vis); } catch {}\n      }\n      // Återställ zone-fill", "}\n      // Återställ zone-fill", HOOK],
  ["övrig WMS lämnas synlig i körvy", "try { map.setLayoutProperty(l.id, 'visibility', 'none'); } catch {}\n          continue;", "continue;", HOOK],
  ["det kurerade skyddet släcks av whitelisten", "if (KORVY_SKYDDSLAGER.has(overlayId)) continue;", "if (false) continue;", HOOK],
  ["fastighetsgränsen rörs av whitelisten", "if (l.id.startsWith('trakt-ragang-') || l.id.startsWith('wms-layer-fastighetsgranser')) continue;\n        // wms-layer-*", "// wms-layer-*", HOOK],
  ["skotarkörvy döljer inte gallringszonen", "for (const id of ['zone-outline-gallring', 'zone-outline-gallring-lov']) {\n          try { if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'none'); } catch {}\n        }", "", HOOK],
  ["gallringsfyllningen återställs inte", "['==', ['get', 'zoneType'], 'gallring'], 0.75, 0.2]", "['==', ['get', 'zoneType'], 'gallring'], 0, 0.2]", HOOK],
  ["lagerticken ökas inte", "setLagerTick((t) => t + 1);", "", HOOK],
  ["skyddsdefern väntar inte 500 ms", "}, 500);\n    return () => clearTimeout(t);", "}, 0);\n    return () => clearTimeout(t);", HOOK],
  ["skyddsdefern städar inte timern", "return () => clearTimeout(t);", "return () => {};", HOOK],
  ["skyddsdefern läser inte refen", "tillampaSkyddslager(map, skyddSlacktaRef.current);", "tillampaSkyddslager(map, new Set());", HOOK],
  ["körvy-WMS tvingas inte av utanför körvy", "if (korvyActive) return; // körvy-läge hanterar dem själv via whitelist", "return;", HOOK],
  ["planspår visas i körvy", "const visa = !korvyActive && !!valtObjekt?.id", "const visa = !!valtObjekt?.id", HOOK],
  ["planspår kräver inget objekt", "const visa = !korvyActive && !!valtObjekt?.id && planSparPa(overlays, roll);", "const visa = !korvyActive && planSparPa(overlays, roll);", HOOK],
  ["mittlinjen kräver bara ett spår", "planSparPa(overlays, 'skordare') && planSparPa(overlays, 'skotare');\n    try", "planSparPa(overlays, 'skordare');\n    try", HOOK],
  ["mittlinjens bredd sätts inte", "satt(`${namn}-mitt`, 'line-width', mittBredd(korspTjEff));", "", HOOK],
  ["spårtoggle: mitt-spåret ignorerar körvy", "const mitt = (overlays.mittSpar && korvyActive) ? 'visible' : 'none';", "const mitt = overlays.mittSpar ? 'visible' : 'none';", HOOK],
  ["spårtoggle: mittlinjen kräver inte båda", "mitt === 'visible' && andras === 'visible' ? 'visible' : 'none'", "mitt === 'visible' || andras === 'visible' ? 'visible' : 'none'", HOOK],
  ["skenet flyttas inte under väglagret", "map.moveLayer(BASVAG_SKEN_ID, forsta);", "", HOOK],
  ["maskinens gamla delar tänds", "for (const id of ['gps-cone-fill', 'maskin-halo', 'maskin-ring']) { try { if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'none'); } catch {} }", "", HOOK],
  ["markers-layer ligger inte rakt (viewport)", "const align = 'viewport';", "const align = 'map';", HOOK],
  ["terrängens exaggeration ändras", "exaggeration: 1.0", "exaggeration: 1.8", HOOK],
  ["maxPitch ändras", "(map as any).setMaxPitch(60);", "(map as any).setMaxPitch(85);", HOOK],
  ["körvy-labels visas utanför körvy", "map.setLayoutProperty('markers-korvy-label', 'visibility', korvyActive ? 'visible' : 'none');", "map.setLayoutProperty('markers-korvy-label', 'visibility', 'visible');", HOOK],
  ["linjeemfasen följer inte körvy", "map.setLayoutProperty('lines-korvy-emphasis', 'visibility', korvyActive ? 'visible' : 'none');", "map.setLayoutProperty('lines-korvy-emphasis', 'visibility', 'none');", HOOK],
];

kor({ filer: [HOOK], tester: TESTER, standardFil: HOOK, mutationer: M });
