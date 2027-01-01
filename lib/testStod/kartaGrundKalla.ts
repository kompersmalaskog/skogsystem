// Kartans grund (källor, lager, stil) bor sedan uppdelningen (steg 2B-4) i lib/karta/kartaGrund.ts och lib/karta/kartaStil.ts, inte i components/planering/PlannerKarna.tsx.
// Källvakter som tidigare sökte i sidan läser sidan + denna text (samma sak som markorLager för steg 2B-3).
import fs from 'node:fs';
import path from 'node:path';

export const KARTA_GRUND_KALLA: string = ['lib/karta/kartaGrund.ts', 'lib/karta/kartaStil.ts']
  .map((f) => fs.readFileSync(path.join(process.cwd(), f), 'utf8'))
  .join('\n');
