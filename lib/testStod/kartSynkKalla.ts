// Källtext för markerings-, linje- och zonsynkens hooks (flyttade ur components/planering/PlannerKarna.tsx, steg 4F-4) så att källvakter som förut läste sidan kan läsa den flyttade koden.
import fs from 'node:fs';
import path from 'node:path';

/** Allt som 4F-4 flyttade: lines-/backvag-source, basvägsnumreringen, zones-/grans-/yta-nr-source, markers-source, arrows-source samt trad-/korupp-source. */
export const KART_SYNK_KALLA = fs.readFileSync(path.join(process.cwd(), 'lib/hooks/useKartSynk.ts'), 'utf8');
