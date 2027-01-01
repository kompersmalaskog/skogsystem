// Ritverktygens pekarkoppling (frihand, dubbelklick, registrering) bor sedan uppdelningen (steg 2B-6b) i lib/karta/ritPekare.ts, inte i components/planering/PlannerKarna.tsx.
// Källvakter som tidigare sökte raderna i sidan läser sidan + denna text.
import fs from 'node:fs';
import path from 'node:path';

export const RIT_PEKARE_KALLA: string = fs.readFileSync(path.join(process.cwd(), 'lib/karta/ritPekare.ts'), 'utf8');
