// Körvyns start- och GPS-vakter (wake lock, "GPS saknas", maskindatorns startsekvens) bor sedan uppdelningen (steg 4A) i lib/hooks/useKorvyStart.ts,
// inte i components/planering/PlannerKarna.tsx. Källvakter som tidigare sökte raderna i sidan läser sidan + denna text.
import fs from 'node:fs';
import path from 'node:path';

export const KORVY_START_KALLA: string = fs.readFileSync(path.join(process.cwd(), 'lib/hooks/useKorvyStart.ts'), 'utf8');
