// Mutationskontroll för körspårens ritning (steg 4D, lib/hooks/useKorvySpar.ts): varje beteende ska bli RÖTT när EN sak ändras. Motorn: scripts/mutationsmotor.mjs.
//
// Kör:  node scripts/mutationskontroll-korvyspar.mjs   (EN tung körning åt gången: inte tillsammans med tsc/build/dev-server)
import { kor } from "./mutationsmotor.mjs";

const HOOK = "lib/hooks/useKorvySpar.ts";
const SIDA = "components/planering/PlannerKarna.tsx";
const TESTER = ["lib/hooks/useKorvySpar.test.tsx", "lib/hooks/korvySpar.vakter.test.ts", "lib/sparRitning.vakter.test.ts"];

const M = [
  // ritaKorvySpar
  ["skördare och skotare byter plats", "if (roll === 'skordare') {\n        egen = delaKlart(", "if (roll === 'skotare') {\n        egen = delaKlart(", HOOK],
  ["skotarens eget spår delas som klart", "egen = delaUtanfor(feat(liveLinjer), andrasL);", "egen = delaKlart(feat(liveLinjer, { band: 'skordare' }), andrasL);", HOOK],
  ["skördarens live-spår delas inte mot den andres", "egen = delaKlart(feat(liveLinjer, { band: 'skordare' }), andrasL);\n        histF", "egen = feat(liveLinjer, { band: 'skordare' });\n        histF", HOOK],
  ["den andres spår delas mot fel linjer", "andras = delaUtanfor(feat(andrasL), [...liveLinjer, ...hist]);", "andras = delaUtanfor(feat(andrasL), [...liveLinjer]);", HOOK],
  ["historiken delas aldrig mot den andres spår", "histF = memo(korvyHistKlartRef, hist, andrasL, () => delaKlart(feat(hist, { band: 'skordare' }), andrasL));", "histF = feat(hist, { band: 'skordare' });", HOOK],
  ["historikens delning räknas om varje gång", "if (ref.current && ref.current.a === a && ref.current.b === b) return ref.current.ut;", "", HOOK],
  ["historikens delning ignorerar den andres linjer", "if (ref.current && ref.current.a === a && ref.current.b === b) return ref.current.ut;", "if (ref.current && ref.current.a === a) return ref.current.ut;", HOOK],
  ["historikens delning ignorerar historiken", "if (ref.current && ref.current.a === a && ref.current.b === b) return ref.current.ut;", "if (ref.current && ref.current.b === b) return ref.current.ut;", HOOK],
  ["delningen minns inget", "const ut = fn(); ref.current = { a, b, ut }; return ut;", "const ut = fn(); return ut;", HOOK],
  ["live-spåret ritas från fel punkter", "korsparLinjer(hyttsparPointsRef.current as any)", "korsparLinjer([] as any)", HOOK],
  ["egen-källan skrivs inte", "satt('hyttspar-egen-source', egen); ", "", HOOK],
  ["historik-källan skrivs inte", " satt('hyttspar-hist-source', histF);", "", HOOK],
  ["andras-källan skrivs inte", " satt('hyttspar-andras-source', andras);", "", HOOK],
  ["andras-källan får egna linjer", "satt('hyttspar-andras-source', andras);", "satt('hyttspar-andras-source', egen);", HOOK],
  ["ett fel i ritningen kastas", "} catch (e) { console.error('[Hyttspår] ritning:', e); }", "} catch (e) { throw e; }", HOOK],
  ["utan karta ritas ändå", "const map = mapInstanceRef.current; if (!map) return;", "const map = mapInstanceRef.current as any;", HOOK],
  ["källa som saknas kastar", "const src = map.getSource(id) as any; if (src) src.setData(", "const src = map.getSource(id) as any; src.setData(", HOOK],
  ["ritningens tid noteras inte", "korvySparSenastRef.current = Date.now();\n    const map", "const map", HOOK],
  // uppdateraHyttsparLager
  ["ritningen räknas om vid varje fix", "const vanta = 3000 - (Date.now() - korvySparSenastRef.current);", "const vanta = 0;", HOOK],
  ["väntan är längre än 3 s", "const vanta = 3000 - (Date.now() - korvySparSenastRef.current);", "const vanta = 3000;", HOOK],
  ["flera väntande ritningar köas", "if (korvySparTimerRef.current) return;", "", HOOK],
  ["timern nollas inte", "korvySparTimerRef.current = setTimeout(() => { korvySparTimerRef.current = null; ritaKorvySpar(); }, vanta);", "korvySparTimerRef.current = setTimeout(() => { ritaKorvySpar(); }, vanta);", HOOK],
  ["väntan ritar aldrig", "korvySparTimerRef.current = setTimeout(() => { korvySparTimerRef.current = null; ritaKorvySpar(); }, vanta);", "korvySparTimerRef.current = setTimeout(() => { korvySparTimerRef.current = null; }, vanta);", HOOK],
  ["första anropet väntar", "if (vanta <= 0) { ritaKorvySpar(); return; }", "", HOOK],
  // useKorvySparBas: redo-effekten
  ["redo-effekten ritar utan redo karta", "if (!(korvyActive && mapLibreReady)) return;", "if (!korvyActive) return;", HOOK],
  ["redo-effekten ritar utanför körvyn", "if (!(korvyActive && mapLibreReady)) return;", "if (!mapLibreReady) return;", HOOK],
  ["redo-effekten ritar inte om vid ny bas-version", "}, [korvyActive, mapLibreReady, valtObjekt?.id, hyttsparBasVersion]);", "}, [korvyActive, mapLibreReady, valtObjekt?.id]);", HOOK],
  ["redo-effekten ritar inte om vid nytt objekt", "}, [korvyActive, mapLibreReady, valtObjekt?.id, hyttsparBasVersion]);", "}, [korvyActive, mapLibreReady, hyttsparBasVersion]);", HOOK],
  // historiken
  ["historiken töms inte när körvyn stängs", "if (!(korvyActive && valtObjekt?.id && hyttRoll)) { egetHistLinjerRef.current = []; return; }", "if (!(korvyActive && valtObjekt?.id && hyttRoll)) { return; }", HOOK],
  ["historiken läses utan roll", "if (!(korvyActive && valtObjekt?.id && hyttRoll)) {", "if (!(korvyActive && valtObjekt?.id)) {", HOOK],
  ["dagens egna rad ritas dubbelt", ".filter((r: any) => r.objekt_id !== objektId || r.datum !== idag)", ".filter((r: any) => true)", HOOK],
  ["GROT-jobbets virkesobjekt läses inte", "horTillId && roll === 'skordare' ? [objektId, horTillId] : [objektId]", "[objektId]", HOOK],
  ["virkesobjektet läses även av skotaren", "horTillId && roll === 'skordare' ? [objektId, horTillId] : [objektId]", "horTillId ? [objektId, horTillId] : [objektId]", HOOK],
  ["fel roll läses", ".eq('roll', roll);\n        if (avbruten) return;", ".eq('roll', roll === 'skordare' ? 'skotare' : 'skordare');\n        if (avbruten) return;", HOOK],
  ["historikens cache-nyckel saknar datum", "cachadeKorspar(`${r.objekt_id}|${roll}|${r.datum}`,", "cachadeKorspar(`${r.objekt_id}|${roll}`,", HOOK],
  ["bas-versionen bumpas inte", "setHyttsparBasVersion(v => v + 1);", "", HOOK],
  ["ett svar efter avmontering skrivs", "if (avbruten) return;\n        // Varje tidigare dag", "// Varje tidigare dag", HOOK],
  ["avmontering avbryter inte", "return () => { avbruten = true; };", "return () => { };", HOOK],
  ["fel i historiken kastas", "} catch (e) { console.error('[Hyttspår] eget-historik:', e); }", "} catch (e) { throw e; }", HOOK],
  // useAndrasSpar
  ["andras roll är samma roll", "const andrasRoll = hyttRoll === 'skordare' ? 'skotare' : hyttRoll === 'skotare' ? 'skordare' : null;", "const andrasRoll = hyttRoll === 'skordare' ? 'skordare' : hyttRoll === 'skotare' ? 'skotare' : null;", HOOK],
  ["andras spår läses utan objekt", "if (!objektId || !roll) return;", "if (!roll) return;", HOOK],
  ["ett läsfel går vidare", "if (error) { console.error('[Hyttspår] andras-hämtning:', error.message); return; }", "if (error) { console.error('[Hyttspår] andras-hämtning:', error.message); }", HOOK],
  ["virkesobjektets skördarspår läses inte", "if (horTillId && roll === 'skordare') {", "if (false && horTillId && roll === 'skordare') {", HOOK],
  ["virkesobjektets spår läses för fel roll", "if (horTillId && roll === 'skordare') {", "if (horTillId && roll === 'skotare') {", HOOK],
  ["lass-logikens features fylls även för skotare", "andrasFeaturesRef.current = roll === 'skordare' ? ritLinjer.map(", "andrasFeaturesRef.current = true ? ritLinjer.map(", HOOK],
  ["lass-logikens features fylls aldrig", "andrasFeaturesRef.current = roll === 'skordare' ? ritLinjer.map(", "andrasFeaturesRef.current = false ? ritLinjer.map(", HOOK],
  ["andras linjer sparas inte", "andrasLinjerRef.current = ritLinjer;", "", HOOK],
  ["andras spår ritas inte efter hämtning", "      ritaKorvySpar();\n      setAndrasSparTid(Date.now());", "      setAndrasSparTid(Date.now());", HOOK],
  ["andras spår töms inte när körvyn stängs", "andrasFeaturesRef.current = []; andrasLinjerRef.current = [];\n    try {", "try {", HOOK],
  ["andras källa töms inte när körvyn stängs", "if (src) src.setData({ type: 'FeatureCollection', features: [] }); } catch { /* */ }", "} catch { /* */ }", HOOK],
  ["andras spår laddas inte när körvyn öppnas", "if (korvyActive && valtObjekt?.id && andrasRoll) { hamtaAndrasSpar(); return; }", "if (false) { hamtaAndrasSpar(); return; }", HOOK],
  ["andras spår laddas inte om vid objektbyte", "}, [korvyActive, valtObjekt?.id, (valtObjekt as any)?.hor_till_objekt_id, hyttRoll]);\n  return { andrasRoll", "}, [korvyActive, (valtObjekt as any)?.hor_till_objekt_id, hyttRoll]);\n  return { andrasRoll", HOOK],
  // (Utelämnad med skäl: 'laddningsflaggan släpps inte' — andrasSparLaddar/andrasSparTid är state som hooken äger men aldrig returnerar och ingen läser;
  //  de flyttades ordagrant ur sidan, där de också var oanvända. Mutanten är ekvivalent: inget går att observera.)
  // sidan
  ["sidan flyttar tillbaka ritningen", "useKorvySparRitning({", "useKorvySparRitningX({", SIDA],
  ["sidan flyttar tillbaka redo-effekten", "useKorvySparBas({", "useKorvySparBasX({", SIDA],
  ["sidan flyttar tillbaka andras spår", "useAndrasSpar({", "useAndrasSparX({", SIDA],
];

kor({ filer: [HOOK, SIDA], tester: TESTER, standardFil: HOOK, mutationer: M });
