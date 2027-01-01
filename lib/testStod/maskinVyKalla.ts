// MaskinVy-delarna (steg 4N-3b/c) bor i lib/hooks/useMaskinVy.ts (hooks) och components/maskin/MaskinVyDelar.tsx (JSX), inte i components/planering/PlannerKarna.tsx.
// Den enda grindade PlaneringsVy-delen bor i lib/hooks/usePlaneringsVy.ts. Källvakter som tidigare sökte raderna i sidan läser sidan + dessa texter.
import fs from 'node:fs';
import path from 'node:path';

const las = (p: string): string => fs.readFileSync(path.join(process.cwd(), p), 'utf8');
export const MASKIN_VY_HOOKS_KALLA: string = las('lib/hooks/useMaskinVy.ts');
export const MASKIN_VY_JSX_KALLA: string = las('components/maskin/MaskinVyDelar.tsx');
export const PLANERINGS_VY_KALLA: string = las('lib/hooks/usePlaneringsVy.ts');
export const MASKIN_VY_KALLA: string = MASKIN_VY_HOOKS_KALLA + '\n' + MASKIN_VY_JSX_KALLA + '\n' + PLANERINGS_VY_KALLA;
