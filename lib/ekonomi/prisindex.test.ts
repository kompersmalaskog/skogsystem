import { describe, it, expect } from 'vitest';
import { justering, justeringText, prisjusteringDokument, avrundaPris, type IndexAvtal } from './prisindex';

const mellan = (s: string) => s.replace(/[  ]/g, ' ');
const avtal: IndexAvtal = { id: 'a', namn: 'H8E timpeng', kund: 'Vida Skog AB', serie: 'T23_skordare', enhet: 'kr per timme', baspris: 1275, basmanad: '2026-01-01' };

describe('justering', () => {
  it('baspris × nu ÷ bas, senaste månaden efter basmånaden', () => {
    const j = justering(avtal, [
      { serie: 'T23_skordare', manad: '2026-01-01', varde: 100 },
      { serie: 'T23_skordare', manad: '2026-02-01', varde: 102 },
      { serie: 'T23_skordare', manad: '2026-03-01', varde: 103.8 },
      { serie: 'T23_skotare', manad: '2026-04-01', varde: 200 },
    ]);
    expect(j).toEqual({ status: 'ok', basVarde: 100, nuVarde: 103.8, nuManad: '2026-03-01', forandringProcent: 3.8, nyttPris: 1323 });
  });
  it('går ner när indexet går ner', () => {
    const j = justering(avtal, [{ serie: 'T23_skordare', manad: '2026-01-01', varde: 100 }, { serie: 'T23_skordare', manad: '2026-02-01', varde: 98 }]);
    expect(j.status === 'ok' && j.nyttPris).toBe(1250);
  });
  it('saknas basmånaden eller en senare månad räknas inget pris', () => {
    expect(justering(avtal, [{ serie: 'T23_skordare', manad: '2026-02-01', varde: 100 }]).status).toBe('saknar_bas');
    expect(justering(avtal, [{ serie: 'T23_skordare', manad: '2026-01-01', varde: 100 }]).status).toBe('saknar_nu');
  });
});

describe('text och dokument', () => {
  it('raden i appen', () => {
    const j = justering(avtal, [{ serie: 'T23_skordare', manad: '2026-01-01', varde: 100 }, { serie: 'T23_skordare', manad: '2026-03-01', varde: 103.8 }]);
    expect(mellan(justeringText(avtal, j))).toBe('1 275 → 1 323 kr per timme (+3,8 %)');
  });
  it('kr per m³ med två decimaler', () => {
    expect(avrundaPris(123.456)).toBe(123.46);
    expect(avrundaPris(1322.6)).toBe(1323);
  });
  it('PDF:en visar uträkningen steg för steg', () => {
    const j = justering(avtal, [{ serie: 'T23_skordare', manad: '2026-01-01', varde: 100 }, { serie: 'T23_skordare', manad: '2026-03-01', varde: 103.8 }]);
    if (j.status !== 'ok') throw new Error();
    const d = prisjusteringDokument(avtal, j, '1 april 2026');
    expect(mellan(d.svar)).toBe('Nytt pris: 1 323 kr per timme (+3,8 %)');
    expect(d.sektioner[0].rader.map(r => r.titel)).toEqual(['Baspris', 'Index januari 2026', 'Index mars 2026', 'Förändring', 'Nytt pris']);
  });
});
