// Körvyns läge och roll bor sedan uppdelningen (steg 4N-2 del 3) i lib/hooks/useKorvyLage.ts, inte i components/planering/PlannerKarna.tsx.
// Källvakter som tidigare sökte raderna i sidan läser sidan + denna text.
import fs from 'node:fs';
import path from 'node:path';

export const KORVY_LAGE_KALLA: string = fs.readFileSync(path.join(process.cwd(), 'lib/hooks/useKorvyLage.ts'), 'utf8');
