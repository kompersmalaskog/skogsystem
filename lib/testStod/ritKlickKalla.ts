// Ritverktygens tryckhanterare bor sedan uppdelningen (steg 2B-6a) i lib/karta/ritKlick.ts, inte i components/planering/PlannerKarna.tsx.
// Källvakter som tidigare sökte hanterarens rader i sidan läser sidan + denna text.
import fs from 'node:fs';
import path from 'node:path';

export const RIT_KLICK_KALLA: string = fs.readFileSync(path.join(process.cwd(), 'lib/karta/ritKlick.ts'), 'utf8');
