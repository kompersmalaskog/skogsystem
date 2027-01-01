// Mutationskontroll för körvyns läge och roll (steg 4N-2 del 3: lib/hooks/useKorvyLage.ts + sidans anrop):
// varje beteende ska bli RÖTT när EN sak ändras. Motorn: scripts/mutationsmotor.mjs.
//
// Kör:  node scripts/mutationskontroll-korvylage.mjs   (EN tung körning åt gången; rör components/planering/PlannerKarna.tsx — kör aldrig medan en golden-körning pågår)
import { kor } from "./mutationsmotor.mjs";

const HOOK = "lib/hooks/useKorvyLage.ts";
const SIDA = "components/planering/PlannerKarna.tsx";
const TESTER = ["lib/hooks/useKorvyLage.test.tsx", "lib/hooks/korvyLage.vakter.test.ts", "lib/korvyStart.vakter.test.ts", "lib/hooks/korvyStart.vakter.test.ts", "components/malbild/malbild.vakter.test.ts"];
const ANROP = "useKorvyLage({ maskinlage, maskinSomParam, minRoll, enhetRoll, setValtObjekt });";

const M = [
  // hooken
  ["körvyn startar utan att fråga maskinläget", "    if (!korvyFarStartaRef.current) return false;\n    setKorvyActive(true);", "    setKorvyActive(true);", HOOK],
  ["refen sätts inte i renderingen", "  korvyFarStartaRef.current = fårStartaKorvy({ maskinlage, maskinSom: maskinSomParam });\n", "  useEffect(() => { korvyFarStartaRef.current = fårStartaKorvy({ maskinlage, maskinSom: maskinSomParam }); }, [maskinlage, maskinSomParam]);\n", HOOK],
  ["maskinläget räknas inte i refen", "fårStartaKorvy({ maskinlage, maskinSom: maskinSomParam });\n  const startaKorvy", "fårStartaKorvy({ maskinlage: false, maskinSom: maskinSomParam });\n  const startaKorvy", HOOK],
  ["?som= räknas inte i refen", "fårStartaKorvy({ maskinlage, maskinSom: maskinSomParam });\n  const startaKorvy", "fårStartaKorvy({ maskinlage, maskinSom: null });\n  const startaKorvy", HOOK],
  ["startaKorvy svarar alltid true", "    if (!korvyFarStartaRef.current) return false;", "    if (!korvyFarStartaRef.current) return true;", HOOK],
  ["oppnaKorvyPa frågar inte maskinläget", "if (!obj || !korvyFarStartaRef.current) return;", "if (!obj) return;", HOOK],
  ["oppnaKorvyPa sätter inte objektet", "    setValtObjekt(obj);\n", "", HOOK],
  ["oppnaKorvyPa sätter inte rollen", "    setKorvyForceRoll(roll);\n    startaKorvy();", "    startaKorvy();", HOOK],
  ["oppnaKorvyPa startar inte körvyn", "    setKorvyForceRoll(roll);\n    startaKorvy();", "    setKorvyForceRoll(roll);", HOOK],
  ["skotarKorvy utan körvy", "const skotarKorvy = korvyActive && (", "const skotarKorvy = (", HOOK],
  ["skotarKorvy: tilldelningen går före admins val", "(korvyForceRoll ? korvyForceRoll === 'skotare' : minRoll === 'skotare')", "(minRoll ? minRoll === 'skotare' : korvyForceRoll === 'skotare')", HOOK],
  ["målbildsrollen: tilldelningen före enhetens maskin", "enhetRoll ?? korvyForceRoll ?? minRoll ?? null", "minRoll ?? korvyForceRoll ?? enhetRoll ?? null", HOOK],
  ["målbildsrollen: admins val före enhetens maskin", "enhetRoll ?? korvyForceRoll ?? minRoll ?? null", "korvyForceRoll ?? enhetRoll ?? minRoll ?? null", HOOK],
  ["hyttRoll: tilldelningen före admins val", "const hyttRoll = korvyForceRoll ?? minRoll;", "const hyttRoll = minRoll ?? korvyForceRoll;", HOOK],
  ["återgången väntar inte på maskinläget", "if (!korvyAterstall || !fårStartaKorvy({ maskinlage, maskinSom: maskinSomParam })) return;", "if (!korvyAterstall) return;", HOOK],
  ["återgången sätter inte rollen", "    if (korvyAterstall.roll) setKorvyForceRoll(korvyAterstall.roll);\n", "", HOOK],
  ["återgången startar inte körvyn", "    startaKorvy();\n    setKorvyAterstall(null);", "    setKorvyAterstall(null);", HOOK],
  ["återgången tas inte bort efteråt", "    setKorvyAterstall(null);\n", "", HOOK],
  ["återgången startar körvyn direkt, förbi startaKorvy", "    startaKorvy();\n    setKorvyAterstall(null);", "    setKorvyActive(true);\n    setKorvyAterstall(null);", HOOK],
  ["hooken returnerar inte rollen", "hyttRoll, setKorvyAterstall };", "hyttRoll: null, setKorvyAterstall };", HOOK],
  // sidan
  ["sidan anropar inte hooken", ANROP, "({ korvyActive: false, setKorvyActive: () => {}, korvyForceRoll: null, setKorvyForceRoll: () => {}, korvyFarStartaRef: { current: false }, startaKorvy: () => false, oppnaKorvyPa: () => {}, skotarKorvy: false, malbildRoll: null, hyttRoll: null, setKorvyAterstall: () => {} } as any);", SIDA],
  ["sidan skickar inte maskinläget", ANROP, "useKorvyLage({ maskinlage: false, maskinSomParam, minRoll, enhetRoll, setValtObjekt });", SIDA],
  ["sidan skickar inte ?som=", ANROP, "useKorvyLage({ maskinlage, maskinSomParam: null, minRoll, enhetRoll, setValtObjekt });", SIDA],
  ["sidan skickar inte tilldelningen", ANROP, "useKorvyLage({ maskinlage, maskinSomParam, minRoll: null, enhetRoll, setValtObjekt });", SIDA],
  ["sidan skickar inte enhetens roll", ANROP, "useKorvyLage({ maskinlage, maskinSomParam, minRoll, enhetRoll: null, setValtObjekt });", SIDA],
  ["sidan lägger tillbaka körvyns state", "  // Körvyns läge och roll + EN plats", "  const [korvyActiveX, setKorvyActiveX] = useState(false);\n  // Körvyns läge och roll + EN plats", SIDA],
  ["sidan lägger tillbaka en egen starta-plats", "  // Körvyns läge och roll + EN plats", "  const startaKorvyX = () => setKorvyActive(true);\n  // Körvyns läge och roll + EN plats", SIDA],
  ["anropet flyttas före maskinläget", "  const { testlage, setTestlage, testlageAktivRef, maskinlage, enhetRoll, enhetRollRef } = useMaskinLage(", "  useKorvyLage({ maskinlage: false, maskinSomParam: null, minRoll: null, enhetRoll: null, setValtObjekt });\n  const { testlage, setTestlage, testlageAktivRef, maskinlage, enhetRoll, enhetRollRef } = useMaskinLage(", SIDA],
  ["återställningen i sidan startar körvyn själv", "if (pendingRestore.korvyActive) setKorvyAterstall({ roll: pendingRestore.korvyForceRoll });", "if (pendingRestore.korvyActive) { setKorvyForceRoll(pendingRestore.korvyForceRoll); setKorvyActive(true); }", SIDA],
];

kor({ filer: [HOOK, SIDA], tester: TESTER, standardFil: HOOK, mutationer: M });
