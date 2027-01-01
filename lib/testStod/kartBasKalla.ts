// Källtext för kartbasens hooks (flyttade ur components/planering/PlannerKarna.tsx, steg 4F) så att källvakter som förut läste sidan kan läsa den flyttade koden.
import fs from 'node:fs';
import path from 'node:path';

const las = (f: string) => fs.readFileSync(path.join(process.cwd(), f), 'utf8');

export const KARTBAS_SYNK_KALLA = las('lib/hooks/useKartBasSynk.ts');
export const KARTBAS_LAGERVISNING_KALLA = las('lib/hooks/useKartLagerVisning.ts');
/** useKartBas (steg 4N-1 del 1): kartans läge, bakgrunden, överlägg, reglage och MapLibre-tillståndet. Anropar useKartBasSynk. */
export const KARTBAS_STATE_KALLA = las('lib/hooks/useKartBas.ts');
/** useKartLagerVal (steg 4N-1 del 2): skyddslagren, Klar-symbolerna, dampaPa/hogarPa och anropet till lagervisningen. */
export const KARTLAGERVAL_KALLA = las('lib/hooks/useKartLagerVal.ts');
/** useLarmPin (steg 4N-1 del 3): larmplatsens märke på kartan — bild, källa, lager, tryck → popup, positioner. */
export const LARMPIN_KALLA = las('lib/hooks/useLarmPin.ts');
/** Allt som 4F-1 flyttade: kamerasynk, bakgrundsbyte, Vidas kartbild, WMS-/högar-/GROT-synlighet. */
export const KARTBAS_KALLA = KARTBAS_SYNK_KALLA + '\n' + KARTBAS_LAGERVISNING_KALLA;
