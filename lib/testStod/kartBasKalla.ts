// Källtext för kartbasens hooks (flyttade ur app/planering/page.tsx, steg 4F) så att källvakter som förut läste sidan kan läsa den flyttade koden.
import fs from 'node:fs';
import path from 'node:path';

const las = (f: string) => fs.readFileSync(path.join(process.cwd(), f), 'utf8');

export const KARTBAS_SYNK_KALLA = las('lib/hooks/useKartBasSynk.ts');
export const KARTBAS_LAGERVISNING_KALLA = las('lib/hooks/useKartLagerVisning.ts');
/** Allt som 4F-1 flyttade: kamerasynk, bakgrundsbyte, Vidas kartbild, WMS-/högar-/GROT-synlighet. */
export const KARTBAS_KALLA = KARTBAS_SYNK_KALLA + '\n' + KARTBAS_LAGERVISNING_KALLA;
