/**
 * Reglage (input range) som ser likadant ut i Chrome, Safari och Firefox.
 *
 * Förut styrdes bara tummen (webkit) och spåret var webbläsarens eget med
 * `accent-color` — i Firefox blev det en vit ruta. Här är ALLA delar satta för
 * båda motorerna: spår (`::-webkit-slider-runnable-track` / `::-moz-range-track`),
 * ifylld del (`::-moz-range-progress`; webkit ritas med gradienten ur `--fyll`)
 * och tumme. Ändra utseendet HÄR, aldrig i en vy.
 *
 * Använd: `<style>{REGLAGE_CSS}</style>` en gång och `className={REGLAGE_KLASS}` +
 * `style={reglageStil(procent)}` på inputen (procent = var på spåret värdet står).
 */
import type { CSSProperties } from 'react';
import { FARG, TRAFFYTA } from '@/lib/design/tokens';

export const REGLAGE_KLASS = 'ss-reglage';

const SPAR_H = 4;
const TUMME = 24;
const SPAR_TOM = 'rgba(255,255,255,0.22)';

export const REGLAGE_CSS = `
.${REGLAGE_KLASS} {
  -webkit-appearance: none; appearance: none;
  background: transparent; margin: 0; padding: 0;
  height: ${TRAFFYTA.min}px; width: 100%; cursor: pointer;
}
.${REGLAGE_KLASS}:focus { outline: none; }
.${REGLAGE_KLASS}:focus-visible::-webkit-slider-thumb { box-shadow: 0 0 0 3px rgba(255,255,255,0.35), 0 1px 3px rgba(0,0,0,0.5); }
.${REGLAGE_KLASS}:focus-visible::-moz-range-thumb { box-shadow: 0 0 0 3px rgba(255,255,255,0.35), 0 1px 3px rgba(0,0,0,0.5); }
/* webkit (Chrome, Safari): ifylld del via gradienten ur --fyll */
.${REGLAGE_KLASS}::-webkit-slider-runnable-track {
  height: ${SPAR_H}px; border-radius: ${SPAR_H}px; border: none;
  background: linear-gradient(to right, ${FARG.text} 0, ${FARG.text} var(--fyll, 50%), ${SPAR_TOM} var(--fyll, 50%), ${SPAR_TOM} 100%);
}
.${REGLAGE_KLASS}::-webkit-slider-thumb {
  -webkit-appearance: none; appearance: none;
  width: ${TUMME}px; height: ${TUMME}px; border-radius: 50%; border: none;
  background: ${FARG.text}; margin-top: ${-(TUMME - SPAR_H) / 2}px;
  box-shadow: 0 1px 3px rgba(0,0,0,0.5);
}
/* Firefox */
.${REGLAGE_KLASS}::-moz-range-track {
  height: ${SPAR_H}px; border-radius: ${SPAR_H}px; border: none; background: ${SPAR_TOM};
}
.${REGLAGE_KLASS}::-moz-range-progress {
  height: ${SPAR_H}px; border-radius: ${SPAR_H}px; background: ${FARG.text};
}
.${REGLAGE_KLASS}::-moz-range-thumb {
  width: ${TUMME}px; height: ${TUMME}px; border-radius: 50%; border: none;
  background: ${FARG.text}; box-shadow: 0 1px 3px rgba(0,0,0,0.5);
}
`;

/** Var på spåret värdet står, 0–100 (klamrat). */
export function reglageProcent(varde: number, min: number, max: number): number {
  if (!(max > min)) return 0;
  return Math.max(0, Math.min(100, ((varde - min) / (max - min)) * 100));
}

export function reglageStil(procent: number): CSSProperties {
  return { ['--fyll' as string]: `${procent}%`, touchAction: 'pan-y' } as CSSProperties;
}
