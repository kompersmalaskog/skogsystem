// Mutationskontroll för "GPS-positionen renderar inte om sidan" (2026-12-02): varje skydd ska bli RÖTT när EN sak ändras tillbaka. Motorn: scripts/mutationsmotor.mjs.
//
// Kör:  node scripts/mutationskontroll-gps-live.mjs   (EN tung körning åt gången: inte tillsammans med tsc/build/dev-server)
import { kor } from "./mutationsmotor.mjs";

const BUTIK = "lib/gpsLive.ts";
const HOOKS = "lib/hooks/useGpsLive.ts";
const LARM = "lib/hooks/useKorvyLarm.ts";
const FALL = "lib/hooks/useFallning.ts";
const SIDA = "components/planering/PlannerKarna.tsx";

const TESTER = [
  "lib/hooks/gpsRender.test.tsx",
  "lib/gpsRender.vakter.test.ts",
  "lib/hooks/useFallning.test.tsx",
  "lib/hooks/useKorvyLarm.test.tsx",
];

const M = [
  // ── butiken ──
  ["butiken meddelar inte prenumeranterna", "for (const cb of Array.from(lyssnare)) { try { cb(); }", "for (const cb of Array.from([] as (() => void)[])) { try { cb(); }", BUTIK],

  // ── hooks ──
  ["useGpsAvledd renderar om vid VARJE fix (jämför inte resultatet)", "if (!senast.current || !likaRef.current(senast.current.v, ny)) tvinga();", "tvinga();", HOOKS],
  ["useGpsEffekt prenumererar inte (effekten körs bara när deps byts)", "const av = gps.prenumerera(() => {", "const av = ((_cb: () => void) => () => {})(() => {", HOOKS],
  ["larmet sätter state vid varje fix (jämför inte resultatet)", "if (sist && sist.nyckel === nyckel && sist.markers === inp.markers && sist.vida === inp.vida) return;", "", LARM],
  ["fällningscirkeln jämförs aldrig lika (ny rendering per fix)", "a === b || (a.grupp === b.grupp", "false && (a.grupp === b.grupp", FALL],
  ["fällningscirkelns avstånd ingår i jämförelsen (rendering per fix inne i en zon)", "o.id === b.orsaker[i].id && o.grupp === b.orsaker[i].grupp && o.namn === b.orsaker[i].namn", "JSON.stringify(o) === JSON.stringify(b.orsaker[i])", FALL],

  ["larmets nyckel räknar meterna med (rendering per meter inom ett larm)", "u.kort ? { ...u.kort, avstandM: null } : null", "u.kort", LARM],
  ["fastighetskortets jämförelse räknar meterna (rendering per meter)", "}, (a, b) => !!a === !!b);", "}, (a, b) => a?.avstandM === b?.avstandM);", SIDA],
  ["kartans move renderar om sidan i körvyn också", "if (!kartMoveRenderRef.current) return;", "", SIDA],
  ["SVG-overlayens synliga innehåll (spårning) hoppas över i gaten", "!korvyActive || isTracking || stickvagMode", "!korvyActive || stickvagMode", SIDA],

  // ── sidan ──
  ["sidan härleder rå position (ett nytt objekt per fix = en rendering per fix)", "const harGpsPos = useGpsAvledd(gps, () => gps.pos() != null);", "const harGpsPos = useGpsAvledd(gps, () => gps.pos());", SIDA],
  ["spårning/snitsling-ticken gäller alltid, inte bara medan läget är på", "if (isTracking || stickvagMode) return p;", "return p;", SIDA],
  ["en ny direktläsning av positionen i render-kroppen", "  const harGpsPos = useGpsAvledd(gps, () => gps.pos() != null);\n", "  const harGpsPos = useGpsAvledd(gps, () => gps.pos() != null);\n  const nyPositionVidRendering = gps.pos();\n", SIDA],
  ["positionen läggs tillbaka i state", "  const [gps] = useState(() => skapaGpsLive());\n", "  const [gps] = useState(() => skapaGpsLive());\n  const [currentPosition, setCurrentPosition] = useState<{ lat: number; lon: number } | null>(null);\n", SIDA],
];

kor({ filer: [BUTIK, HOOKS, LARM, FALL, SIDA], tester: TESTER, standardFil: BUTIK, mutationer: M });
