// Skotarlägets lass-UI bor sedan uppdelningen (steg 3C) i components/maskin/KorvyLass.tsx, inte i components/planering/PlannerKarna.tsx.
// Källvakter som tidigare sökte lass-radernas JSX i sidan läser sidan + denna text.
import fs from 'node:fs';
import path from 'node:path';

export const KORVY_LASS_KALLA: string = fs.readFileSync(path.join(process.cwd(), 'components/maskin/KorvyLass.tsx'), 'utf8');
