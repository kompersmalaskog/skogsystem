'use client'

// PlaneringsVy — det som bara körs i planeringsläget (steg 4N-3b/c, bara flytt ur components/planering/PlannerKarna.tsx).
// Grinden finns i enhetens egen text: `!klarGaller` (klarGaller = planerare + objekt under planering + inte körvy + inte maskinläge) och `testlage`.
// Ordagrant den gamla effekten; sidan äger tillståndet. Hooken anropas där effekten stod, så ordningen i PlannerPage är oförändrad.
import { useEffect } from 'react'

export interface PlaneringsKvarSparIn {
  klarDataKlart: boolean
  klarFalt: any
  klarGaller: boolean
  klarHook: any
  klarStatus: any
  testlage: any
}
export function usePlaneringsKvarSpar({ klarDataKlart, klarFalt, klarGaller, klarHook, klarStatus, testlage }: PlaneringsKvarSparIn) {
  // Antalet sparas som en ögonblicksbild på objektet så objektlistorna kan visa "N kvar" utan att läsa markeringar för varje objekt.
  useEffect(() => {
    if (!klarGaller || !klarDataKlart || testlage) return;
    if (klarFalt.klarKvarAntal === klarStatus.antalKvar) return;
    const t = setTimeout(() => { void klarHook.spara({ klarKvarAntal: klarStatus.antalKvar }, true); }, 1500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [klarGaller, klarDataKlart, klarStatus.antalKvar, klarFalt.klarKvarAntal, testlage]);
}
