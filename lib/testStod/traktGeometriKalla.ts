// Källtext för trakt-geometrins hook (flyttad ur components/planering/PlannerKarna.tsx, steg 4F-2) så att källvakter som förut läste sidan kan läsa den flyttade koden.
import fs from 'node:fs';
import path from 'node:path';

/** Allt som 4F-2 flyttade: objekt_geometri-hämtningen, hänsynsytor, fastighetsgräns, lagerknapparnas synlighet, reglagen, delytorna, nummerserien, nedtoningen, justerade delar och Kör & fara. */
export const TRAKT_GEOMETRI_KALLA = fs.readFileSync(path.join(process.cwd(), 'lib/hooks/useTraktGeometri.ts'), 'utf8');
