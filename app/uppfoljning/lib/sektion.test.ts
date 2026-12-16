import { describe, it, expect } from 'vitest';
import { sektionAv, kvarM3 } from './sektion';
import { svenskIdag } from './datum';
import type { UppfoljningObjekt } from './transform';

// Minimal trakt — bara fälten sektionAv/kvarM3 läser. Resten defaultar.
function trakt(p: Partial<UppfoljningObjekt>): UppfoljningObjekt {
  return {
    egenSkotning: false,
    externSkotning: false,
    skordningAvslutad: false,
    skotningAvslutad: false,
    skordareLastDate: null,
    antalLass: 0,
    sistaAvverkning: null,
    volymSkordare: 0,
    volymSkotare: 0,
    ...p,
  } as unknown as UppfoljningObjekt;
}

describe('sektionAv — egen skotning', () => {
  it('egen skotning + skördningen pågår → egen sektion (inte bland det som ska skotas)', () => {
    const o = trakt({ egenSkotning: true, skordningAvslutad: false, skordareLastDate: svenskIdag(), volymSkordare: 62 });
    expect(sektionAv(o)).toBe('egenSkotning');
    // Virket räknas ALDRIG som vårt väntande skotningsarbete.
    expect(kvarM3(o)).toBe(0);
  });

  it('egen skotning + skördningen klar → Avslutat (utan att skotningen är gjord)', () => {
    const o = trakt({ egenSkotning: true, skordningAvslutad: true, skotningAvslutad: false, volymSkordare: 62 });
    expect(sektionAv(o)).toBe('avslutade');
  });

  it('egen skotning utan färsk skördarfil hålls kvar i egen sektion tills skördningen är klar', () => {
    const o = trakt({ egenSkotning: true, skordningAvslutad: false, skordareLastDate: '2026-01-01', volymSkordare: 62 });
    expect(sektionAv(o)).toBe('egenSkotning');
  });

  it('avslutsregeln gäller BARA egen skotning: vanlig trakt med klar skördning men oskotad → inte Avslutat', () => {
    const o = trakt({ egenSkotning: false, skordningAvslutad: true, skotningAvslutad: false, antalLass: 0, sistaAvverkning: svenskIdag(), volymSkordare: 62 });
    expect(sektionAv(o)).not.toBe('avslutade');
    expect(sektionAv(o)).toBe('oskotat');
  });

  it('vanlig trakt med färsk skördarfil och oavslutad → skördare (oförändrat)', () => {
    const o = trakt({ egenSkotning: false, skordareLastDate: svenskIdag(), volymSkordare: 62 });
    expect(sektionAv(o)).toBe('skordare');
  });
});
