// Mutationskontroll för GPS-takten (2026-12-05): varje del av grinden och dess inkoppling ska bli RÖD när EN sak ändras tillbaka. Motorn: scripts/mutationsmotor.mjs.
//
// Kör:  node scripts/mutationskontroll-gps-takt.mjs   (EN tung körning åt gången; rör inte filerna medan den går — motorn skriver dem på plats)
import { kor } from "./mutationsmotor.mjs";

const TAKT = "lib/gpsTakt.ts";
const SIDA = "components/planering/PlannerKarna.tsx";
const PIP = "lib/minikarta/pipKarta.ts";

const TESTER = [
  "lib/gpsTakt.test.ts",
  "lib/gpsTakt.vakter.test.ts",
  "lib/gpsTakt.larm.test.tsx",
  "lib/gpsTakt.parity.test.ts",
];

const M = [
  // ── grinden ──
  ["inget tak: intervallet är 0", "MIN_INTERVALL_MS: 500,", "MIN_INTERVALL_MS: 0,", TAKT],
  ["taket är 2 s i stället för 0,5 s (larmen försenas för mycket)", "MIN_INTERVALL_MS: 500,", "MIN_INTERVALL_MS: 2000,", TAKT],
  ["dubbletter kastas inte", "if (arDubblett(t.sedd, fix)) return {", "if (false) return {", TAKT],
  ["dubblettgränsen är 1 km", "const SAMMA_GRAD = 1e-8;", "const SAMMA_GRAD = 1e-2;", TAKT],
  ["små steg väntar inte på hjärtslaget", "if (sedan < k.hjartslagMs && avstandM(t.tagen, fix) < k.stegM) return 'litet_steg';", "", TAKT],
  ["hjärtslaget finns inte (en stillastående maskin behandlas aldrig mer)", "HJARTSLAG_MS: 800,", "HJARTSLAG_MS: 1e9,", TAKT],
  ["minsta steget är 5 m (larmen försenas)", "MIN_STEG_M: 0.5,", "MIN_STEG_M: 5,", TAKT],
  ["klockan som hoppar bakåt får fastna", "  if (sedan < 0) return 'tagen';   // klockan har hoppat bakåt: släpp hellre en fix för mycket än att fastna\n", "", TAKT],
  ["spolaTakt släpper den gamla fixen i stället för den nyaste", "return { tillstand: { tagenNu: nu, tagen: v, sedd: t.sedd, vantar: null }, fix: v };", "return { tillstand: { tagenNu: nu, tagen: v, sedd: t.sedd, vantar: null }, fix: t.tagen };", TAKT],
  ["en kastad fix sparas inte som väntande", "return { tillstand: { ...t, sedd: fix, vantar: fix }, skal, ta: false };", "return { tillstand: { ...t, sedd: fix }, skal, ta: false };", TAKT],
  ["spolaTakt släpper även när det inte är dags", "if (!v || dagsAttTa(t, v, nu, k) !== 'tagen') return { tillstand: t, fix: null };", "if (!v) return { tillstand: t, fix: null };", TAKT],
  ["hjärtslaget kan vara kortare än intervallet", "hjartslagMs: Math.max(intervallMs, tal(o?.hjartslagMs, 0, 10_000, STANDARD_TAKT.hjartslagMs))", "hjartslagMs: tal(o?.hjartslagMs, 0, 10_000, STANDARD_TAKT.hjartslagMs)", TAKT],
  ["avståndet räknar inte om longitud till meter", " * Math.cos(((a.lat + b.lat) / 2) * Math.PI / 180);", ";", TAKT],
  ["ett eget val i localStorage läses aldrig", "const rå = localStorage.getItem('gps_takt_v1');", "const rå = null as string | null;", TAKT],

  // ── inkopplingen i sidan ──
  ["grinden sparar inte sitt tillstånd", "        takt = svar.tillstand;\n", "", SIDA],
  ["en kastad fix returnerar inte (allt behandlas ändå)", "          return;   // kastad TIDIGT: inget annat körs för den här fixen\n", "", SIDA],
  ["den väntande fixen sparas inte (spola släpper inget)", "else { rakna('fixSlappt'); vantandeFix = fix; }", "else { rakna('fixSlappt'); }", SIDA],
  ["sekund-timern spolar aldrig den väntande fixen", "const sp = spolaTakt(takt, Date.now(), taktKonfig);", "const sp = { fix: null, tillstand: takt };", SIDA],
  ["kameraföljet saknar intervallspärren", "nuMs - foljForraRef.current < foljMinMsRef.current) { rakna('foljHoppad'); return; }", "nuMs - foljForraRef.current < 0) { rakna('foljHoppad'); return; }", SIDA],
  ["fixar som behandlas räknas inte", "        rakna('fixTagen');", "", SIDA],
  ["kastade fixar räknas inte", "else { rakna('fixSlappt'); vantandeFix = fix; }", "else { vantandeFix = fix; }", SIDA],
  ["dubbletter räknas inte", "if (svar.skal === 'dubblett') rakna('fixDubblett');", "if (svar.skal === 'dubblett') { /* */ }", SIDA],

  // ── loggen ──
  ["minutraden saknar behandlade fixar", "fixTagen: n('fixTagen'),", "", PIP],
  ["minutraden saknar kameraanimationerna", "foljAnimation: n('foljAnimation'),", "", PIP],
];

kor({ filer: [TAKT, SIDA, PIP], tester: TESTER, standardFil: TAKT, mutationer: M });
