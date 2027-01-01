// Källtext för produktionshögarnas hook (flyttad ur components/planering/PlannerKarna.tsx, steg 4F-3) så att källvakter som förut läste sidan kan läsa den flyttade koden.
import fs from 'node:fs';
import path from 'node:path';

/** Allt som 4F-3 flyttade: högklick/multi-select (inkl. symbol-/pil-klicken i samma effekt), GROT-popup, pulsringar, hämtning + klustring, uttag-realtime, kvar att köra och ångra uttag. */
export const PRODUKTIONSHOGAR_KALLA = fs.readFileSync(path.join(process.cwd(), 'lib/hooks/useProduktionshogar.ts'), 'utf8');
