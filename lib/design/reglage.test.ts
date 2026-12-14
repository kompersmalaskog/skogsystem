import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { REGLAGE_CSS, REGLAGE_KLASS, reglageProcent, reglageStil } from './reglage';

describe('reglage: samma utseende i alla webbläsare', () => {
  it('styr spår, ifylld del och tumme för BÅDE webkit och Firefox', () => {
    for (const d of [
      '::-webkit-slider-runnable-track', '::-webkit-slider-thumb',
      '::-moz-range-track', '::-moz-range-progress', '::-moz-range-thumb',
    ]) expect(REGLAGE_CSS).toContain(`.${REGLAGE_KLASS}${d}`);
  });
  it('nollar webbläsarens eget utseende (annars blir det en vit ruta i Firefox)', () => {
    expect(REGLAGE_CSS).toMatch(/appearance: none/);
    expect(REGLAGE_CSS).toMatch(/background: transparent/);
  });
  it('procent klamras och --fyll sätts', () => {
    expect(reglageProcent(50, 0, 100)).toBe(50);
    expect(reglageProcent(-5, 0, 100)).toBe(0);
    expect(reglageProcent(500, 0, 100)).toBe(100);
    expect(reglageProcent(1, 1, 1)).toBe(0);
    expect((reglageStil(40) as Record<string, string>)['--fyll']).toBe('40%');
  });
  it('lagerpanelens reglage använder klassen och stilen', () => {
    const k = readFileSync('components/planering/PlusArk.tsx', 'utf8');
    expect(k).toContain('className={REGLAGE_KLASS}');
    expect(k).toContain('<style>{REGLAGE_CSS}</style>');
    expect(k).not.toMatch(/accentColor/);
  });
});
