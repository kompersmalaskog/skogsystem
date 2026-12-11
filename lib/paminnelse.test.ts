import { describe, expect, it } from 'vitest';
import { dagarKvar, paminnelseRubrik, paminnelseSteg, paminnelseTid } from './paminnelse';

describe('påminnelsetrappan — tröskel, inte exakt dag', () => {
  it('dagarKvar räknas på datum och påverkas inte av sommartid', () => {
    expect(dagarKvar('2026-12-09', '2026-12-09')).toBe(0);
    expect(dagarKvar('2027-01-08', '2026-12-09')).toBe(30);
    expect(dagarKvar('2026-12-08', '2026-12-09')).toBe(-1);
    expect(dagarKvar('2026-04-01', '2026-03-01')).toBe(31); // över mars→april
    expect(dagarKvar('2026-11-01', '2026-10-01')).toBe(31);
  });

  it('steget är det tätaste som gäller', () => {
    expect(paminnelseSteg(31)).toBeNull();
    expect(paminnelseSteg(30)).toBe(30);
    expect(paminnelseSteg(27)).toBe(30);
    expect(paminnelseSteg(8)).toBe(30);
    expect(paminnelseSteg(7)).toBe(7);
    expect(paminnelseSteg(1)).toBe(7);
    expect(paminnelseSteg(0)).toBe(0);
    expect(paminnelseSteg(-5)).toBe(0); // utgånget och aldrig påmint: en gång
    expect(paminnelseSteg(Number.NaN)).toBeNull();
  });

  it('texten följer VERKLIGA dagar kvar, inte stegets', () => {
    expect(paminnelseTid(27).text).toBe('om 27 dagar');
    expect(paminnelseTid(1).text).toBe('om 1 dag');
    expect(paminnelseTid(0).text).toBe('idag');
    expect(paminnelseTid(-3)).toEqual({ passerat: true, text: 'för 3 dagar sedan' });
    expect(paminnelseRubrik('Besiktning', 27, 'ABC123')).toBe('Besiktning om 27 dagar — ABC123');
    expect(paminnelseRubrik('Besiktning', 0, 'ABC123')).toBe('Besiktning går ut idag — ABC123');
    expect(paminnelseRubrik('Besiktning', -1, 'ABC123')).toBe('Besiktning gick ut för 1 dag sedan — ABC123');
  });
});
