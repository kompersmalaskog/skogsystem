// Källtext för immersion-setupen (flyttad ur components/planering/PlannerKarna.tsx, steg 4E) så att källvakter som förut läste sidan kan läsa den flyttade koden.
import fs from 'node:fs';
import path from 'node:path';

export const IMMERSION_KALLA = fs.readFileSync(path.join(process.cwd(), 'lib/karta/immersionLager.ts'), 'utf8');
