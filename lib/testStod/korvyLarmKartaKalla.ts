// Körvyns larm och maskinpil på kartan (fällningscirkel, larmringar, puls, maskin-source) bor sedan uppdelningen (steg 3E-2) i lib/hooks/useKorvyLarmKarta.ts,
// inte i components/planering/PlannerKarna.tsx. Källvakter som tidigare sökte effekterna i sidan läser sidan + denna text.
import fs from 'node:fs';
import path from 'node:path';

export const KORVY_LARMKARTA_KALLA: string = fs.readFileSync(path.join(process.cwd(), 'lib/hooks/useKorvyLarmKarta.ts'), 'utf8');
