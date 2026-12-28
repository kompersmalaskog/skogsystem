import { describe, expect, it } from 'vitest';
import { fårStartaKorvy } from './korvyStart';
import { arMaskinlage } from './maskindatorStart';

describe('fårStartaKorvy — körvyn finns bara i en maskin (4N-0b)', () => {
  it('/planering utan vald maskin: aldrig', () => {
    expect(fårStartaKorvy({ maskinlage: false, maskinSom: null })).toBe(false);
    expect(fårStartaKorvy({ maskinlage: false })).toBe(false);
    expect(fårStartaKorvy({ maskinlage: false, maskinSom: '' })).toBe(false);
    expect(fårStartaKorvy({ maskinlage: false, maskinSom: '   ' })).toBe(false);
  });
  it('maskinläge (vald maskin, serial-GPS, testläge) och ?som=: ja', () => {
    expect(fårStartaKorvy({ maskinlage: true, maskinSom: null })).toBe(true);
    expect(fårStartaKorvy({ maskinlage: false, maskinSom: 'A130743' })).toBe(true);
  });
  it('samma beslut som sidans maskinläge: enhet utan maskin, utan serial-GPS och utan testläge startar ingen körvy', () => {
    expect(fårStartaKorvy({ maskinlage: arMaskinlage(false, false, null), maskinSom: null })).toBe(false);
    expect(fårStartaKorvy({ maskinlage: arMaskinlage(false, false, ''), maskinSom: null })).toBe(false);
    expect(fårStartaKorvy({ maskinlage: arMaskinlage(false, false, '  '), maskinSom: null })).toBe(false);
    expect(fårStartaKorvy({ maskinlage: arMaskinlage(false, false, 'R64428'), maskinSom: null })).toBe(true);
    expect(fårStartaKorvy({ maskinlage: arMaskinlage(true, false, null), maskinSom: null })).toBe(true);
    expect(fårStartaKorvy({ maskinlage: arMaskinlage(false, true, null), maskinSom: null })).toBe(true);
  });
});
