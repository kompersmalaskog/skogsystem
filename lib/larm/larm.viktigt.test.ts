// VIKTIGT I LARMLOGIKEN (2026-12-04): stegaLarm med Viktigt-rader. En markering som annars aldrig larmar (Info-not, Manuell fällning) larmar vid närmande, med ljud, ring och orange färg,
// och Viktigt-raden följer med både i det stora kortet och i "+ Namn"-raden.
import { describe, expect, it } from 'vitest';
import { TOMT_LARM, stegaLarm, type LarmObjekt } from './larm';
import { FARG_VIKTIGT } from './grupper';

const not = (d: number, extra: Partial<LarmObjekt> = {}): LarmObjekt => ({ id: 'not', kalla: 'symbol', grupp: 'info', namn: 'Info', typ: 'note', hash: 'h', avstandM: d, ...extra });
const fall = (d: number, extra: Partial<LarmObjekt> = {}): LarmObjekt => ({ id: 'fall', kalla: 'symbol', grupp: 'att_gora', namn: 'Manuell fällning', typ: 'manualfelling', hash: 'h', avstandM: d, ...extra });
const steg = (objekt: LarmObjekt[]) => stegaLarm({ objekt, kvitt: new Map(), forareId: 'F', state: TOMT_LARM, nuMs: 0 });

describe('Info-not med Viktigt', () => {
  it('utan Viktigt: kortet visas men tyst, utan ring-färg ur Viktigt', () => {
    const u = steg([not(30)]);
    expect(u.kort?.id).toBe('not'); expect(u.ljud).toBeNull();
  });
  it('med Viktigt: kort, ETT ljud och orange färg (Info är mörk och syns inte på kartan)', () => {
    const u = steg([not(30, { viktigt: 'Stäng grinden' })]);
    expect(u.kort?.viktigt).toBe('Stäng grinden'); expect(u.kort?.farg).toBe(FARG_VIKTIGT);
    expect(u.ljud).toBe('nara');
  });
  it('en ring lyser i orange runt det som larmar', () => {
    const u = steg([not(30, { viktigt: 'Stäng grinden' })]);
    expect(u.ringar).toHaveLength(1); expect(u.ringar[0].farg).toBe(FARG_VIKTIGT);
  });
});

describe('Manuell fällning med Viktigt', () => {
  it('får en ring när man är nära (annars ingen — den larmar aldrig utan Viktigt)', () => {
    expect(steg([fall(30)]).ringar).toHaveLength(0);
    expect(steg([fall(30, { viktigt: 'Fäll inte här' })]).ringar).toHaveLength(1);
  });
});

describe('flera larm samtidigt', () => {
  it('Viktigt följer med i "+ Namn"-raden', () => {
    const u = steg([not(10, { id: 'a', viktigt: 'Allt ska vara kvar' }), fall(20, { id: 'b', viktigt: 'Kör inte in i hänsynsområdet' })]);
    const alla = [u.kort, ...u.fler];
    expect(alla.map((x) => x?.viktigt).sort()).toEqual(['Allt ska vara kvar', 'Kör inte in i hänsynsområdet']);
    expect(u.fler[0].viktigt).toBeTruthy();
  });
  it('Manuell fällning utan Viktigt larmar inte alls', () => {
    const u = steg([fall(20)]);
    expect(u.kort).toBeNull(); expect(u.ljud).toBeNull();
  });
});
