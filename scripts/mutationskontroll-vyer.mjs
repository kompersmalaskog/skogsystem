// Mutationskontroll för steg 4N-3d (PlaneringsVy/MaskinVy, lazy planeringsdelar): varje beteende ska bli RÖTT när EN sak ändras. Motorn: scripts/mutationsmotor.mjs.
// Kör:  node scripts/mutationskontroll-vyer.mjs   (EN tung körning åt gången)
import { kor } from "./mutationsmotor.mjs";

const K = "components/planering/PlannerKarna.tsx";
const PV = "components/planering/PlaneringsVy.tsx";
const MV = "components/maskin/MaskinVy.tsx";
const D = "lib/planeringsDelar.ts";
const SP = "app/planering/page.tsx";
const SM = "app/maskin/page.tsx";
const TESTER = ["lib/planeringsDelar.vakter.test.ts", "lib/maskinAdress.vakter.test.ts", "lib/objektVal.vakter.test.ts"];

const M = [
  ["Kärnan: ObjektValjare statisk igen", "const ObjektValjare = dynamic(() => import('@/app/planering/ObjektValjare'), { ssr: false })", "import ObjektValjare from '@/app/planering/ObjektValjare'", K],
  ["Kärnan: VolymPanel statisk igen", "const VolymPanel = dynamic(() => import('@/app/planering/volym-panel'), { ssr: false })", "import VolymPanel from '@/app/planering/volym-panel'", K],
  ["Kärnan: LinjeRedList statisk igen", "const LinjeRedList = dynamic(() => import('../../components/planering/LinjeRedList').then((m) => m.LinjeRedList), { ssr: false })", "import { LinjeRedList } from '../../components/planering/LinjeRedList'", K],
  ["Kärnan: BrandriskPanel lazy (nås från körvy)", "import BrandriskPanel", "const BrandriskPanel = dynamic(() => import('@/app/planering/brandrisk-panel'), { ssr: false }); import BrandriskPanelX", K],
  ["Förladdning: ObjektValjare saknas", "  () => import('@/app/planering/ObjektValjare'),\n", "", D],
  ["Förladdning: volympanelen saknas", "  () => import('@/app/planering/volym-panel'),\n", "", D],
  ["Förladdning: Redigera linjer saknas", "  () => import('@/components/planering/LinjeRedList'),\n", "", D],
  ["PlaneringsVy: förladdar inte", "setTimeout(forladdaPlaneringsDelar, FORLADDA_EFTER_MS)", "setTimeout(() => {}, FORLADDA_EFTER_MS)", PV],
  ["PlaneringsVy: timern städas inte", "return () => clearTimeout(t);", "return () => {};", PV],
  ["PlaneringsVy: ingen sidvakt", "<SidaVakt sokvag={PLANERING_SIDA}>", "<SidaVakt sokvag={MASKIN_SIDA_X}>", PV],
  ["PlaneringsVy: renderar inte kärnan", "      <PlannerPage />", "      <div />", PV],
  ["MaskinVy: förladdar planeringsdelar", "import { forladdaSparStart } from '@/lib/maskinPositionDb';", "import { forladdaSparStart } from '@/lib/maskinPositionDb';\nimport { forladdaPlaneringsDelar } from '@/lib/planeringsDelar';", MV],
  ["MaskinVy: testläget går genom vakten", "som ? sida : <SidaVakt sokvag={MASKIN_SIDA}>", "<SidaVakt sokvag={MASKIN_SIDA}>", MV],
  ["MaskinVy: importerar ObjektValjare", "import { forladdaSparStart } from '@/lib/maskinPositionDb';", "import { forladdaSparStart } from '@/lib/maskinPositionDb';\nimport ObjektValjare from '@/app/planering/ObjektValjare';", MV],
  ["Skal: /planering renderar fel vy", "return <PlaneringsVy />;", "return <div />;", SP],
  ["Skal: /maskin renderar fel vy", "return <MaskinVy />;", "return <div />;", SM],
  ["Skal: /planering exporterar mer än default", "export default function PlaneringPage()", "export const dynamic = 'force-dynamic';\nexport default function PlaneringPage()", SP],
];

kor({ filer: [K, PV, MV, D, SP, SM], tester: TESTER, standardFil: K, mutationer: M });
