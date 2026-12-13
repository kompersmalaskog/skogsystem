// Mutationskontroll för hyttspårets loggning + avverkad areal (steg 3E-4, lib/hooks/useHyttsparLogg.ts och useAvverkadAreal.ts): varje beteende ska bli RÖTT när EN sak ändras.
// Motorn: scripts/mutationsmotor.mjs.
//
// Kör:  node scripts/mutationskontroll-hyttspar-areal.mjs   (EN tung körning åt gången: inte tillsammans med tsc/build/dev-server)
import { kor } from "./mutationsmotor.mjs";

const L = "lib/hooks/useHyttsparLogg.ts";
const A = "lib/hooks/useAvverkadAreal.ts";
const TESTER = ["lib/hooks/useHyttsparLogg.test.tsx", "lib/hooks/useAvverkadAreal.test.tsx", "lib/hooks/hyttsparLogg.vakter.test.ts", "lib/hyttsparSpara.test.ts"];

// Fem mutanter överlever MEDVETET — alla är dubbla skydd/ekvivalenta (verifierat mot koden), inga luckor:
//  - "ackumuleringen väntar inte på resume-kollen": hyttsparCtxRef är null tills resume-kollen är klar (rad ~159/183), så ctx-villkoret i samma `if` ger samma skydd; initKlar-villkoret är ett andra lås.
//  - "dubbelpunkt för samma fix": GPS-vakten (gpsGuardAccepts, noll tidsdiff/steg) avvisar en identisk fix redan — referenskollen är ett billigare förfilter, samma utfall.
//  - "hopp-punkten kastas inte": sparaHyttspar(true) nollställer ctx, så allt nedströms returnerar tidigt; punkten kan aldrig läggas till ändå.
//  - "områden ignoreras inte för skotare": områdena används bara för framsteg, som bara byggs för skördaren (egen roll-koll) — ingen observerbar skillnad.
//  - "publicerar innan räkningen är klar": alla anropare publicerar bara när motorn är klar() — kontrollen i publiceraAvverkat är ett andra lås.
const M = [
  // livscykel
  ["loggar i testläget (livscykel)", "if (testlageAktivRef.current) return;   // TESTLÄGE: ingen hyttspår-rad skapas/återupptas/skrivs", "", L],
  ["loggar i testläget (sparning)", "if (testlageAktivRef.current) return;   // TESTLÄGE: logga aldrig hyttspår", "", L],
  ["loggar utan körvy", "const medObjekt = !!(korvyActive && valtObjekt?.id && hyttRoll);", "const medObjekt = !!(valtObjekt?.id && hyttRoll);", L],
  ["loggar utan roll", "const medObjekt = !!(korvyActive && valtObjekt?.id && hyttRoll);", "const medObjekt = !!(korvyActive && valtObjekt?.id);", L],
  ["resume återupptar inte dagens rad", "hyttsparRowIdRef.current = befintlig.id;\n          hyttsparPointsRef.current = Array.isArray(befintlig.points) ? befintlig.points : [];", "hyttsparPointsRef.current = Array.isArray(befintlig.points) ? befintlig.points : [];", L],
  ["resume sätter inte synced till basens längd", "hyttsparSyncedRef.current = hyttsparPointsRef.current.length;   // hela basen redan lagrad server-side", "", L],
  ["resume ritar inte basen", "setHyttsparBasVersion(v => v + 1);   // → rit-effekten nedan ritar basen så fort kartlagret är redo", "", L],
  ["initKlar sätts aldrig (ackumuleringen väntar för evigt)", "hyttsparInitKlarRef.current = true;   // resume-kollen klar → ackumuleringen får skapa raden vid första punkten", "", L],
  ["20 s-intervallet saknas", "hyttsparSaveTimerRef.current = setInterval(() => { sparaHyttspar(false); }, 20000);", "", L],
  ["pagehide sparar inte", "window.addEventListener('pagehide', onPageHide);", "", L],
  ["avslut sparar inte (cleanup)", "sparaHyttspar(true);   // körvy stängd / objekt bytt → avsluta dagens spår (resume-bart samma dag)", "", L],
  ["avbruten start avslutar inte raden den hann återuppta", "if (befintlig && hyttsparRowIdRef.current !== befintlig.id) { try { await supabase.from('hyttspar').update({ status: 'completed'", "if (false) { try { await supabase.from('hyttspar').update({ status: 'completed'", L],
  ["loggningen byts inte vid ändrat objekt", "}, [korvyActive, valtObjekt?.id, hyttRoll, utanObjektLogg?.roll]);", "}, [korvyActive]);", L],
  ["maskin_id tas inte ur enhetens val", "const maskinId = hyttsparMaskinId(hamtaEnhetMaskin(), roll, (valtObjekt as any)?.maskin_id ?? null);", "const maskinId = ((valtObjekt as any)?.maskin_id ?? null) as string | null;", L],
  // första punkten
  ["första punkten skapar ingen rad (ingen insert)", "const { data: ny, error } = await supabase.from('hyttspar')\n          .insert(hyttsparInsertRad(ctx, datum, hyttsparPointsRef.current))", "const { data: ny, error } = await supabase.from('hyttspar')\n          .insert(hyttsparInsertRad(ctx, datum + 'x', hyttsparPointsRef.current))", L],
  ["första punkten markeras inte som lagrad (dubbel append)", "hyttsparSyncedRef.current = 1;   // forstaPunkt lagrad via insert\n      }\n      hyttsparDatumRef.current = datum;", "}\n      hyttsparDatumRef.current = datum;", L],
  ["första punktens skapande kontrollerar inte att loggningen bytts", "if (hyttsparCtxRef.current !== ctx) return;   // loggningen byttes medan vi frågade (objektbyte): den här punkten hör till det gamla spåret", "", L],
  // ackumulering
  ["ackumuleringen väntar inte på resume-kollen", "if (!hyttsparCtxRef.current || !hyttsparInitKlarRef.current || hyttsparSealingRef.current || hyttsparSkaparRef.current) return;", "if (!hyttsparCtxRef.current || hyttsparSealingRef.current || hyttsparSkaparRef.current) return;", L],
  ["tar emot punkter under försegling", "if (!hyttsparCtxRef.current || !hyttsparInitKlarRef.current || hyttsparSealingRef.current || hyttsparSkaparRef.current) return;", "if (!hyttsparCtxRef.current || !hyttsparInitKlarRef.current || hyttsparSkaparRef.current) return;", L],
  ["dubbelpunkt för samma fix", "if (pos === hyttsparSistPosRef.current) return;", "", L],
  ["GPS-vakten hoppas över", "if (!gpsGuardAccepts(cand, hyttsparLastFixRef.current)) return;", "", L],
  ["tiden är datorns, inte serverns", "const cand = { lat: pos.lat, lon: pos.lon, ts: serverNu(), accuracy: gps.noggrannhet() ?? 999 };", "const cand = { lat: pos.lat, lon: pos.lon, ts: Date.now() + 0, accuracy: gps.noggrannhet() ?? 999 };", L],
  ["glappvakten saknar hopp-villkoret", "&& haversineMeters(last.lat, last.lon, cand.lat, cand.lon) > HYTTSPAR_MAX_RESUME_M) {", "&& true) {", L],
  ["glappvakten förseglar inte", "sparaHyttspar(true).finally(() => { hyttsparSealingRef.current = false; });\n      return;", "hyttsparSealingRef.current = false;\n      return;", L],
  ["hopp-punkten kastas inte", "hyttsparSealingRef.current = true;\n      hyttsparLastFixRef.current = null;\n      sparaHyttspar(true).finally(() => { hyttsparSealingRef.current = false; });\n      return;", "hyttsparSealingRef.current = true;\n      hyttsparLastFixRef.current = null;\n      sparaHyttspar(true).finally(() => { hyttsparSealingRef.current = false; });", L],
  ["dagsbyte upptäcks inte", "if (hyttsparDatumRef.current && lokaltDatumStockholm(cand.ts) !== hyttsparDatumRef.current) {", "if (false) {", L],
  ["dagsbyte förseglar vid now() i stället för sista punkten", "const avslutadAt = last ? new Date(last.ts).toISOString() : new Date(cand.ts).toISOString();", "const avslutadAt = new Date(cand.ts).toISOString();", L],
  ["dagsbyte appendar inte osynkade punkter", "if (raw.length - hyttsparSyncedRef.current > 0) {", "if (false) {", L],
  ["dagsbyte skapar ingen ny rad", "hyttsparPointsRef.current = [forstaPunkt];\n        const { data: ny, error } = await supabase.from('hyttspar')\n          .insert(hyttsparInsertRad(ctx, nyttDatum, hyttsparPointsRef.current))", "hyttsparPointsRef.current = [forstaPunkt];\n        const { data: ny, error } = await supabase.from('hyttspar')\n          .insert(hyttsparInsertRad(ctx, nyttDatum + 'x', hyttsparPointsRef.current))", L],
  ["punkten läggs aldrig till i spåret", "hyttsparPointsRef.current = [...hyttsparPointsRef.current, { lat: cand.lat, lng: cand.lon, tid: new Date(cand.ts).toISOString() }];", "", L],
  ["spåret ritas inte om per punkt", "hyttsparDirtyRef.current = true;\n    uppdateraHyttsparLager();\n    // eslint-disable-next-line react-hooks/exhaustive-deps\n  }), []);", "hyttsparDirtyRef.current = true;\n    // eslint-disable-next-line react-hooks/exhaustive-deps\n  }), []);", L],
  ["ackumuleringen följer inte GPS (ingen prenumeration)", "useGpsEffekt(gps, mt('hyttspar', () => {", "useEffect(mt('hyttspar', () => {", L],
  // areal
  ["arealen räknas utan körvy", "if (!(korvyActive && valtObjekt?.id)) return;\n    let avbruten = false;\n    const objektId = valtObjekt.id;", "if (!(valtObjekt?.id)) return;\n    let avbruten = false;\n    const objektId = valtObjekt.id;", A],
  ["spår läses för fel roll", ".eq('objekt_id', objektId).eq('roll', 'skordare');", ".eq('objekt_id', objektId).eq('roll', 'skotare');", A],
  ["spåren läses inte om var 3:e minut", "const hamtaIv = setInterval(hamta, 3 * 60 * 1000);", "const hamtaIv = 0 as any;", A],
  ["live-punkter räknas även för skotare", "if (roll === 'skordare') kallor.push({ id: 'live'", "if (true) kallor.push({ id: 'live'", A],
  ["framsteg räknas även för skotare", "if (roll === 'skordare' && fi.omraden.length > 0) {", "if (fi.omraden.length > 0) {", A],
  ["områden ignoreras inte för skotare", "const omraden = roll === 'skordare' ? giltigaOmraden(fi.omraden) : [];", "const omraden = giltigaOmraden(fi.omraden);", A],
  ["ingen nollställning vid byte av objekt", "}, [korvyActive, valtObjekt?.id]);\n  useEffect(() => {\n    if (!(korvyActive", "}, []);\n  useEffect(() => {\n    if (!(korvyActive", A],
  ["räkning vid ändrad indata uteblir", "useEffect(() => { if (korvyActive) raknaAvverkat('indata'); }, [korvyActive, infoAreal, traktRingar, valtObjekt?.id, raknaAvverkat]);", "", A],
  ["objektinfon ger inga färska siffror", "useEffect(() => { if (traktOversiktOpen && korvyActive) setSkordarSparVersion((v) => v + 1); }, [traktOversiktOpen, korvyActive]);", "", A],
  ["30 s-räkningen saknas", "const raknaIv = setInterval(() => raknaAvverkat('intervall'), 30 * 1000);", "const raknaIv = 0 as any;", A],
  ["publicerar utan att något ändrats (omrendering)", "if (aKey !== pub.a) { pub.a = aKey; setAvverkat(nyttAvverkat); }", "{ pub.a = aKey; setAvverkat(nyttAvverkat); }", A],
  ["publicerar innan räkningen är klar", "if (!motor || !motor.klar()) return;", "if (!motor) return;", A],
];

kor({ filer: [L, A], tester: TESTER, standardFil: L, mutationer: M });
