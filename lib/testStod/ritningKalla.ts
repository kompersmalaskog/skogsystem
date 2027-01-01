// Ritverktygens rena delar (avslut, byggare, förhandsvisning) bor sedan uppdelningen (steg 2B-5) i lib/karta/ritning.ts, inte i components/planering/PlannerKarna.tsx.
// Källvakter som tidigare sökte i sidan läser sidan + denna text.
import fs from 'node:fs';
import path from 'node:path';

export const RITNING_KALLA: string = fs.readFileSync(path.join(process.cwd(), 'lib/karta/ritning.ts'), 'utf8');
