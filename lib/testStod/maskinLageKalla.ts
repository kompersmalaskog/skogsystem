// Testläge, maskinläge och enhetens roll bor sedan uppdelningen (steg 4N-2 del 2) i lib/hooks/useMaskinLage.ts, inte i components/planering/PlannerKarna.tsx.
// Källvakter som tidigare sökte raderna i sidan läser sidan + denna text.
import fs from 'node:fs';
import path from 'node:path';

export const MASKIN_LAGE_KALLA: string = fs.readFileSync(path.join(process.cwd(), 'lib/hooks/useMaskinLage.ts'), 'utf8');
