// Mutationskontroll för H8-mätningen (2026-12-02): varje del av mätningen ska bli RÖD när EN sak ändras tillbaka. Motorn: scripts/mutationsmotor.mjs.
//
// Kör:  node scripts/mutationskontroll-matt.mjs   (EN tung körning åt gången: inte tillsammans med tsc/build/dev-server)
import { kor } from "./mutationsmotor.mjs";

const MATT = "lib/fart/matt.ts";
const OBS = "lib/fart/mattObs.ts";
const VAXER = "lib/fart/mattVaxer.ts";
const PIP = "lib/minikarta/pipKarta.ts";
const GPS = "lib/gpsKalla.ts";
const SIDA = "components/planering/PlannerKarna.tsx";

const TESTER = [
  "lib/fart/matt.test.ts",
  "lib/fart/mattObs.test.ts",
  "lib/fart/mattVaxer.test.ts",
  "lib/fart/matt.vakter.test.ts",
  "lib/minikarta/minutRad.hytt.test.ts",
];

const M = [
  // ── matt.ts ──
  ["rakna räknar även när mätningen är av", "export function rakna(namn: string, d = 1): void {\n  if (!pa) return;", "export function rakna(namn: string, d = 1): void {", MATT],
  ["taMinut nollar inte räknarna", "  rak.clear();\n  const t:", "  const t:", MATT],
  ["mt() lindar inte effekten", "return () => tid(namn, effekt);", "return effekt;", MATT],
  ["växer-grupper får inget prefix", "vx[`${prefix}_${k}`] = klipp(v)", "vx[k] = klipp(v)", MATT],
  ["en hängande getter väntas in för alltid", "setTimeout(() => r(undefined), GETTER_MAX_MS)", "setTimeout(() => r(undefined), 1e9)", MATT],
  ["av-läget töms inte", "if (!pÅ) { rak.clear(); tider.clear(); }", "", MATT],

  // ── mattObs.ts ──
  ["LoAF-topplistan är sorterad fel väg", ".sort((a, b) => b[1].ms - a[1].ms)", ".sort((a, b) => a[1].ms - b[1].ms)", OBS],
  ["rpc räknas inte som databashämtning", "namn.startsWith('db:') || namn.startsWith('rpc:')", "namn.startsWith('db:')", OBS],
  ["stil/layout-tid räknas fel", "this.stilMs += Math.max(0, e.startTime + e.duration - e.styleAndLayoutStart);", "this.stilMs += 0;", OBS],

  // ── mattVaxer.ts ──
  ["kartans punkter räknas som en per feature", "p += antalPunkter(ft?.geometry?.coordinates);", "p += 1;", VAXER],
  ["id:n tas inte bort ur nyckelnamnet", "(ID_DEL.test(d) ? 'id' : d)", "d", VAXER],

  // ── minikartans minutrad ──
  ["kartbilder i huvud/mini byter plats", "if (this.kartaStora) this.renderHuvud++; else this.renderMini++;", "if (this.kartaStora) this.renderMini++; else this.renderHuvud++;", PIP],
  ["mätningen slås aldrig på", "    sattMatt(true);\n    this.sonder.push(() => sattMatt(false));", "    this.sonder.push(() => sattMatt(false));", PIP],
  ["mätningen slås inte av vid stängning", "    this.sonder.push(() => sattMatt(false));", "", PIP],
  ["hämtningarna räknas inte", "    this.sonder.push(startaHamtningsRaknare());", "", PIP],
  ["LoAF startas aldrig", "this.loafStod = this.loaf.start();", "this.loafStod = false;", PIP],
  ["tiden per del saknas i raden", "tidSumma, tid: tidTopp.slice(0, 380),", "tidSumma,", PIP],
  ["växer-räknarna saknas i raden", "for (const [k, v] of Object.entries(matt.vaxer)) d[`v_${k}`] = v;", "", PIP],
  ["heap och DOM saknas i raden", "for (const [k, v] of Object.entries(minneOchDom(document, w.document))) d[`v_${k}`] = v;", "", PIP],
  ["räknarna nollas inte efter en minut", "this.renderAntal = 0; this.fixAntal = 0; this.langaAntal = 0; this.langaMs = 0; this.glappMax = 0; this.renderHuvud = 0; this.renderMini = 0;\n    } catch", "\n    } catch", PIP],

  // ── källor ──
  ["GPS-hubben räknar inte fixar in", "function notifiera(fix: GpsFix) { rakna('fixIn'); senasteFix = fix;", "function notifiera(fix: GpsFix) { senasteFix = fix;", GPS],
  ["sidan räknar inte sina renderingar", "export default function PlannerPage() {\n  rakna('react');", "export default function PlannerPage() {", SIDA],
  ["fixar till sidan räknas inte", "        rakna('fixSida');", "", SIDA],
  ["spårritningens tid mäts inte", "    tidKlar('sparRitning', performance.now() - mattT0);\n", "", SIDA],
  ["en per-fix-effekt är inte längre namngiven", "useEffect(mt('folj', () => {", "useEffect(mt('folj2', () => {", SIDA],
];

kor({ filer: [MATT, OBS, VAXER, PIP, GPS, SIDA], tester: TESTER, standardFil: MATT, mutationer: M });
