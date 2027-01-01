// (ObjektValjare är inte med: /maskin visar den innan maskinläget startat, så den är statisk i kärnan.)
// De planeringsdelar som kärnan (components/planering/PlannerKarna.tsx) laddar lazy. EN lista: kärnan importerar dem med next/dynamic,
// PlaneringsVy förladdar dem efter montering så första öppningen inte väntar på nätet, och /maskin laddar dem aldrig (de visas bara i planeringsläget).
export const PLANERINGS_DELAR: ReadonlyArray<() => Promise<unknown>> = [
  () => import('@/app/planering/volym-panel'),
  () => import('@/components/planering/LinjeRedList'),
];

/** Förladdar delarna (best effort, aldrig ett fel). Anropas av PlaneringsVy en stund efter montering. */
export function forladdaPlaneringsDelar(): void {
  for (const ladda of PLANERINGS_DELAR) {
    try { void ladda().catch(() => {}); } catch { /* */ }
  }
}

export const FORLADDA_EFTER_MS = 2500;
