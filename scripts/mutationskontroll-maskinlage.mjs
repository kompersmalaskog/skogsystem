// Mutationskontroll för testläge, maskinläge och enhetens roll (steg 4N-2 del 2: lib/hooks/useMaskinLage.ts + sidans anrop):
// varje beteende ska bli RÖTT när EN sak ändras. Motorn: scripts/mutationsmotor.mjs.
//
// Kör:  node scripts/mutationskontroll-maskinlage.mjs   (EN tung körning åt gången; rör components/planering/PlannerKarna.tsx — kör aldrig medan en golden-körning pågår)
import { kor } from "./mutationsmotor.mjs";

const HOOK = "lib/hooks/useMaskinLage.ts";
const SIDA = "components/planering/PlannerKarna.tsx";
const TESTER = ["lib/hooks/useMaskinLage.test.tsx", "lib/hooks/maskinLage.vakter.test.ts", "lib/maskinStartVakter.test.ts", "lib/glas.vakt.test.ts"];

const M = [
  // hooken
  ["testläget startar som aktivt", "useState<{ maskinId: string; etikett: string } | null>(null);", "useState<{ maskinId: string; etikett: string } | null>({ maskinId: 'x', etikett: 'x' });", HOOK],
  ["aktiv-flaggan följer inte testläget", "useEffect(() => { testlageAktivRef.current = !!testlage; }, [testlage]);", "useEffect(() => { testlageAktivRef.current = false; }, [testlage]);", HOOK],
  ["aktiv-flaggan startar som sann", "const testlageAktivRef = useRef(false);", "const testlageAktivRef = useRef(true);", HOOK],
  ["serial-GPS räknas inte som maskinläge", "arMaskinlage(serialGpsAktiv, !!testlage, enhetMaskinId)", "arMaskinlage(false, !!testlage, enhetMaskinId)", HOOK],
  ["testläget räknas inte som maskinläge", "arMaskinlage(serialGpsAktiv, !!testlage, enhetMaskinId)", "arMaskinlage(serialGpsAktiv, false, enhetMaskinId)", HOOK],
  ["vald maskin räknas inte som maskinläge", "arMaskinlage(serialGpsAktiv, !!testlage, enhetMaskinId)", "arMaskinlage(serialGpsAktiv, !!testlage, null)", HOOK],
  ["rollen räknas utan maskin", "const enhetRoll = enhetMaskinId ? rollForMaskin(dimMaskiner, enhetMaskinId) : null;", "const enhetRoll = rollForMaskin(dimMaskiner, enhetMaskinId);", HOOK],
  ["rollen får en tyst reserv", "const enhetRoll = enhetMaskinId ? rollForMaskin(dimMaskiner, enhetMaskinId) : null;", "const enhetRoll = enhetMaskinId ? (rollForMaskin(dimMaskiner, enhetMaskinId) ?? 'skotare') : null;", HOOK],
  ["rollen läses ur ett tomt register", "rollForMaskin(dimMaskiner, enhetMaskinId)", "rollForMaskin([], enhetMaskinId)", HOOK],
  ["roll-refen uppdateras inte", "  enhetRollRef.current = enhetRoll;\n", "", HOOK],
  ["roll-refen sätts först i en effekt", "  enhetRollRef.current = enhetRoll;\n", "  useEffect(() => { enhetRollRef.current = enhetRoll; }, [enhetRoll]);\n", HOOK],
  ["hooken returnerar inte testläget", "return { testlage, setTestlage,", "return { testlage: null, setTestlage,", HOOK],
  // sidan
  ["sidan anropar inte hooken", "useMaskinLage({ serialGpsAktiv, enhetMaskinId, dimMaskiner });", "({ testlage: null, setTestlage: () => {}, testlageAktivRef: { current: false }, maskinlage: false, enhetRoll: null, enhetRollRef: { current: null } } as any);", SIDA],
  ["sidan skickar inte serial-GPS", "useMaskinLage({ serialGpsAktiv, enhetMaskinId, dimMaskiner });", "useMaskinLage({ serialGpsAktiv: false, enhetMaskinId, dimMaskiner });", SIDA],
  ["sidan skickar inte enhetens maskin", "useMaskinLage({ serialGpsAktiv, enhetMaskinId, dimMaskiner });", "useMaskinLage({ serialGpsAktiv, enhetMaskinId: null, dimMaskiner });", SIDA],
  ["sidan skickar inget register", "useMaskinLage({ serialGpsAktiv, enhetMaskinId, dimMaskiner });", "useMaskinLage({ serialGpsAktiv, enhetMaskinId, dimMaskiner: [] });", SIDA],
  ["sidan lägger tillbaka testläget", "  useGlasLage(maskinlage);", "  const [testlageX, setTestlageX] = useState<{ maskinId: string; etikett: string } | null>(null);\n  useGlasLage(maskinlage);", SIDA],
  ["sidan lägger tillbaka maskinläget", "  useGlasLage(maskinlage);", "  const maskinlageX = arMaskinlage(serialGpsAktiv, !!testlage, enhetMaskinId);\n  useGlasLage(maskinlage);", SIDA],
  ["useGlasLage flyttas före anropet", "  const { testlage, setTestlage, testlageAktivRef, maskinlage, enhetRoll, enhetRollRef } = useMaskinLage(", "  useGlasLage(false);\n  const { testlage, setTestlage, testlageAktivRef, maskinlage, enhetRoll, enhetRollRef } = useMaskinLage(", SIDA],
  ["startaVisaSomMaskin glömmer den synkrona flaggan", "    testlageAktivRef.current = true;             // SYNKRONT", "    // testlageAktivRef.current = true;             // SYNKRONT", SIDA],
  ["startaVisaSomMaskin sätter inte testläget", "    setTestlage({ maskinId, etikett: maskinId });", "    // setTestlage({ maskinId, etikett: maskinId });", SIDA],
];

kor({ filer: [HOOK, SIDA], tester: TESTER, standardFil: HOOK, mutationer: M });
