import { describe, expect, it } from 'vitest';
import { giltigtBesiktningsDatum, hjulVy, kravBesiktning, harHjul } from './vy';
import type { Resurs } from '@/lib/kontroller-format';

const IDAG = '2026-12-09';

describe('giltigtBesiktningsDatum', () => {
  it('ett riktigt kalenderdatum, passerat eller framtida, är giltigt', () => {
    expect(giltigtBesiktningsDatum('2027-03-31', IDAG)).toBe(true);
    expect(giltigtBesiktningsDatum('2026-09-01', IDAG)).toBe(true);
    expect(giltigtBesiktningsDatum('2026-12-09', IDAG)).toBe(true);
  });
  it('inget som inte finns i kalendern', () => {
    for (const d of ['2027-02-30', '2027-13-01', '2027-00-10', '', 'imorgon', '2027-3-1', '31/03/2027']) {
      expect(giltigtBesiktningsDatum(d, IDAG)).toBe(false);
    }
    expect(giltigtBesiktningsDatum('2028-02-29', IDAG)).toBe(true); // skottår
    expect(giltigtBesiktningsDatum('2027-02-29', IDAG)).toBe(false);
  });
  it('gränserna: år 2000 och tre år fram, inte längre', () => {
    expect(giltigtBesiktningsDatum('2000-01-01', IDAG)).toBe(true);
    expect(giltigtBesiktningsDatum('1999-12-31', IDAG)).toBe(false);
    expect(giltigtBesiktningsDatum('2029-12-09', IDAG)).toBe(true);
    expect(giltigtBesiktningsDatum('2029-12-10', IDAG)).toBe(false);
  });
});

describe('vilka fordon som har besiktning och vinterhjul', () => {
  it('bil, lastbil och släp — varken maskin eller tank', () => {
    for (const t of ['bil', 'lastbil', 'slap'] as const) { expect(kravBesiktning(t)).toBe(true); expect(harHjul(t)).toBe(true); }
    for (const t of ['maskin', 'cistern'] as const) { expect(kravBesiktning(t)).toBe(false); expect(harHjul(t)).toBe(false); }
    expect(kravBesiktning(null)).toBe(false);
  });
});

const r = (over: Partial<Resurs>) => ({ id: 'x', namn: 'X', typ: 'bil', ...over }) as Resurs;

describe('hjulVy — det som sparas går att läsa', () => {
  it('Ja, Nej och ej angivet är tre olika saker — ej angivet blir aldrig "Nej"', () => {
    expect(hjulVy(r({ har_vinterhjul: true }))!.vinterhjul).toBe('Ja');
    expect(hjulVy(r({ har_vinterhjul: false }))!.vinterhjul).toBe('Nej');
    expect(hjulVy(r({ har_vinterhjul: null }))!.vinterhjul).toBe('Inte angivet');
    expect(hjulVy(r({}))!.vinterhjul).toBe('Inte angivet');
  });
  it('förvaringen visas när den är skriven; Ja utan förvaring säger det; Nej utan förvaring visar ingen rad', () => {
    expect(hjulVy(r({ har_vinterhjul: true, hjul_forvaring: ' Maskinhallen ' }))!.forvaring).toBe('Maskinhallen');
    expect(hjulVy(r({ har_vinterhjul: true, hjul_forvaring: '' }))!.forvaring).toBe('Inte angivet');
    expect(hjulVy(r({ har_vinterhjul: false }))!.forvaring).toBeNull();
    expect(hjulVy(r({ har_vinterhjul: null, hjul_forvaring: 'Hylla 2' }))!.forvaring).toBe('Hylla 2');
  });
  it('maskin och tank har ingen', () => {
    expect(hjulVy(r({ typ: 'maskin', har_vinterhjul: true }))).toBeNull();
    expect(hjulVy(r({ typ: 'cistern' }))).toBeNull();
  });
});
