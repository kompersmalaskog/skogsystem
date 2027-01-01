// Plus-menyn och lagerpanelen (lagerlistan, plusradens katalog, dockan, Symboler/Rita & mät/Lager-flikarna och trycken på plusraden) bor sedan uppdelningen
// (steg 4L) i lib/hooks/usePlusMeny.tsx, inte i components/planering/PlannerKarna.tsx. Källvakter som tidigare sökte raderna i sidan läser sidan + denna text.
import fs from 'node:fs';
import path from 'node:path';

export const PLUS_MENY_KALLA: string = fs.readFileSync(path.join(process.cwd(), 'lib/hooks/usePlusMeny.tsx'), 'utf8');
