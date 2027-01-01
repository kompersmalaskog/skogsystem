// Skotarlägets avläggs-kartlager (tre effekter) bor sedan uppdelningen (steg 4B) i lib/hooks/useAvlaggKarta.ts, inte i components/planering/PlannerKarna.tsx.
// Källvakter som tidigare sökte raderna i sidan läser sidan + denna text.
import fs from 'node:fs';
import path from 'node:path';

export const AVLAGG_KARTA_KALLA: string = fs.readFileSync(path.join(process.cwd(), 'lib/hooks/useAvlaggKarta.ts'), 'utf8');
