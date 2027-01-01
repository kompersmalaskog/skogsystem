// Körvyns kartlager och synlighet bor sedan uppdelningen (steg 3E-1) i lib/hooks/useKorvyKartlager.ts, inte i components/planering/PlannerKarna.tsx.
// Källvakter som tidigare sökte effekterna (whitelist, skyddsdefer, planspår, rollfärger, spårtoggles, terräng) i sidan läser sidan + denna text.
import fs from 'node:fs';
import path from 'node:path';

export const KORVY_KARTLAGER_KALLA: string = fs.readFileSync(path.join(process.cwd(), 'lib/hooks/useKorvyKartlager.ts'), 'utf8');
