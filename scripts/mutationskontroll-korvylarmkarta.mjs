// Mutationskontroll för larm + maskinpil på kartan (steg 3E-2, lib/hooks/useKorvyLarmKarta.ts): varje beteende ska bli RÖTT när EN sak ändras. Motorn: scripts/mutationsmotor.mjs.
//
// Kör:  node scripts/mutationskontroll-korvylarmkarta.mjs   (EN tung körning åt gången: inte tillsammans med tsc/build/dev-server)
import { kor } from "./mutationsmotor.mjs";

const HOOK = "lib/hooks/useKorvyLarmKarta.ts";
const TESTER = ["lib/hooks/useKorvyLarmKarta.test.tsx"];

const M = [
  // fällningscirkeln
  ["cirkeln ritas även i skotarläget", "const visa = korvyActive && !skotarKorvy && pos", "const visa = korvyActive && pos", HOOK],
  ["cirkeln ritas utanför körvy", "const visa = korvyActive && !skotarKorvy && pos", "const visa = !skotarKorvy && pos", HOOK],
  ["cirkeln ritas alltid (inte bara när något ligger inom 30 m)", "&& (!!fall.grupp || !!fgFall);", ";", HOOK],
  ["fastighetsgränsen räcker inte för cirkeln", "&& (!!fall.grupp || !!fgFall);", "&& !!fall.grupp;", HOOK],
  ["cirkelns radie är fel", "circlePolygon(pos.lat, pos.lon, FALLNING_M, 48)", "circlePolygon(pos.lat, pos.lon, FALLNING_M * 2, 48)", HOOK],
  ["cirkelns antal hörn ändras", "circlePolygon(pos.lat, pos.lon, FALLNING_M, 48)", "circlePolygon(pos.lat, pos.lon, FALLNING_M, 12)", HOOK],
  ["fastighetscirkeln får fallningens färg", "!fall.grupp && fgFall ? fastighetsCirkelPaint(!!visa) : fallningCirkelPaint(fall, !!visa)", "fallningCirkelPaint(fall, !!visa)", HOOK],
  ["orsaken (larm-fall) skrivs aldrig", "if (fsrc) fsrc.setData(fallningOrsakData(fall, !!visa));", "", HOOK],
  ["cirkeln följer inte en ny fix (ingen GPS-effekt)", "useGpsEffekt(gps, mt('fallning', () => {", "useEffect(mt('fallning', () => {", HOOK],
  // larmets ringar
  ["ringarna ritas utanför körvy", "features: korvyActive\n          ? larm.ringar", "features: true\n          ? larm.ringar", HOOK],
  ["ringar utan geometri tas med", "larm.ringar.filter((r) => r.geometri)", "larm.ringar", HOOK],
  ["ringens färg skrivs inte", "properties: { id: r.id, farg: r.farg, steg: r.steg, grupp: r.grupp, roll: r.roll }", "properties: { id: r.id, steg: r.steg, grupp: r.grupp, roll: r.roll }", HOOK],
  ["ringens steg skrivs inte", "properties: { id: r.id, farg: r.farg, steg: r.steg, grupp: r.grupp, roll: r.roll }", "properties: { id: r.id, farg: r.farg, grupp: r.grupp, roll: r.roll }", HOOK],
  ["ringarna uppdateras inte när larmet ändras", "}, [larm.ringar, korvyActive, mapLibreReady]);", "}, [korvyActive, mapLibreReady]);", HOOK],
  // pulsen
  ["pulsen ritas utanför körvy", "const pulsNu = korvyActive ? (larm.puls ?? ytaPuls) : null;", "const pulsNu = (larm.puls ?? ytaPuls);", HOOK],
  ["ytans puls ignoreras", "(larm.puls ?? ytaPuls)", "(larm.puls)", HOOK],
  ["pulsen skrivs om vid varje fix (ingen signatur)", "if (senast && senast.src === src && senast.sig === sig) return;", "", HOOK],
  ["pulsens andning startar aldrig", "const drivning = new PulsDrivning(map as any);\n    drivning.start();", "const drivning = new PulsDrivning(map as any);", HOOK],
  ["pulsens andning stoppar inte", "return () => drivning.stop();", "return () => {};", HOOK],
  ["minskad rörelse ger ändå andning", "if (minskad) {", "if (false) {", HOOK],
  // maskinpilen
  ["maskinpilen ritas utanför körvy", "if (!map || !mapLibreReady || !korvyActive) return;\n    const pos = gps.pos() as any;\n    if (!pos || pos.lat == null", "if (!map || !mapLibreReady) return;\n    const pos = gps.pos() as any;\n    if (!pos || pos.lat == null", HOOK],
  ["pilens kurs skrivs inte", "properties: { heading: liveKorvyHeading(), lage:", "properties: { lage:", HOOK],
  ["pilen byter lng och lat", "coordinates: [pos.lon, pos.lat] },\n        }],\n      });\n    } catch (e) { console.error('[Körvy] maskin-source", "coordinates: [pos.lat, pos.lon] },\n        }],\n      });\n    } catch (e) { console.error('[Körvy] maskin-source", HOOK],
  ["testläget räknas inte som färskt", "farsk: gpsFixFarsk || !!testlage", "farsk: gpsFixFarsk", HOOK],
  ["testläget får noggrannhet", "noggrannhetM: testlage ? null : gps.noggrannhet()", "noggrannhetM: gps.noggrannhet()", HOOK],
  ["pilen uppdateras inte när kartans riktning ändras", "kartlageEff, kartRoterar, deviceHeading]);\n}", "kartlageEff]);\n}", HOOK],
];

kor({ filer: [HOOK], tester: TESTER, standardFil: HOOK, mutationer: M });
