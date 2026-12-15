// Mutationskontroll för start/GPS-vakterna (steg 4A, lib/hooks/useKorvyStart.ts): varje beteende ska bli RÖTT när EN sak ändras. Motorn: scripts/mutationsmotor.mjs.
//
// Kör:  node scripts/mutationskontroll-korvystart.mjs   (EN tung körning åt gången: inte tillsammans med tsc/build/dev-server)
import { kor } from "./mutationsmotor.mjs";

const HOOK = "lib/hooks/useKorvyStart.ts";
const TESTER = ["lib/hooks/useKorvyStart.test.tsx", "lib/hooks/korvyStart.vakter.test.ts"];

const M = [
  ["skärmen hålls inte vaken", "return hallSkarmenVakenIWebblasare();", "return;", HOOK],
  ["skärmen hålls vaken utan objekt och körvy", "if (!valtObjekt && !korvyActive) return;\n    return hallSkarmenVakenIWebblasare();", "return hallSkarmenVakenIWebblasare();", HOOK],
  ["saknas loggas aldrig", "loggaGps('saknas', Date.now() - gpsSaknasSedanRef.current);", "", HOOK],
  ["saknas loggas varje gång", "if (gpsSaknasSedanRef.current == null) { gpsSaknasSedanRef.current", "{ gpsSaknasSedanRef.current", HOOK],
  ["tiden räknas inte från sista fix", "gpsSaknasSedanRef.current = senasteGiltigFixRef.current ?? Date.now();", "gpsSaknasSedanRef.current = Date.now();", HOOK],
  ["fix-tillbaka loggas även utan körvy", "if (korvyActive) loggaGps('fix-tillbaka'", "if (true) loggaGps('fix-tillbaka'", HOOK],
  ["fix-tillbaka nollar inte", "loggaGps('fix-tillbaka', Date.now() - gpsSaknasSedanRef.current);\n      gpsSaknasSedanRef.current = null;", "loggaGps('fix-tillbaka', Date.now() - gpsSaknasSedanRef.current);", HOOK],
  ["GPS saknas kollas aldrig", "const t = setInterval(kolla, 5000);", "const t = setInterval(() => {}, 5000);", HOOK],
  ["GPS saknas kollas i testläget", "setGpsSaknasNu(!testlageAktivRef.current && gpsSaknas(", "setGpsSaknasNu(gpsSaknas(", HOOK],
  ["GPS saknas nollas inte när körvyn stängs", "korvyOppnadMsRef.current = null; setGpsSaknasNu(false); return; }", "korvyOppnadMsRef.current = null; return; }", HOOK],
  ["kollen städas inte", "return () => clearInterval(t);\n  }, [korvyActive]);", "return;\n  }, [korvyActive]);", HOOK],
  ["sekvensen startar utan maskinläge", "if (!maskinlage || !enhetMaskinId || startSekvensStart != null || harStartHinder) return;", "if (!enhetMaskinId || startSekvensStart != null || harStartHinder) return;", HOOK],
  ["sekvensen startar om och om", "|| startSekvensStart != null || harStartHinder) return;", "|| harStartHinder) return;", HOOK],
  ["sekvensen startar trots hinder", "|| startSekvensStart != null || harStartHinder) return;", "|| startSekvensStart != null) return;", HOOK],
  ["hinder släpper inte svart", "if (harStartHinder) setStartIngenKarta(true);", "", HOOK],
  ["sekvensstart noteras inte", "markeraStart('sekvensStart');", "", HOOK],
  ["/maskin täcker svart även vid avvisat", "&& maskinSomBeslut.typ !== 'ingen' && maskinSomBeslut.typ !== 'avvisa'", "&& maskinSomBeslut.typ !== 'ingen'", HOOK],
  ["/maskin täcker svart efter sekvensstart", "&& startSekvensStart == null;", ";", HOOK],
  ["klockan tickar inte", "setInterval(() => setStartSekvensNu(Date.now()), 250)", "setInterval(() => {}, 250)", HOOK],
  ["klockan tickar när overlayen är dold", "if (startSekvensStart == null || startDold) return;\n    const iv", "if (startSekvensStart == null) return;\n    const iv", HOOK],
  ["position känd noteras aldrig", "setStartPosMs(Date.now()); markeraStart('positionKand');", "", HOOK],
  ["klar avmonterar inte overlayen", "const t = setTimeout(() => setStartDold(true), COVER_FADE_MS + 100);", "const t = setTimeout(() => {}, COVER_FADE_MS + 100);", HOOK],
  ["översikten ställs inte (kameran)", "map.jumpTo({ pitch: 0, bearing: 0,", "map.jumpTo({ pitch: 28, bearing: 0,", HOOK],
  ["översikten tar inte maskinens position", "const c = startPosRef.current ?? (valtObjekt.lat", "const c = (valtObjekt.lat", HOOK],
  ["översikten körs om och om", "startOversiktSattRef.current = true;\n    let andrad", "let andrad", HOOK],
  ["översikten väntar inte på grundkartan", "vantaPaGrundkarta(map, {", "((_m: any, o: any) => o.klart())(map, {", HOOK],
  ["kartan blir aldrig redo", "klart: () => { setStartKartaRedo(Date.now()); markeraStart('kartaRedo'); },", "klart: () => {},", HOOK],
  ["flygningen startar utan position", "if (!map || !pos) return;   // saknas något nu", "if (!map) return;   // saknas något nu", HOOK],
  ["flygningen tar inte riktig fix före senast känd", "const pos = gps.pos() ?? startPosRef.current;", "const pos = startPosRef.current ?? gps.pos();", HOOK],
  // UTELÄMNAD (dubbelt skydd, ekvivalent): startFlygGjordRef.current = true — fasen byter till 'flyger' i samma uppdatering (setStartFlygStart) och startFlygKlar blir false, så en andra flyTo kommer aldrig; vakten behövs bara mot en tick som landar innan renderingen, vilket jsdom inte kan tidsätta.
  ["flygningen väntar inte på beslutet om Hela trakten", "< 8000) return;", "< 0) return;", HOOK],
  ["flygningen flyger trots Hela trakten", "if (beslut === 'visa') {", "if (false) {", HOOK],
  ["flygningen har fel lutning", "pitch: 28,\n        bearing: liveKartBearing(),", "pitch: 0,\n        bearing: liveKartBearing(),", HOOK],
  ["flygningen använder standardzoomen", "zoom: korvyGrundzoomRef.current,\n        pitch: 28,", "zoom: 17.5,\n        pitch: 28,", HOOK],
  ["flygningen börjar inte från grundzoomen", "korvyZoomRef.current = korvyGrundzoomRef.current;   // närhets-zoomen startar", "   // närhets-zoomen startar", HOOK],
  ["flygningen noteras inte som start", "setStartFlygStart(Date.now());\n    markeraStart('flygStart');\n  }, [startFlygKlar", "  }, [startFlygKlar", HOOK],
  ["GPS-pricken dämpas även med fix", "if (startFasNu !== 'oversikt' || gps.pos() != null || startFixFarskSattRef.current) return;", "if (startFasNu !== 'oversikt' || startFixFarskSattRef.current) return;", HOOK],
  ["GPS-pricken dämpas om och om", "startFixFarskSattRef.current = true;\n    setGpsFixFarsk(false);", "setGpsFixFarsk(false);", HOOK],
  ["maskinnamn utan registret", "maskinModell(dimMaskiner.find((m) => m.maskin_id === enhetMaskinId))", "''", HOOK],
  ["volym kvar utan roll gissas", "valtObjekt && enhetRoll ? berakVolymKvar(valtObjekt, enhetRoll) : null", "valtObjekt ? berakVolymKvar(valtObjekt, enhetRoll ?? 'skordare') : null", HOOK],
  ["kameralåset skrivs inte", "startKameraLasRef.current = startKameraLasNu;", "", HOOK],
];

kor({ filer: [HOOK], tester: TESTER, standardFil: HOOK, mutationer: M });
