// Markeringshanteringen (ångra, radera med kommentarsfrågan, Ångra-kvittot, kommentarer utan symbol och placera symbol) bor sedan uppdelningen (steg 4K-1)
// i lib/hooks/useMarkeringHantering.ts, inte i components/planering/PlannerKarna.tsx. Källvakter som tidigare sökte raderna i sidan läser sidan + denna text.
import fs from 'node:fs';
import path from 'node:path';

export const MARKERING_HANTERING_KALLA: string = fs.readFileSync(path.join(process.cwd(), 'lib/hooks/useMarkeringHantering.ts'), 'utf8');
