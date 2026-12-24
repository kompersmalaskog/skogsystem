// Rita/Mät (figuren, mätlagret, klick- och korspekar-effekterna, "ett läge i taget") bor sedan uppdelningen (steg 4J) i lib/hooks/useRitMatLage.ts,
// inte i app/planering/page.tsx. Källvakter som tidigare sökte raderna i sidan läser sidan + denna text.
import fs from 'node:fs';
import path from 'node:path';

export const RIT_MAT_KALLA: string = fs.readFileSync(path.join(process.cwd(), 'lib/hooks/useRitMatLage.ts'), 'utf8');
