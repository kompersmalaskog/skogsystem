// Felklassningen i egenkontrollens kö: vad som är "försök igen" (nät, session) och vad som är "ge upp och säg det" (låset, behörighet).
// Fel åt fel håll är dyrt: ett nätfel som ger upp kastar förarens svar, ett låsfel som försöker igen hänger för evigt.
import { describe, it, expect } from 'vitest';
import { arBestaendeDbFel, felText, storageUtfall } from './egenkontrollKoKopplad';

describe('databasens fel', () => {
  it('nät, tidsgräns och sessionen är tillfälliga — försök igen', () => {
    expect(arBestaendeDbFel({ code: '', message: 'TypeError: Failed to fetch' })).toBe(false);
    expect(arBestaendeDbFel({ code: '', message: 'Load failed' })).toBe(false);
    expect(arBestaendeDbFel({ code: 'PGRST301', message: 'JWT expired' })).toBe(false);
    expect(arBestaendeDbFel({ code: '57014', message: 'canceling statement due to statement timeout' })).toBe(false);
    expect(arBestaendeDbFel({ code: '08006', message: 'connection failure' })).toBe(false);
    expect(arBestaendeDbFel(null)).toBe(false);
  });

  it('låset (check_violation), behörighet och triggerfel ger upp', () => {
    expect(arBestaendeDbFel({ code: '23514', message: 'Egenkontrollen ar avslutad och kan inte andras' })).toBe(true);
    expect(arBestaendeDbFel({ code: '42501', message: 'permission denied' })).toBe(true);
    expect(arBestaendeDbFel({ code: 'P0001', message: 'x' })).toBe(true);
  });

  it('texten till föraren: låset känns igen på ordet, inte på koden (andra CHECK delar 23514)', () => {
    expect(felText({ code: '23514', message: 'Egenkontrollen ar avslutad och kan inte andras' })).toBe('Rundan är avslutad och går inte att ändra.');
    expect(felText({ code: '23514', message: 'new row violates check constraint "status_och_besvarad_hanger_ihop"' })).toContain('status_och_besvarad');
    expect(felText({ code: '42501', message: 'permission denied' })).toBe('Du har inte behörighet att ändra rundan.');
  });
});

describe('lagringens fel (fotot)', () => {
  it('"finns redan" = förra försöket kom fram', () => {
    expect(storageUtfall(null)).toBe('ok');
    expect(storageUtfall({ statusCode: '409', message: 'The resource already exists' })).toBe('ok');
  });
  it('nät och okända serverfel försöker igen', () => {
    expect(storageUtfall({ message: 'Failed to fetch' })).toBe('igen');
    expect(storageUtfall({ statusCode: 500, message: 'Internal' })).toBe('igen');
    expect(storageUtfall({ statusCode: 400, message: 'jwt expired' })).toBe('igen');
  });
  it('policyn (avslutad runda), för stort och fel typ ger upp med en text', () => {
    expect(storageUtfall({ statusCode: 403, message: 'new row violates row-level security policy' })).toEqual({ fel: 'Rundan är avslutad — fotot går inte att lägga till.' });
    expect(storageUtfall({ statusCode: 413, message: 'Payload too large' })).toEqual({ fel: 'Fotot är för stort.' });
  });
});
