// Mutationskontroll för 4N-0b (körvyn startas bara i en maskin, 2026-12-28): varje skydd ska bli RÖTT när EN sak ändras. Motorn: scripts/mutationsmotor.mjs.
//
// Kör:  node scripts/mutationskontroll-korvy-fran-planering.mjs   (EN tung körning åt gången)
import { kor } from "./mutationsmotor.mjs";

const START = "lib/korvyStart.ts";
const KORT = "lib/objektKort.ts";
const SIDA = "components/planering/PlannerKarna.tsx";
const INFO = "components/planering/PlaneringObjektInfo.tsx";
const VALJ = "app/planering/ObjektValjare.tsx";

const TESTER = ["lib/korvyStart.test.ts", "lib/korvyStart.vakter.test.ts", "lib/objektKort.test.ts", "lib/klarMedTrakten.status.test.ts", "lib/objektVal.vakter.test.ts"];

const M = [
  // ── beslutet ──
  ["beslutet tillåter alltid", "return !!o.maskinlage || !!(o.maskinSom && String(o.maskinSom).trim());", "return true;", START],
  ["beslutet ignorerar maskinläget", "return !!o.maskinlage || !!(o.maskinSom && String(o.maskinSom).trim());", "return !!(o.maskinSom && String(o.maskinSom).trim());", START],
  ["beslutet ignorerar ?som=", "return !!o.maskinlage || !!(o.maskinSom && String(o.maskinSom).trim());", "return !!o.maskinlage;", START],
  ["ett tomt ?som= räknas som maskin", "!!(o.maskinSom && String(o.maskinSom).trim())", "!!(o.maskinSom != null)", START],

  // ── ⓘ-kortets knapp ──
  ["Körvy-knappen visas utan maskinläge", "...(o.korvyAktiv || !o.maskinlage ? [] :", "...(o.korvyAktiv ? [] :", KORT],
  ["Körvy-knappen visas aldrig", "...(o.korvyAktiv || !o.maskinlage ? [] :", "...(true ? [] :", KORT],
  ["kortets knapp skickar inte maskinläget (första anropet)", "korvyAktiv: korvyActive, maskinSlag, utanSkotning: skotarLassAktiv, maskinlage: fårStartaKorvy({ maskinlage, maskinSom: maskinSomParam }) }),\n            faror", "korvyAktiv: korvyActive, maskinSlag, utanSkotning: skotarLassAktiv, maskinlage: true }),\n            faror", INFO],
  ["knappen öppnar körvyn förbi startaKorvy", "if (id === 'korvy') { if (startaKorvy()) { unlockKorvyLjud(); setKorvyForceRoll(null); stang(); } }", "if (id === 'korvy') { unlockKorvyLjud(); setKorvyForceRoll(null); setKorvyActive(true); stang(); }", INFO],

  // ── startaKorvy och oppnaKorvyPa ──
  ["startaKorvy frågar inte", "if (!korvyFarStartaRef.current) return false;", "", SIDA],
  ["maskinläget räknas aldrig in i refen", "korvyFarStartaRef.current = fårStartaKorvy({ maskinlage, maskinSom: maskinSomParam });", "korvyFarStartaRef.current = true;", SIDA],
  ["?som= räknas aldrig in i refen", "korvyFarStartaRef.current = fårStartaKorvy({ maskinlage, maskinSom: maskinSomParam });", "korvyFarStartaRef.current = fårStartaKorvy({ maskinlage, maskinSom: null });", SIDA],
  ["oppnaKorvyPa sätter objekt och roll utan att fråga", "if (!obj || !korvyFarStartaRef.current) return;", "if (!obj) return;", SIDA],
  ["oppnaKorvyPa öppnar körvyn förbi startaKorvy", "    setKorvyForceRoll(roll);\n    startaKorvy();\n  }, [startaKorvy]);", "    setKorvyForceRoll(roll);\n    setKorvyActive(true);\n  }, [startaKorvy]);", SIDA],

  // ── pendingRestore ──
  ["återgången öppnar körvyn utan att fråga", "if (!korvyAterstall || !fårStartaKorvy({ maskinlage, maskinSom: maskinSomParam })) return;", "if (!korvyAterstall) return;", SIDA],
  ["återgången sätter körvyn direkt i nätsvaret", "if (pendingRestore.korvyActive) setKorvyAterstall({ roll: pendingRestore.korvyForceRoll });", "if (pendingRestore.korvyActive) setKorvyActive(true);", SIDA],
  ["återgången återställer aldrig körvyn", "    startaKorvy();\n    setKorvyAterstall(null);", "    setKorvyAterstall(null);", SIDA],

  // ── Starta körning ──
  ["Starta körning finns kvar som prop", "forareFilter={visaForarlista(isForare, maskinlage) ? { medarbetareId: effectiveMedarbetare?.id ?? '' } : undefined}\n        enhetMaskinId={enhetMaskinId}", "forareFilter={visaForarlista(isForare, maskinlage) ? { medarbetareId: effectiveMedarbetare?.id ?? '' } : undefined}\n        enhetMaskinId={enhetMaskinId}\n        onStartObjekt={() => {}}", SIDA],
  ["förarlistan försvinner för förare", "forareFilter={visaForarlista(isForare, maskinlage) ?", "forareFilter={false ?", SIDA],
];

kor({ filer: [START, KORT, SIDA, INFO, VALJ], tester: TESTER, standardFil: SIDA, mutationer: M });
