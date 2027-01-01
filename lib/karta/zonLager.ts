// Flyttad ur components/planering/PlannerKarna.tsx (uppdelningen, steg 2A) — ordagrant, ingen ändring av innehållet.
import { SNEDSTRECK_GRUPPER } from '../ytaStil';

/** Lagren som bär en egen yta: fyllning, snedstreckning (ytor man inte får köra in i) och kant. En lista för synlighet och nedtoning. */
export const ZONE_LAGER = (): string[] => ['zone-fill', ...SNEDSTRECK_GRUPPER.map((g) => `zone-hatch-${g}`), 'zone-outline-casing', 'zone-outline'];
export const arZonYta = (id: string): boolean => id === 'zone-fill' || id.startsWith('zone-hatch-');
