// Mutationskontroll för maskinens identitet (steg 4N-2 del 1: lib/hooks/useEnhetMaskin.ts, lib/hooks/useMaskinSom.ts + sidans anrop):
// varje beteende ska bli RÖTT när EN sak ändras. Motorn: scripts/mutationsmotor.mjs.
//
// Kör:  node scripts/mutationskontroll-maskinidentitet.mjs   (EN tung körning åt gången; rör components/planering/PlannerKarna.tsx — kör aldrig medan en golden-körning pågår)
import { kor } from "./mutationsmotor.mjs";

const ENHET = "lib/hooks/useEnhetMaskin.ts";
const SOM = "lib/hooks/useMaskinSom.ts";
const SIDA = "components/planering/PlannerKarna.tsx";
const TESTER = ["lib/hooks/useEnhetMaskin.test.tsx", "lib/hooks/useMaskinSom.test.tsx", "lib/hooks/maskinIdentitet.vakter.test.ts", "lib/ipadSomMaskin.vakter.test.ts"];

const M = [
  // useEnhetMaskin
  ["enhetens maskin läses inte ur localStorage", "setEnhetMaskinIdState(hamtaEnhetMaskin());", "setEnhetMaskinIdState(null);", ENHET],
  ["'läst' sätts redan i initializern", "const [enhetMaskinLast, setEnhetMaskinLast] = useState(false);", "const [enhetMaskinLast, setEnhetMaskinLast] = useState(true);", ENHET],
  ["'läst' sätts aldrig", "    setEnhetMaskinLast(true);\n", "", ENHET],
  ["'till appen' läses inte ur sessionen", "sessionStorage.getItem(FRAGA_HOPPAD_NYCKEL) === '1'", "false", ENHET],
  ["vilken sessionsflagga som helst räknas", "sessionStorage.getItem(FRAGA_HOPPAD_NYCKEL) === '1'", "sessionStorage.getItem(FRAGA_HOPPAD_NYCKEL) !== null", ENHET],
  ["?valjmaskin läses inte", "if (new URLSearchParams(window.location.search).has('valjmaskin')) setValjMaskinBegard(true);", "", ENHET],
  ["valet sparas inte på enheten", "    sattEnhetMaskin(maskinId);\n", "", ENHET],
  ["valet uppdaterar inte state", "    setEnhetMaskinIdState(maskinId);\n  }, []);", "  }, []);", ENHET],
  ["valjEnhetMaskin byts varje rendering", "    setEnhetMaskinIdState(maskinId);\n  }, []);", "    setEnhetMaskinIdState(maskinId);\n  }, [enhetMaskinId]);", ENHET],
  ["init-effekten körs varje rendering", "    setEnhetMaskinLast(true);\n  }, []);", "    setEnhetMaskinLast(true);\n  });", ENHET],
  // useMaskinSom
  ["kontexten läses inte", "const maskinSomParam = useContext(MaskinSomContext);", "const maskinSomParam: string | null = null;", SOM],
  ["väntetimern startas utan ?som=", "    if (!maskinSomParam) return;\n", "", SOM],
  ["väntetimern städas inte", "    return () => clearTimeout(t);\n", "", SOM],
  ["väntegränsen är fel", "setTimeout(() => setMaskinSomVantatForLange(true), VANTA_MAX_MS)", "setTimeout(() => setMaskinSomVantatForLange(true), VANTA_MAX_MS * 3)", SOM],
  ["väntan ger aldrig fel", "vantatMs: maskinSomVantatForLange ? VANTA_MAX_MS : 0,", "vantatMs: 0,", SOM],
  ["rollen skickas inte", "    roll,\n    maskinIds", "    roll: 'admin',\n    maskinIds", SOM],
  ["rollen laddas-flaggan skickas inte", "rollLaddar: medarbetareLaddar,", "rollLaddar: false,", SOM],
  ["tomt register räknas som laddat", "dimMaskiner.length > 0 ? dimMaskiner.map((m) => m.maskin_id) : null", "dimMaskiner.map((m) => m.maskin_id)", SOM],
  // sidan
  ["sidan anropar inte useEnhetMaskin", "useEnhetMaskin();\n", "([null, () => {}] as any);\n", SIDA],
  ["sidan lägger tillbaka valjEnhetMaskin", "  // ?installningar=1: startsidans", "  const valjEnhetMaskin = useCallback((maskinId: string | null) => { sattEnhetMaskin(maskinId); }, []);\n  // ?installningar=1: startsidans", SIDA],
  ["sidan skickar fel roll till useMaskinSom", "roll: currentMedarbetare?.roll ?? null, dimMaskiner });", "roll: null, dimMaskiner });", SIDA],
  ["sidan skickar inget maskinregister", "roll: currentMedarbetare?.roll ?? null, dimMaskiner });", "roll: currentMedarbetare?.roll ?? null, dimMaskiner: [] });", SIDA],
  ["sidan skickar inte rollen-laddas", "useMaskinSom({ medarbetareLaddar,", "useMaskinSom({ medarbetareLaddar: false,", SIDA],
];

kor({ filer: [ENHET, SOM, SIDA], tester: TESTER, standardFil: ENHET, mutationer: M });
