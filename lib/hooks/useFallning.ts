// Fällningscirkelns bedömning för körvyn (bara skördaren). Tyst: ingen ljud, inget kort. Reglerna ligger i lib/larm/fallning.
'use client';

import type { GpsLive } from '../gpsLive';
import { bedomFallning, fallningKandidater, NEUTRAL, type FallningIn, type FallningUtfall } from '../larm/fallning';
import { useGpsAvledd } from './useGpsLive';

export interface UseFallningIn extends Omit<FallningIn, 'pos'> {
  /** Körvyn är på OCH maskinen är en skördare (inte skotarläget). */
  aktiv: boolean;
  /** GPS-butiken (lib/gpsLive): bedömningen räknas vid varje fix, men sidan renderas om först när RESULTATET (färg, orsaker) ändras. */
  gps: GpsLive;
}

// Jämförs på det sidan visar: gruppens färg och vilka objekt som orsakar den. Avståndet till objekten (`avstandM`, rå meter) ändras vid varje fix och läses av ingen utanför lib/larm —
// skulle det ingå renderades sidan om vid varje fix så länge något skyddsvärt ligger inom 30 m.
const likaUtfall = (a: FallningUtfall, b: FallningUtfall): boolean =>
  a === b || (a.grupp === b.grupp && a.farg === b.farg && a.opacitet === b.opacitet
    && a.orsaker.length === b.orsaker.length && a.orsaker.every((o, i) => o.id === b.orsaker[i].id && o.grupp === b.orsaker[i].grupp && o.namn === b.orsaker[i].namn));

export function useFallning(inp: UseFallningIn): FallningUtfall {
  const { aktiv, markers, svgToLatLon, vida, gps } = inp;
  return useGpsAvledd(gps, () => {
    const pos = gps.pos();
    if (!aktiv || !pos) return NEUTRAL;
    return bedomFallning(fallningKandidater({ pos, markers, svgToLatLon, vida }));
  }, likaUtfall);
}
