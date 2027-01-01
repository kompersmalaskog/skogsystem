// Körordningens kartkod (nu-vägens täckning, kor-source, KorPilAnim, "vägen blir grå av sig själv") bor sedan uppdelningen (steg 4C) i lib/hooks/useKorordningKarta.ts,
// inte i components/planering/PlannerKarna.tsx. Källvakter som tidigare sökte raderna i sidan läser sidan + denna text.
import fs from 'node:fs';
import path from 'node:path';

export const KORORDNING_KARTA_KALLA: string = fs.readFileSync(path.join(process.cwd(), 'lib/hooks/useKorordningKarta.ts'), 'utf8');
