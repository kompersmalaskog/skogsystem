import { describe, expect, it } from 'vitest';
import { larmSynlighet, lasFonster, SYNLIGHET_KOLUMNER } from './synlighet';

const f = (synligt: boolean | null, fokus: boolean | null) => ({ synligt, fokus });

describe('larmSynlighet: syntes larmet för föraren?', () => {
  it('stora kartan, huvudfönstret synligt och i fokus: syntes', () => {
    expect(larmSynlighet({ miniOppen: false, kartaIMini: false }, f(true, true))).toEqual({ app_syntes: true, fonster_synligt: true, fonster_aktivt: true, minikarta_oppen: false, karta_i_mini: false });
  });
  it('Opti ligger över (fönstret dolt): kortet ritades men syntes inte', () => {
    expect(larmSynlighet({ miniOppen: false, kartaIMini: false }, f(false, false)).app_syntes).toBe(false);
  });
  it('fönstret synligt men utan fokus räknas inte som sett (hellre "syntes inte" för mycket)', () => {
    const r = larmSynlighet({ miniOppen: false, kartaIMini: false }, f(true, false));
    expect(r.app_syntes).toBe(false); expect(r.fonster_synligt).toBe(true); expect(r.fonster_aktivt).toBe(false);
  });
  it('kartan i minifönstret: syntes, trots att huvudfönstret är dolt (Picture-in-Picture ligger överst)', () => {
    const r = larmSynlighet({ miniOppen: true, kartaIMini: true }, f(false, false));
    expect(r).toEqual({ app_syntes: true, fonster_synligt: false, fonster_aktivt: false, minikarta_oppen: true, karta_i_mini: true });
  });
  it('minifönstret öppet men kartan i stora fönstret: stora fönstrets läge avgör, och att mini är öppet sparas ändå', () => {
    const r = larmSynlighet({ miniOppen: true, kartaIMini: false }, f(false, false));
    expect(r.app_syntes).toBe(false); expect(r.minikarta_oppen).toBe(true); expect(r.karta_i_mini).toBe(false);
  });
  it('kartaIMini utan öppet fönster är ingen karta i mini (flaggorna kan hinna före)', () => {
    expect(larmSynlighet({ miniOppen: false, kartaIMini: true }, f(true, true)).karta_i_mini).toBe(false);
  });
  it('okänt läge är null, aldrig ett gissat ja — men ett känt nej räcker för "syntes inte"', () => {
    expect(larmSynlighet({ miniOppen: false, kartaIMini: false }, f(null, null)).app_syntes).toBeNull();
    expect(larmSynlighet({ miniOppen: false, kartaIMini: false }, f(true, null)).app_syntes).toBeNull();
    expect(larmSynlighet({ miniOppen: false, kartaIMini: false }, f(false, null)).app_syntes).toBe(false);
    expect(larmSynlighet({ miniOppen: false, kartaIMini: false }, f(null, false)).app_syntes).toBe(false);
  });
  it('lasFonster läser dokumentet, och en läsning som kastar blir null', () => {
    expect(lasFonster({ visibilityState: 'visible', hasFocus: () => true })).toEqual(f(true, true));
    expect(lasFonster({ visibilityState: 'hidden', hasFocus: () => false })).toEqual(f(false, false));
    expect(lasFonster({ visibilityState: 'visible', hasFocus: () => { throw new Error('nej'); } } as any)).toEqual(f(true, null));
    expect(lasFonster(null)).toEqual(f(null, null));
  });
  it('kolumnlistan är exakt de fem som migrationen lägger till', () => {
    expect([...SYNLIGHET_KOLUMNER].sort()).toEqual(['app_syntes', 'fonster_synligt', 'fonster_aktivt', 'karta_i_mini', 'minikarta_oppen'].sort());
  });
});
