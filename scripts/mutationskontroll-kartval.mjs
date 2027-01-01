// Mutationskontroll för förarens kartval (Daniel/Elefanten 2026-12-01): körspårens tjocklek per roll, kartans riktning (Följ riktning · Norr uppåt), kompassen och minikartans följsamhet.
// Varje regel ska bli RÖD när EN sak ändras tillbaka. Motorn: scripts/mutationsmotor.mjs.
//
// Kör:  node scripts/mutationskontroll-kartval.mjs   (EN tung körning åt gången: inte tillsammans med tsc/build/dev-server; tar flera minuter — Chromium-testerna ingår)
import { kor } from "./mutationsmotor.mjs";

const TJ = "lib/korsparTjocklek.ts";
const STIL = "lib/sparStil.ts";
const LAGE = "lib/korvyKartlage.ts";
const HAND = "lib/hooks/useHandRotation.ts";
const MINI = "lib/minikarta/miniStil.ts";
const SIDA = "components/planering/PlannerKarna.tsx";

const TESTER = [
  "lib/korsparTjocklek.test.ts",
  "lib/korvyKartlage.test.ts",
  "lib/korvyKartval.vakter.test.ts",
  "lib/korvyKartlage.hytt.test.ts",
  "lib/korsparTjocklek.hytt.test.ts",
  "lib/minikarta/miniStil.test.ts",
  "components/planering/PlusArk.segment.test.tsx",
];

const M = [
  // ── tjocklek ──
  ["Tunn är lika tjock som Mellan", "tunn: 0.55,", "tunn: 1,", TJ],
  ["Bred är lika tjock som Mellan", "bred: 1.6 }", "bred: 1 }", TJ],
  ["standardvalet sparas som ett eget val", "if (arStandardTjocklek(v)) localStorage.removeItem(tjocklekNyckel(maskinId));", "if (false) localStorage.removeItem(tjocklekNyckel(maskinId));", TJ],
  ["valet gäller alla maskiner (nyckeln saknar maskin)", "`${TJOCKLEK_NYCKEL}:${maskinId || 'ingen'}`", "`${TJOCKLEK_NYCKEL}`", TJ],
  ["skotarens band följer skördarens val", "['case', UTE_FILTER, b[i + 1], a[i + 1]]", "['case', UTE_FILTER, a[i + 1], a[i + 1]]", STIL],
  ["skördarens band följer skotarens val", "['case', UTE_FILTER, b[i + 1], a[i + 1]]", "['case', UTE_FILTER, b[i + 1], b[i + 1]]", STIL],
  ["rollerna är ombytta", "['case', UTE_FILTER, b[i + 1], a[i + 1]]", "['case', UTE_FILTER, a[i + 1], b[i + 1]]", STIL],
  ["Mellan på båda är inte som förut", "const tj = arStandardTjocklek(tjocklek) ? null : tjocklek!;", "const tj = tjocklek ?? null;", STIL],
  ["mittlinjen följer skördarens val", "const f = TJOCKLEK_FAKTOR[tj.skotare];", "const f = TJOCKLEK_FAKTOR[tj.skordare];", STIL],
  ["ytterkanten följer inte tjockleken", "kantBredd: tj ? bandPerRoll(BAND_KANT_M, 1.5, tj) : meterBredd(BAND_KANT_M, 1.5),", "kantBredd: meterBredd(BAND_KANT_M, 1.5),", STIL],
  // ── riktning ──
  ["Norr uppåt vrider kartan", "if (lage === 'norr') return 0;", "", LAGE],
  ["Följ riktning vrider inte kartan", "return kartRoterar ? foljBearing : 0;", "return 0;", LAGE],
  ["ett trasigt värde ger Norr uppåt", "raw === 'norr' ? 'norr' : 'folj'", "raw ? 'norr' : 'folj'", LAGE],
  ["Följ riktning sparas som eget val", "if (lage === 'folj') localStorage.removeItem(kartlageNyckel(maskinId));", "if (false) localStorage.removeItem(kartlageNyckel(maskinId));", LAGE],
  // ── kompassen ──
  ["en vridning vi själva gör ger kompass", "if (!aktivRef.current || !e || !e.originalEvent) return;", "if (!aktivRef.current) return;", HAND],
  ["följet pausas inte när kartan vrids för hand", "paRef.current();\n", "", HAND],
  ["kompassen visas utanför förarens körvy", "if (!aktivRef.current || !e || !e.originalEvent) return;", "if (!e || !e.originalEvent) return;", HAND],
  ["kompassen släpps inte av ett tryck", "const slapp = useCallback(() => { roteradRef.current = false; setRoterad(false); }, []);", "const slapp = useCallback(() => { /* */ }, []);", HAND],
  ["kompassen visas efter att körvyn stängts", "return { roterad: roterad && aktiv, bearing, slapp };", "return { roterad, bearing, slapp };", HAND],
  // ── minikartan ──
  ["minikartan följer inte valet", "mini: () => (/-mitt$/.test(id) ? miniSparMittBredd(tj) : miniSparBredd(tj)) });", "mini: () => (/-mitt$/.test(id) ? MINI_SPAR_MITT_BREDD : MINI_SPAR_BREDD) });", MINI],
  ["ett ändrat val läggs inte på minikartan", "if (lika(ny, s.mitt)) continue;", "continue;", MINI],
  // ── sidan ──
  ["Norr uppåt gäller även utanför förarens körvy", "const kartlageEff: Kartlage = korvyActive && foraresKarta ? kartlageVal.lage : 'folj';", "const kartlageEff: Kartlage = kartlageVal.lage;", SIDA],
  ["tjockleken gäller även utanför förarens körvy", "const korspTjEff = korvyActive && foraresKarta ? korspTj.tjocklek : null;", "const korspTjEff = korspTj.tjocklek;", SIDA],
  ["Centrera släpper inte kompassen", "slappHandRotation();   // Centrera sätter tillbaka riktningen (easeTo nedan) → kompassen har gjort sitt", "", SIDA],
];

kor({ filer: [TJ, STIL, LAGE, HAND, MINI, SIDA], tester: TESTER, standardFil: STIL, mutationer: M });
