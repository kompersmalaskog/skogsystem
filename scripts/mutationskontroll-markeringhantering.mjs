// Mutationskontroll för markeringshanteringen och symbolplaceringen (steg 4K-1, lib/hooks/useMarkeringHantering.ts): varje beteende ska bli RÖTT när EN sak ändras.
// Motorn: scripts/mutationsmotor.mjs.
//
// Kör:  node scripts/mutationskontroll-markeringhantering.mjs   (EN tung körning åt gången: inte tillsammans med tsc/build/dev-server)
import { kor } from "./mutationsmotor.mjs";

const HOOK = "lib/hooks/useMarkeringHantering.ts";
const SIDA = "components/planering/PlannerKarna.tsx";
const TESTER = ["lib/hooks/useMarkeringHantering.test.tsx", "lib/hooks/markeringHantering.vakter.test.ts", "lib/markeringSkydd.vakter.test.ts", "lib/kartkommentar.radera.test.ts", "lib/markeringSynk.vakter.test.ts", "lib/klarMedTrakten.vakter.test.ts"];

const M = [
  // historik
  ["historiken sparar fler än 20 steg", "prev.slice(-20)", "prev.slice(-200)", HOOK],
  ["Ångra-raden visas inte", "setShowUndo(true);", "", HOOK],
  ["Ångra-raden göms inte efter 5 s", "efter 5 sek\n    if (undoTimeoutRef.current) clearTimeout(undoTimeoutRef.current);\n    undoTimeoutRef.current = setTimeout(() => setShowUndo(false), 5000);", "efter 5 sek\n    if (undoTimeoutRef.current) clearTimeout(undoTimeoutRef.current);\n    undoTimeoutRef.current = setTimeout(() => {}, 5000);", HOOK],
  // radera
  ["radera frågar aldrig om kommentaren", "if (rader.length === 0) { utfor(); return; }", "utfor(); return;", HOOK],
  ["radera frågar även utan kommentar", "if (rader.length === 0) { utfor(); return; }", "if (false) { utfor(); return; }", HOOK],
  ["frågan saknar objekt men räknar kommentarer", "const rader = valtObjekt ? kommentarerForRadering(", "const rader = true ? kommentarerForRadering(", HOOK],
  ["raderingen tar inte bort ur listan", "setMarkers(prev => prev.filter(m => m.id !== id));\n    setMarkerMenuOpen(null);", "setMarkerMenuOpen(null);", HOOK],
  ["raderingen lägger inte graven (databasen)", "    setMarkerMenuOpen(null);\n    deleteMarkerFromDb(id);\n    // Eget", "    setMarkerMenuOpen(null);\n    // Eget", HOOK],
  ["raderingen sparar ingen historik", "const marker = markers.find((m: any) => m.id === id);\n    saveToHistory([...markers]);", "const marker = markers.find((m: any) => m.id === id);", HOOK],
  ["menyn stängs inte vid radering", "setMarkerMenuOpen(null);\n    deleteMarkerFromDb(id);", "deleteMarkerFromDb(id);", HOOK],
  ["Ångra-raden visas för ett område", "if (marker && marker.isLine && marker.lineType === 'boundary') raderaYtaData('omrade:' + id);\n    else visaBorttagen(marker);", "if (marker && marker.isLine && marker.lineType === 'boundary') raderaYtaData('omrade:' + id);\n    visaBorttagen(marker);", HOOK],
  ["ett område städar inte sin yt-data", "raderaYtaData('omrade:' + id);\n    else visaBorttagen", "{}\n    else visaBorttagen", HOOK],
  ["områdets nyckel är en markeringsnyckel", "marker.lineType === 'boundary' ? `omrade:${marker.id}`", "marker.lineType === 'boundary' ? markerNyckel(marker.id)", HOOK],
  // radera med kommentar
  ["kommentarerna raderas direkt i stället för efter Ångra-tiden", "kommentarStadRef.current.set(f.markerId, setTimeout(stada, BORTTAGEN_MS + 700));", "stada();", HOOK],
  ["kommentarerna raderas aldrig", "for (const id of ider) kkRef.current.radera(id);", "", HOOK],
  ["äldre kommentarer (utan rad) försöker raderas", "f.rader.filter((r) => !r.aldre).map", "f.rader.map", HOOK],
  ["ett område väntar på Ångra-tiden", "if (f.omrade) { stada(); return; }", "", HOOK],
  ["Radera ändå raderar inte symbolen", "    f.utfor();\n    const ider", "    const ider", HOOK],
  ["frågan stängs inte efter svar", "const f = raderaKommentarFraga; setRaderaKommentarFraga(null);\n    if (!f) return;", "const f = raderaKommentarFraga;\n    if (!f) return;", HOOK],
  // flytta
  ["Flytta parkerar ingen kommentar", "parkeradKommentarRef.current = { fran: f.nyckel,", "parkeradKommentarRef.current = null; void { fran: f.nyckel,", HOOK],
  ["Flytta tar även markeringar från en annan skärm", "&& !m.andradAv &&", "&&", HOOK],
  ["Flytta tar även äldre markeringar", "Number(m.id) >= p.tid &&", "", HOOK],
  ["Flytta tar en markering som redan fanns", "!p.sedda.has(String(m.id)) &&", "", HOOK],
  ["Flytta gäller även efter objektbyte", "String(valtObjekt.id) !== p.objektId) { parkeradKommentarRef.current = null; return; }", "String(valtObjekt.id) !== p.objektId) { return; }", HOOK],
  ["flytten skickar inte kön först", "try { await skickaVantandeForst(8000); } catch { /* kön försöker igen själv */ }", "", HOOK],
  ["parkeringen släpps inte efter flytten", "if (!ny) return;\n    parkeradKommentarRef.current = null;", "if (!ny) return;", HOOK],
  ["städningen avbryts inte vid avmontering", "useEffect(() => () => { for (const t of kommentarStadRef.current.values()) clearTimeout(t); }, []);", "", HOOK],
  // Ångra borttagen
  ["Ångra-raden försvinner inte efter BORTTAGEN_MS", "setBorttagenKvitto(null); borttagenTimerRef.current = null; }, BORTTAGEN_MS)", "setBorttagenKvitto(null); borttagenTimerRef.current = null; }, BORTTAGEN_MS * 100)", HOOK],
  ["ett nytt borttag behåller gamla timern", "if (borttagenTimerRef.current) clearTimeout(borttagenTimerRef.current);\n    setBorttagenKvitto({", "setBorttagenKvitto({", HOOK],
  ["Ångra lägger inte tillbaka symbolen", "setMarkers((prev: any[]) => aterstallMarkering(prev, b.marker));", "", HOOK],
  ["Ångra avbryter inte kommentarstädningen", "if (stad) { clearTimeout(stad); kommentarStadRef.current.delete(stadId); }", "", HOOK],
  ["Ångra avbryter inte en parkerad flytt", "if (parkeradKommentarRef.current?.fran === nyckelFor(b.marker)) parkeradKommentarRef.current = null;", "", HOOK],
  ["Ångra rensar inte raden", "setBorttagenKvitto(null);\n    if (!b) return;", "if (!b) return;", HOOK],
  // justerade delar
  ["Radera alla tar bara en del", "alla ? (markers as any[]).filter((m: any) => m.isLine && m.lineType === 'boundary' && m.fromVidaTd)", "alla ? (markers as any[]).filter((m: any) => String(m.id) === String(id))", HOOK],
  ["justerade delar städar inte yt-data", "{ deleteMarkerFromDb(m.id); raderaYtaData('omrade:' + m.id); }", "{ deleteMarkerFromDb(m.id); }", HOOK],
  ["justerade delar stänger inte traktkortet", "    stangTraktKort();\n  };", "  };", HOOK],
  ["grannen följer inte med Vidas original", "if (!alla) {\n      const borta", "if (false) {\n      const borta", HOOK],
  ["justerade delar sparar ingen historik", "    saveToHistory([...markers]);\n    setMarkers((prev: any[]) => prev.filter((m: any) => !ider.has", "    setMarkers((prev: any[]) => prev.filter((m: any) => !ider.has", HOOK],
  // föräldralösa
  ["föräldralösa visas för alla", "if (!isAdminRiktig || !valtObjekt?.id", "if (!valtObjekt?.id", HOOK],
  ["föräldralösa räknas före serverläsning", "|| markersUppdateradAt == null) return [];", ") return [];", HOOK],
  ["föräldralösa räknar väntande kommentarer", "r.objekt_id === oid && !r.vantar", "r.objekt_id === oid", HOOK],
  ["Återställ dubblerar en markering som finns", "(prev.some((x: any) => String(x.id) === grupp.markerId) ? prev : [...prev, m])", "([...prev, m])", HOOK],
  ["Ta bort föräldralösa tar bara första kommentaren", "for (const k of grupp.kommentarer) kkRef.current.radera(k.id);", "if (grupp.kommentarer[0]) kkRef.current.radera(grupp.kommentarer[0].id);", HOOK],
  ["loggen läses utan att listan är öppen", "if (!foraldralosOppen || !valtObjekt?.id || !foraldralosIds) return;", "if (!valtObjekt?.id || !foraldralosIds) return;", HOOK],
  ["loggfel visas som tomt", "setForaldralosLogg('fel'); });\n    return", "setForaldralosLogg(null); });\n    return", HOOK],
  // placering
  ["dubbeltrycksskyddet saknas", "if (dubblett) {", "if (false) {", HOOK],
  ["dubbeltryck jämförs inte mot det som nyss sattes", "[...(markersRef.current as any[]), ...senastSattRef.current]", "[...(markersRef.current as any[])]", HOOK],
  ["dubbeltryck loggas inte", "loggaHamtning('markering:dubbeltryck', 0,", "void (0,", HOOK],
  ["dubbeltryck ger inget kvitto med Ångra", "visaKvitto(kvittoRubrik(symbolNamn(typ)), 'ok', Number(dubblett.id));   // samma", "{}   // samma", HOOK],
  // Utelämnad med skäl (likvärdig): "senast satt rensas aldrig" — finnDubblett jämför på id-tiden och räknar bara träffar inom 3 s, så en post äldre än 10 s kan aldrig matcha; rensningen sparar bara minne.
  ["symbolen placeras vid fel x/y", "nySymbolUtsattning(typ, id, x, y)", "nySymbolUtsattning(typ, id, y, x)", HOOK],
  ["körvyn sparar historik", "if (!korvyActive) saveToHistory([...markers]);", "saveToHistory([...markers]);", HOOK],
  ["egna markörer registreras inte", "korvyEgnaMarkorRef.current.add(String(id));", "", HOOK],
  ["avlägg startar ingen vägkontroll", "if (typ === 'landing') startaAvlaggVagkontroll(id, lat, lon);", "", HOOK],
  ["ved sparas inte i Klar med trakten", "void klarHook.spara({ ved: { ...klarFalt.ved, plats: 'karta', lat, lng: lon, markeringId: String(id) } });", "", HOOK],
  ["ved öppnar inte Klar med trakten", "setInfoStartVy('klar');\n      setTraktOversiktOpen(true);\n    }\n    if (!korvyActive", "setTraktOversiktOpen(true);\n    }\n    if (!korvyActive", HOOK],
  ["antalsfrågan kommer i körvyn", "if (!korvyActive && m.antal !== undefined) setAntalPrompt", "if (m.antal !== undefined) setAntalPrompt", HOOK],
  ["hänglåskoden frågas i maskinen", "if (objektListaVal && typ === GRIND_TYP) setKodPrompt", "if (typ === GRIND_TYP) setKodPrompt", HOOK],
  ["ved hamnar bland senast använda", "if (typ !== 'firewood') setRecentSymbols", "setRecentSymbols", HOOK],
  ["odlingsröse släpper läget", "if (arAlltidPrick(typ)) setRoseSatta((r) => [...r, id]);\n    else setSelectedSymbol(null);", "setSelectedSymbol(null);", HOOK],
  ["vanlig symbol behåller läget", "if (arAlltidPrick(typ)) setRoseSatta((r) => [...r, id]);\n    else setSelectedSymbol(null);", "if (arAlltidPrick(typ)) setRoseSatta((r) => [...r, id]);", HOOK],
  ["avlägg tillbaka till Klar saknas", "if (typ === 'landing' && klarAterAvlagg) { setKlarAterAvlagg(false);", "if (false) { setKlarAterAvlagg(false);", HOOK],
  ["ved noteras som verktygssymbol", "if (typ !== 'firewood') noteraPlus(", "noteraPlus(", HOOK],
  ["osäker position syns inte i kvittot", "osakerM ? `${kvittoRubrik(symbolNamn(typ))} · osäker ±${osakerM} m` : kvittoRubrik(symbolNamn(typ))", "kvittoRubrik(symbolNamn(typ))", HOOK],
  ["kvitto även i planeringen för ved", "if (korvyActive || (klarGaller && typ !== 'firewood')) visaKvitto(osakerM", "if (korvyActive || klarGaller) visaKvitto(osakerM", HOOK],
  ["placeraSymbolRef pekar inte på funktionen", "placeraSymbolRef.current = placeraSymbol;", "", HOOK],
  ["rösena nollas inte när läget släpps", "if (!selectedSymbol || !arAlltidPrick(selectedSymbol)) setRoseSatta([]);", "", HOOK],
  ["ångra röse tar inte bort ur databasen", "setMarkers((prev: any[]) => angraMarkering(prev, id));\n    deleteMarkerFromDb(id);", "setMarkers((prev: any[]) => angraMarkering(prev, id));", HOOK],
  ["ångra röse tar bort alla", "setRoseSatta((r) => r.slice(0, -1));", "setRoseSatta([]);", HOOK],
  // sidan
  ["sidan flyttar tillbaka markeringshanteringen", "= useMarkeringHantering({", "= useMarkeringHanteringX({", SIDA],
  ["sidan flyttar tillbaka placeringen", "= useSymbolPlacering({", "= useSymbolPlaceringX({", SIDA],
];

kor({ filer: [HOOK, SIDA], tester: TESTER, standardFil: HOOK, mutationer: M });
