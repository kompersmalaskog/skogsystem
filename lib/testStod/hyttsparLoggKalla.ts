// Hyttspårets loggning (sparning, dagsbyte, livscykel, ackumulering) och den avverkade arealen bor sedan uppdelningen (steg 3E-4) i
// lib/hooks/useHyttsparLogg.ts resp. lib/hooks/useAvverkadAreal.ts, inte i components/planering/PlannerKarna.tsx.
// Källvakter som tidigare sökte koden i sidan läser sidan + dessa texter.
import fs from 'node:fs';
import path from 'node:path';

const las = (rel: string): string => fs.readFileSync(path.join(process.cwd(), rel), 'utf8').replace(/\r\n/g, '\n');

export const HYTTSPAR_LOGG_KALLA: string = las('lib/hooks/useHyttsparLogg.ts');
export const AVVERKAT_KALLA: string = las('lib/hooks/useAvverkadAreal.ts');
