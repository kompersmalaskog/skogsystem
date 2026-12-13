import { describe, it, expect } from 'vitest';
import { vardeminskningUrOffert, offertGrund } from './offertVardeminskning';

const mellan = (s: string) => s.replace(/[  ]/g, ' ');

describe('vardeminskningUrOffert', () => {
  it('H8E: (3 795 000 − 2 200 000) / 5 600 = 285', () => {
    expect(vardeminskningUrOffert({ nypris: 3795000, inbytespris: 2200000, inbyte_timmar: 5600 })).toBe(285);
  });
  it('Elephant King: (4 780 000 − 2 400 000) / 7 600 = 313', () => {
    expect(vardeminskningUrOffert({ nypris: 4780000, inbytespris: 2400000, inbyte_timmar: 7600 })).toBe(313);
  });
  it('null utan timmar, utan nypris eller när inbytet är större än nypriset', () => {
    expect(vardeminskningUrOffert({ nypris: 4780000, inbytespris: 2400000, inbyte_timmar: null })).toBeNull();
    expect(vardeminskningUrOffert({ nypris: 0, inbytespris: 0, inbyte_timmar: 100 })).toBeNull();
    expect(vardeminskningUrOffert({ nypris: 100, inbytespris: 200, inbyte_timmar: 100 })).toBeNull();
  });
  it('strängar från formuläret går bra', () => {
    expect(vardeminskningUrOffert({ nypris: '3795000', inbytespris: '', inbyte_timmar: '10000' })).toBe(380);
  });
});

describe('offertGrund', () => {
  it('säger vad talet bygger på', () => {
    expect(mellan(offertGrund({ nypris: 4780000, inbytespris: 2400000, inbyte_timmar: 7600 }))).toBe('4 780 000 − 2 400 000 kr, 7 600 timmar');
  });
});
