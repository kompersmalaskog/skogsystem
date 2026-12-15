// Körvyns kortstapel bor sedan uppdelningen (steg 3A) i components/maskin/KorvyKort.tsx, inte i app/planering/page.tsx.
// Källvakter som tidigare sökte kortens rader i sidan läser sidan + denna text.
import fs from 'node:fs';
import path from 'node:path';

export const KORVY_KORT_KALLA: string = fs.readFileSync(path.join(process.cwd(), 'components/maskin/KorvyKort.tsx'), 'utf8');
