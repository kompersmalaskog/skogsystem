// ⓘ-kortet (objektinfon: kort, Om trakten, Mer, Hela trakten — propväggen till ObjektInfo) bor sedan uppdelningen (steg 4M) i
// components/planering/PlaneringObjektInfo.tsx, inte i components/planering/PlannerKarna.tsx. Källvakter som tidigare sökte raderna i sidan läser sidan + denna text.
import fs from 'node:fs';
import path from 'node:path';

export const PLANERING_OBJEKTINFO_KALLA: string = fs.readFileSync(path.join(process.cwd(), 'components/planering/PlaneringObjektInfo.tsx'), 'utf8');
