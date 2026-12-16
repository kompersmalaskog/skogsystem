// Körspårens ritning (ritaKorvySpar, redo-/historik-effekterna och andras spår) bor sedan uppdelningen (steg 4D) i lib/hooks/useKorvySpar.ts,
// inte i app/planering/page.tsx. Källvakter som tidigare sökte raderna i sidan läser sidan + denna text.
import fs from 'node:fs';
import path from 'node:path';

export const KORVY_SPAR_KALLA: string = fs.readFileSync(path.join(process.cwd(), 'lib/hooks/useKorvySpar.ts'), 'utf8');
