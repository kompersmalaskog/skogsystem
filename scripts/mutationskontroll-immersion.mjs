// Mutationskontroll för immersion-setupen (steg 4E, lib/karta/immersionLager.ts): varje beteende ska bli RÖTT när EN sak ändras. Motorn: scripts/mutationsmotor.mjs.
//
// Kör:  node scripts/mutationskontroll-immersion.mjs   (EN tung körning åt gången: inte tillsammans med tsc/build/dev-server)
import { kor } from "./mutationsmotor.mjs";

const LIB = "lib/karta/immersionLager.ts";
const SIDA = "components/planering/PlannerKarna.tsx";
const TESTER = ["lib/karta/immersionLager.test.ts", "lib/karta/immersion.vakter.test.ts", "lib/maskinPil.test.ts", "lib/korvyKartval.vakter.test.ts", "lib/sparRitning.vakter.test.ts", "lib/larm/fallning.test.ts"];

const M = [
  ["skuggningslagret flyttas inte ovanför osm-layer", "try { map.moveLayer('lm-skuggning-layer', 'osm-layer'); } catch {}", "", LIB],
  ["markfuktighetslagret flyttas inte ovanför osm-layer", "try { map.moveLayer('sks-markfuktighet-layer', 'osm-layer'); } catch {}", "", LIB],
  ["hillshade flyttas inte ovanför osm-layer", "try { map.moveLayer('hillshade-korvy', 'osm-layer'); } catch {}", "", LIB],
  ["bakgrunden flyttas inte under allt", "try { map.moveLayer('bg-korvy', allLayers[1].id); } catch {}", "", LIB],
  ["hillshade läggs även utan terräng-källa", "if (!map.getLayer('hillshade-korvy') && map.getSource('terrain-dem')) {", "if (!map.getLayer('hillshade-korvy')) {", LIB],
  ["basvägens sken läggs inte under väglagren", "map.addLayer(basvagSkenLager('lines-source'), forstaVagLagerId(map.getStyle().layers.map((l: any) => l.id)));", "map.addLayer(basvagSkenLager('lines-source'));", LIB],
  ["maskinpilens bilder läggs även när de finns", "if (map.hasImage(bild)) continue;", "", LIB],
  ["maskinpilen börjar synlig", "'icon-ignore-placement': true,\n            'visibility': 'none',", "'icon-ignore-placement': true,\n            'visibility': 'visible',", LIB],
  ["skuggningslagret börjar synligt", "paint: { 'raster-opacity': 0.85, 'raster-brightness-max': 0.6, 'raster-contrast': 0.2 },\n          layout: { 'visibility': 'none' },", "paint: { 'raster-opacity': 0.85, 'raster-brightness-max': 0.6, 'raster-contrast': 0.2 },\n          layout: { 'visibility': 'visible' },", LIB],
  ["körvyns bakgrund har fel färg", "paint: { 'background-color': KORVY_BAKGRUND },", "paint: { 'background-color': '#000000' },", LIB],
  ["planspår läggs bara för skördaren", "for (const roll of ['skordare', 'skotare'] as const) {\n      const src = `planspar-", "for (const roll of ['skordare'] as const) {\n      const src = `planspar-", LIB],
  ["historikens spår-lager saknas", "id: 'hyttspar-hist-line', type: 'line', source: 'hyttspar-hist-source',", "id: 'hyttspar-hist-linje', type: 'line', source: 'hyttspar-hist-source',", LIB],
  ["larmets ring-källa läggs inte", "try { map.addSource('larm-ring-source', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } }); } catch (e) { console.error('[Körvy] larm-ring-source:', e); }", "", LIB],
  ["produktionshögarnas prickar läggs inte", "laggTillHogPrickar(map);", "", LIB],
  ["pulslagren läggs inte", "for (const spec of pulsLagerSpecar()) {", "for (const spec of []) {", LIB],
  ["fällningslagren läggs inte", "for (const spec of fallningLagerSpecar()) {", "for (const spec of []) {", LIB],
  ["ett fel i ett lager kastas", "} catch (e) { console.error('[Körvy] gps-cone-fill:', e); }", "} catch (e) { throw e; }", LIB],
  // sidan
  ["sidan ropar inte funktionen", "    laggTillImmersionLager(map);\n    // Källorna", "    // Källorna", SIDA],
  ["sidan ritar inte om hyttspåret efteråt", "    setHyttsparBasVersion(v => v + 1);\n  }, [mapLibreReady]);\n\n  // PLANERINGSVYNS", "  }, [mapLibreReady]);\n\n  // PLANERINGSVYNS", SIDA],
  ["effekten körs vid varje rendering", "    setHyttsparBasVersion(v => v + 1);\n  }, [mapLibreReady]);\n\n  // PLANERINGSVYNS", "    setHyttsparBasVersion(v => v + 1);\n  });\n\n  // PLANERINGSVYNS", SIDA],
];

kor({ filer: [LIB, SIDA], tester: TESTER, standardFil: LIB, mutationer: M });
