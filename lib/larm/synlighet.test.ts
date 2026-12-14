import { describe, expect, it } from 'vitest';
import { appSyntesMatt, larmSynlighet, lasFonster, matLarmRitning, SYNLIGHET_KOLUMNER } from './synlighet';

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
  it('kartan i minifönstret: INTE längre antaget (Martin 2026-12-14) — null tills sidan mätt om raden ritades; huvudfönstrets läge sparas som fakta', () => {
    const r = larmSynlighet({ miniOppen: true, kartaIMini: true }, f(false, false));
    expect(r).toEqual({ app_syntes: null, fonster_synligt: false, fonster_aktivt: false, minikarta_oppen: true, karta_i_mini: true });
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
  it('kolumnlistan är de fem från synlighetsmigrationen + de tre från mätningen', () => {
    expect([...SYNLIGHET_KOLUMNER].sort()).toEqual(['app_syntes', 'fonster_synligt', 'fonster_aktivt', 'karta_i_mini', 'minikarta_oppen', 'dokument_synligt', 'rad_ritad', 'ram_ritad'].sort());
  });
});

const dok = (synlig: string, finns: string[]) => ({ visibilityState: synlig, querySelector: (sel: string) => (finns.some((x) => sel.includes(x)) ? {} : null) });
const mini = { miniOppen: true, kartaIMini: true };

describe('app_syntes MÄTT: sant bara om dokumentet är synligt OCH larmraden finns i dess DOM', () => {
  it('minifönstret synligt och raden i DOM: syntes', () => {
    const m = matLarmRitning(dok('visible', ['mini-larm-rad', 'data-larm-ram']), true);
    expect(m).toEqual({ dokument_synligt: true, rad_ritad: true, ram_ritad: true });
    expect(appSyntesMatt(larmSynlighet(mini, f(false, false)), m)).toBe(true);
  });
  it('det uppfällda kortet räknas som rad', () => {
    expect(matLarmRitning(dok('visible', ['mini-larm-oppen']), true).rad_ritad).toBe(true);
  });
  it('minifönstret dolt: syntes inte, trots att raden ritades', () => {
    const m = matLarmRitning(dok('hidden', ['mini-larm-rad']), true);
    expect(appSyntesMatt(larmSynlighet(mini, f(true, true)), m)).toBe(false);
  });
  it('raden ritades inte (kortet var kvitterat eller kartan saknades): syntes inte', () => {
    const m = matLarmRitning(dok('visible', []), true);
    expect(m.rad_ritad).toBe(false);
    expect(appSyntesMatt(larmSynlighet(mini, f(true, true)), m)).toBe(false);
  });
  it('okänt dokument eller läsning som kastar: null, aldrig ett gissat ja', () => {
    expect(matLarmRitning(null, true)).toEqual({ dokument_synligt: null, rad_ritad: null, ram_ritad: null });
    const trasig = { get visibilityState(): string { throw new Error('x'); }, querySelector: () => { throw new Error('y'); } };
    const m = matLarmRitning(trasig as any, true);
    expect(m).toEqual({ dokument_synligt: null, rad_ritad: null, ram_ritad: null });
    expect(appSyntesMatt(larmSynlighet(mini, f(true, true)), m)).toBeNull();
  });
  it('stora kartan: kortet mäts mot [larm-kort]; en rad som inte ritades (instruktionen hade platsen) syntes inte, annars gäller fönstrets läge som förut', () => {
    const stor = { miniOppen: false, kartaIMini: false };
    expect(matLarmRitning(dok('visible', ['larm-kort']), false).rad_ritad).toBe(true);
    expect(appSyntesMatt(larmSynlighet(stor, f(true, true)), matLarmRitning(dok('visible', ['larm-kort']), false))).toBe(true);
    expect(appSyntesMatt(larmSynlighet(stor, f(true, true)), matLarmRitning(dok('visible', []), false))).toBe(false);
    expect(appSyntesMatt(larmSynlighet(stor, f(false, false)), matLarmRitning(dok('visible', ['larm-kort']), false))).toBe(false);
  });
});
