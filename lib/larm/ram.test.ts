import { describe, expect, it } from 'vitest';
import { FARG } from '@/lib/design/tokens';
import { LARM_RAM_FARA_YTA_FARG, larmRamFarg } from './ram';

const k = (grupp: string, farg: string) => ({ grupp: grupp as any, farg });

describe('larmRamFarg — när ligger larmramen', () => {
  it('fara: ramen ligger så länge kortet finns, utan Uppfattat (beslutet 2026-10-22 står)', () => {
    expect(larmRamFarg(k('fara', '#ff453a'), false, false)).toBe('#ff453a');
  });
  it('varning/kultur/natur med Uppfattat: ramen i larmets egen färg tills Uppfattat är tryckt', () => {
    expect(larmRamFarg(k('kultur', '#b5651d'), true, false)).toBe('#b5651d');
    expect(larmRamFarg(k('natur', '#30d158'), true, false)).toBe('#30d158');
    expect(larmRamFarg(k('blott', '#0a84ff'), true, false)).toBe('#0a84ff');
  });
  it('efter Uppfattat (kortet kvar men kvitterat) är ramen borta — utom för fara', () => {
    expect(larmRamFarg(k('kultur', '#b5651d'), false, false)).toBeNull();
    expect(larmRamFarg(k('fara', '#ff453a'), false, false)).toBe('#ff453a');
  });
  it('inget kort: ingen ram — och en fara-yta man är inne i ger röd ram utan kort (kortet visas bara en gång per inkörning)', () => {
    expect(larmRamFarg(null, false, false)).toBeNull();
    expect(larmRamFarg(null, true, false)).toBeNull();
    expect(larmRamFarg(null, false, true)).toBe(LARM_RAM_FARA_YTA_FARG);
  });
  it('fara-ytans färg är appens röda', () => { expect(LARM_RAM_FARA_YTA_FARG).toBe(FARG.rod); });
});
