// Mutationskontroll för markerings-, linje- och zonsynken (steg 4F-4: lib/hooks/useKartSynk.ts + sidans anrop): varje beteende ska bli RÖTT när EN sak ändras.
// Motorn: scripts/mutationsmotor.mjs.
//
// Kör:  node scripts/mutationskontroll-kartsynk.mjs   (EN tung körning åt gången: inte tillsammans med tsc/build/dev-server/Chromium-riggar)
import { kor } from "./mutationsmotor.mjs";

const H = "lib/hooks/useKartSynk.ts";
const SIDA = "components/planering/PlannerKarna.tsx";
const TESTER = ["lib/hooks/useKartSynk.test.tsx", "lib/hooks/kartSynk.vakter.test.ts", "lib/gpsRender.vakter.test.ts"];

const M = [
  // useLinjeSynk
  ["inget origo tömmer inte linjekällan", "if (objektSaknarPosition) { src.setData({ type: 'FeatureCollection', features: [] }); (map.getSource('backvag-source')", "if (false) { src.setData({ type: 'FeatureCollection', features: [] }); (map.getSource('backvag-source')", H],
  ["linjer som redigeras ritas ändå", "&& !redigeraGransIdn.includes(String(m.id)))   // dölj gränserna som redigeras (ritas som preview i st.)", "&& true)   // dölj gränserna som redigeras (ritas som preview i st.)", H],
  ["förslagsfärgen på basvägen ignoreras", "...(m.lineType === 'mainRoad' && vagSpokeFarg.has(String(m.id)) ? { farg: vagSpokeFarg.get(String(m.id)) } : {}),", "", H],
  ["färgen gäller alla linjetyper", "...(m.lineType === 'mainRoad' && m.farg ? { farg: m.farg } : {})", "...(m.farg ? { farg: m.farg } : {})", H],
  ["risa-sträckan ritas aldrig", "if (m.lineType === 'mainRoad' && m.risaPath && m.risaPath.length >= 2) {", "if (false) {", H],
  ["nearby är alltid falskt", "const nearby = naraLinjer.has(String(m.id));", "const nearby = false;", H],
  ["nearby räknas även utanför körvyn", "korvyActive ? (gps.pos() as any) : null, redigeraGransIdn", "(gps.pos() as any), redigeraGransIdn", H],
  ["backvägens streck skrivs aldrig", "(map.getSource('backvag-source') as any)?.setData({ type: 'FeatureCollection', features: backvagFeatures });", "", H],
  ["en linje med en punkt ritas", "m.isLine && m.path && m.path.length > 1 && !redigeraGransIdn", "m.isLine && m.path && m.path.length > 0 && !redigeraGransIdn", H],
  ["linjerna skrivs inte om när nearby-svaret ändras", "}, [markers, mapLibreReady, mapCenter, visibleLines, korvyActive, linjerNaraNyckel, objektSaknarPosition, redigeraGransIdn, korVagar, vagSpokeFarg]);", "}, [markers, mapLibreReady, mapCenter, visibleLines, korvyActive, objektSaknarPosition, redigeraGransIdn, korVagar, vagSpokeFarg]);", H],
  ["linjerna ritas innan kartan är redo", "if (!map || !mapLibreReady) return;\n    try {\n      const src = map.getSource('lines-source') as any;", "if (!map) return;\n    try {\n      const src = map.getSource('lines-source') as any;", H],
  // useBasvagNumrering
  ["numreringen väntar inte på laddade markeringar", "if (!markersLoaded || !valtObjekt?.id) return;", "if (!valtObjekt?.id) return;", H],
  ["redan numrerade tas om", "const onumrerade = mainRoads.filter((m: any) => typeof m.nummer !== 'number');", "const onumrerade = mainRoads;", H],
  ["numren börjar om från 1", "const maxN = mainRoads.reduce((mx: number, m: any) => typeof m.nummer === 'number' ? Math.max(mx, m.nummer) : mx, 0);", "const maxN = 0;", H],
  ["numren delas ut efter fel ordning", "[...onumrerade].sort((a: any, b: any) => Number(a.id) - Number(b.id))", "[...onumrerade].sort((a: any, b: any) => Number(b.id) - Number(a.id))", H],
  ["numren sparas aldrig", "ordning.forEach((m: any) => saveMarkerToDb({ ...m, nummer: nya.get(String(m.id))! }));", "", H],
  ["en sen uppdatering skriver över ett nyare nummer", "return (n != null && typeof m.nummer !== 'number') ? { ...m, nummer: n } : m;", "return n != null ? { ...m, nummer: n } : m;", H],
  // useZonGransSynk
  ["zonernas polygon stängs inte", "if (f[0] !== l[0] || f[1] !== l[1]) coords.push(coords[0]);\n        }\n        const zt", "}\n        const zt", H],
  ["okänd zontyp får fel färg", "const farg = m.zoneType === 'gallring' ? gallringFarg(m.tradslag) : (zt?.color || '#3b82f6');", "const farg = m.zoneType === 'gallring' ? gallringFarg(m.tradslag) : (zt?.color || '#000000');", H],
  ["gallring färgas som övriga zoner", "const farg = m.zoneType === 'gallring' ? gallringFarg(m.tradslag) : (zt?.color || '#3b82f6');", "const farg = zt?.color || '#3b82f6';", H],
  ["zonen får siffra fast serien säger ensam", "nr: (objektNumrering.visaZonNummer && objektNumrering.zonNr.get(String(m.id))) || '',", "nr: objektNumrering.zonNr.get(String(m.id)) || '',", H],
  ["zoner med två punkter ritas", ".filter((m: any) => m.isZone && m.path && m.path.length > 2)", ".filter((m: any) => m.isZone && m.path && m.path.length > 1)", H],
  ["zonetiketterna skrivs aldrig", "(map.getSource('zones-etikett-source') as any)?.setData(zonEtikettPunkter(features));", "", H],
  ["inget origo tömmer inte zonerna", "if (objektSaknarPosition) { src.setData({ type: 'FeatureCollection', features: [] }); (map.getSource('zones-etikett-source')", "if (false) { src.setData({ type: 'FeatureCollection', features: [] }); (map.getSource('zones-etikett-source')", H],
  ["tappytan för en gräns under redigering ritas", ".filter((m: any) => m.isLine && m.lineType === 'boundary' && m.path && m.path.length > 2 && !redigeraGransIdn.includes(String(m.id)))", ".filter((m: any) => m.isLine && m.lineType === 'boundary' && m.path && m.path.length > 2)", H],
  ["gränsens ring stängs inte", "if (f[0] !== l[0] || f[1] !== l[1]) coords.push(coords[0]);   // slut ringen", "", H],
  ["inget origo tömmer inte gränserna", "if (objektSaknarPosition) { src.setData({ type: 'FeatureCollection', features: [] }); return; }\n      const features: any[] = [];\n      markers\n        .filter((m: any) => m.isLine && m.lineType === 'boundary'", "if (false) { src.setData({ type: 'FeatureCollection', features: [] }); return; }\n      const features: any[] = [];\n      markers\n        .filter((m: any) => m.isLine && m.lineType === 'boundary'", H],
  ["justerade traktdelar får ändå en siffra", "if (justeradeTraktdelar.has(d.partKey)) continue;", "", H],
  ["traktdelarnas siffror visas fast serien säger nej", "if (objektNumrering.visaBitNummer) {", "if (true) {", H],
  ["gränsernas siffror visas fast serien säger nej", "if (objektNumrering.visaGransNummer) {", "if (true) {", H],
  ["siffran för en gräns under redigering visas", "if (redigeraGransIdn.includes(String(m.id))) continue;   // dölj siffran för gränserna som redigeras", "", H],
  ["gränsens siffra hamnar inte på mitten", "const c = svgToLatLon(sx / m.path.length, sy / m.path.length);", "const c = svgToLatLon(sx, sy);", H],
  // useMarkorSynk
  ["markörerna tomma i stället för inget origo", "if (objektSaknarPosition) { src.setData({ type: 'FeatureCollection', features: [] }); return; } // inget origo → rita inte symboler", "if (false) { src.setData({ type: 'FeatureCollection', features: [] }); return; } // inget origo → rita inte symboler", H],
  ["körvyns position skickas även i planeringen", "korvyPos: korvyActive ? gps.pos() : null,", "korvyPos: gps.pos(),", H],
  ["markörerna följer inte GPS-fixarna", "useGpsEffekt(gps, mt('syncMarkers', syncMarkersToMapLibre),", "useEffect(mt('syncMarkers', syncMarkersToMapLibre),", H],
  ["markörerna skrivs inte om vid ny lista", "syncMarkersToMapLibre), [markers, mapLibreReady, mapCenter, korvyActive, vagSpokeSymboler,", "syncMarkersToMapLibre), [mapLibreReady, mapCenter, korvyActive, vagSpokeSymboler,", H],
  // usePilSynk
  ["fällträd ritas som vanliga pilar", "m.isArrow && !arFallTrad(m) && !arKorUpp(m)", "m.isArrow && !arKorUpp(m)", H],
  ["kör upp-pilar ritas som vanliga pilar", "m.isArrow && !arFallTrad(m) && !arKorUpp(m)", "m.isArrow && !arFallTrad(m)", H],
  ["pilar ritas fast lagret är av", "const arrows = visibleLayers.arrows ? markers.filter(", "const arrows = true ? markers.filter(", H],
  ["gamla pilar tappar sin riktning", "const vinkel = m.angle ?? m.rotation ?? 0;", "const vinkel = m.angle ?? 0;", H],
  ["geo-sparade pilar konverteras om", "const ll = (m.lng != null && m.lat != null) ? { lon: m.lng, lat: m.lat } : svgToLatLon(m.x, m.y);", "const ll = svgToLatLon(m.x, m.y);", H],
  // useTradKorUppSynk
  ["skotaren ser fällträd", "const lage = !korvyActive ? 'planering' : skotarKorvy ? 'skotare' : 'skordare';", "const lage = !korvyActive ? 'planering' : 'skordare';", H],
  ["kör upp-pilarna fylls inte i refen", "korUppPilarRef.current = pilar;", "", H],
  ["de ritade träden fylls inte i refen", "tradRitadeRef.current = tradFeatures;", "", H],
  ["den vita ringen visas även i körvyn", "{ valdId: lage === 'planering' && markerMenuOpen != null ? String(markerMenuOpen) : null }", "{ valdId: markerMenuOpen != null ? String(markerMenuOpen) : null }", H],
  ["förslaget (spökträden) ritas aldrig", "const tradFeatures = spoken ? [...ritade.features, ...spoken.features] : ritade.features;", "const tradFeatures = ritade.features;", H],
  ["kör upp-pilarna i planeringen får maskinens närhet", "ksrc.setData(korUppData(pilar, lage === 'planering' ? null : pos));", "ksrc.setData(korUppData(pilar, pos));", H],
  ["pilar av tömmer inte källorna", "if (objektSaknarPosition || !visibleLayers.arrows) { tsrc.setData(tom); ksrc.setData(tom); korUppPilarRef.current = []; return; }", "if (objektSaknarPosition) { tsrc.setData(tom); ksrc.setData(tom); korUppPilarRef.current = []; return; }", H],
  ["kör upp-listan nollas inte när pilar är av", "ksrc.setData(tom); korUppPilarRef.current = []; return; }", "ksrc.setData(tom); return; }", H],
  ["träd och kör upp följer inte GPS-fixarna", "useGpsEffekt(gps, () => {\n    const map = mapInstanceRef.current;\n    if (!map || !mapLibreReady) return;\n    const tsrc", "useEffect(() => {\n    const map = mapInstanceRef.current;\n    if (!map || !mapLibreReady) return;\n    const tsrc", H],
  // sidan
  ["sidan ropar inte linjesynken", "  useLinjeSynk({ mapInstanceRef,", "  ((_: any) => {})({ mapInstanceRef,", SIDA],
  ["sidan ropar inte numreringen", "  useBasvagNumrering({ markers,", "  ((_: any) => {})({ markers,", SIDA],
  ["sidan ropar inte zonsynken", "  useZonGransSynk({ mapInstanceRef,", "  ((_: any) => {})({ mapInstanceRef,", SIDA],
  ["sidan ropar inte markörsynken", "  useMarkorSynk({ mapInstanceRef,", "  ((_: any) => {})({ mapInstanceRef,", SIDA],
  ["sidan ropar inte pilsynken", "  usePilSynk({ mapInstanceRef,", "  ((_: any) => {})({ mapInstanceRef,", SIDA],
  ["sidan ropar inte träd- och kör upp-synken", "  useTradKorUppSynk({ mapInstanceRef,", "  ((_: any) => {})({ mapInstanceRef,", SIDA],
];

kor({ filer: [H, SIDA], tester: TESTER, standardFil: H, mutationer: M });
