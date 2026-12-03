import { describe, it, expect } from 'vitest';
import { beslutaSida, maskinAdress, planeringAdress, arKartSida, MASKIN_SIDA, PLANERING_SIDA } from './maskinAdress';

describe('beslutaSida — vilken adress en enhet ska ha', () => {
  it('maskinenhet på /planering → /maskin', () => {
    expect(beslutaSida({ sokvag: PLANERING_SIDA, enhetMaskinId: 'A130743', som: null })).toEqual({ typ: 'till', sokvag: MASKIN_SIDA });
  });
  it('enhet utan maskin på /planering stannar (telefon, planerare, vanlig dator)', () => {
    expect(beslutaSida({ sokvag: PLANERING_SIDA, enhetMaskinId: null, som: null })).toEqual({ typ: 'stanna' });
    expect(beslutaSida({ sokvag: PLANERING_SIDA, enhetMaskinId: '  ', som: null })).toEqual({ typ: 'stanna' });
  });
  it('maskinenhet på /maskin stannar', () => {
    expect(beslutaSida({ sokvag: MASKIN_SIDA, enhetMaskinId: 'R64428', som: null })).toEqual({ typ: 'stanna' });
  });
  it('/maskin utan maskin och utan ?som= → /planering (en telefon som öppnat /maskin)', () => {
    expect(beslutaSida({ sokvag: MASKIN_SIDA, enhetMaskinId: null, som: null })).toEqual({ typ: 'till', sokvag: PLANERING_SIDA });
  });
  it('testläget (?som=) rörs aldrig, vare sig enheten är maskin eller inte', () => {
    expect(beslutaSida({ sokvag: MASKIN_SIDA, enhetMaskinId: null, som: 'A030353' })).toEqual({ typ: 'stanna' });
    expect(beslutaSida({ sokvag: MASKIN_SIDA, enhetMaskinId: 'R64428', som: 'A030353' })).toEqual({ typ: 'stanna' });
    expect(beslutaSida({ sokvag: PLANERING_SIDA, enhetMaskinId: 'R64428', som: 'A030353' })).toEqual({ typ: 'stanna' });
  });
  it('beslutet är stabilt: två beslut i rad ger aldrig en omdirigeringsslinga', () => {
    for (const maskin of [null, 'A130743']) for (const sokvag of [PLANERING_SIDA, MASKIN_SIDA]) {
      const b = beslutaSida({ sokvag, enhetMaskinId: maskin, som: null });
      if (b.typ === 'till') expect(beslutaSida({ sokvag: b.sokvag, enhetMaskinId: maskin, som: null })).toEqual({ typ: 'stanna' });
    }
  });
});

describe('adresser', () => {
  it('maskinAdress behåller query och hash', () => {
    expect(maskinAdress('?objekt=abc&maskinmeny=1', '#x')).toBe('/maskin?objekt=abc&maskinmeny=1#x');
    expect(maskinAdress()).toBe('/maskin');
    expect(planeringAdress('?objekt=abc')).toBe('/planering?objekt=abc');
  });
  it('arKartSida känner igen båda', () => {
    expect(arKartSida('/planering')).toBe(true);
    expect(arKartSida('/maskin')).toBe(true);
    expect(arKartSida('/maskin-service')).toBe(false);
    expect(arKartSida('/arbetsrapport')).toBe(false);
  });
});
