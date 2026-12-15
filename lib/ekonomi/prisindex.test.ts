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

// ── Alla maskiner + vad som blivit dyrare (facit: transportindex.se 2026-12-14) ──
import { forklaring, forklaringMening, prisjusteringAllaDokument, avrundaTillSumma, prisIdag, type IndexDel } from './prisindex';

const DELAR: IndexDel[] = [
  { serie: 'T23_skordare', manad: '2025-06-01', del: 'diesel', varde: 52.6, andel: 13.8 },
  { serie: 'T23_skordare', manad: '2025-06-01', del: 'lon', varde: 111.3, andel: 34.6 },
  { serie: 'T23_skordare', manad: '2025-06-01', del: 'avskrivning', varde: 112.6, andel: 22.1 },
  { serie: 'T23_skordare', manad: '2025-06-01', del: 'reparation', varde: 109.1, andel: 15.6 },
  { serie: 'T23_skordare', manad: '2025-06-01', del: 'ranta', varde: 90.6, andel: 3.9 },
  { serie: 'T23_skordare', manad: '2025-06-01', del: 'dack', varde: 99.6, andel: 1.6 },
  { serie: 'T23_skordare', manad: '2025-06-01', del: 'administration', varde: 108.6, andel: 8.5 },
  { serie: 'T23_skordare', manad: '2026-11-01', del: 'diesel', varde: 103.8, andel: 23.4 },
  { serie: 'T23_skordare', manad: '2026-11-01', del: 'lon', varde: 115.0, andel: 30.7 },
  { serie: 'T23_skordare', manad: '2026-11-01', del: 'avskrivning', varde: 117.1, andel: 19.8 },
  { serie: 'T23_skordare', manad: '2026-11-01', del: 'reparation', varde: 112.2, andel: 13.8 },
  { serie: 'T23_skordare', manad: '2026-11-01', del: 'ranta', varde: 90.2, andel: 3.3 },
  { serie: 'T23_skordare', manad: '2026-11-01', del: 'dack', varde: 100.1, andel: 1.4 },
  { serie: 'T23_skordare', manad: '2026-11-01', del: 'administration', varde: 112.2, andel: 7.6 },
  { serie: 'T23_skotare', manad: '2025-06-01', del: 'diesel', varde: 52.8, andel: 13.7 },
  { serie: 'T23_skotare', manad: '2025-06-01', del: 'lon', varde: 111.3, andel: 38.8 },
  { serie: 'T23_skotare', manad: '2025-06-01', del: 'avskrivning', varde: 115.6, andel: 22.0 },
  { serie: 'T23_skotare', manad: '2025-06-01', del: 'reparation', varde: 109.1, andel: 11.2 },
  { serie: 'T23_skotare', manad: '2025-06-01', del: 'ranta', varde: 90.6, andel: 3.9 },
  { serie: 'T23_skotare', manad: '2025-06-01', del: 'dack', varde: 97.2, andel: 3.2 },
  { serie: 'T23_skotare', manad: '2025-06-01', del: 'administration', varde: 108.6, andel: 7.3 },
  { serie: 'T23_skotare', manad: '2026-11-01', del: 'diesel', varde: 103.5, andel: 23.2 },
  { serie: 'T23_skotare', manad: '2026-11-01', del: 'lon', varde: 115.0, andel: 34.6 },
  { serie: 'T23_skotare', manad: '2026-11-01', del: 'avskrivning', varde: 120.8, andel: 19.8 },
  { serie: 'T23_skotare', manad: '2026-11-01', del: 'reparation', varde: 112.2, andel: 9.9 },
  { serie: 'T23_skotare', manad: '2026-11-01', del: 'ranta', varde: 90.2, andel: 3.3 },
  { serie: 'T23_skotare', manad: '2026-11-01', del: 'dack', varde: 97.6, andel: 2.8 },
  { serie: 'T23_skotare', manad: '2026-11-01', del: 'administration', varde: 112.2, andel: 6.5 },
];
const VARDEN = [
  { serie: 'T23_skordare', manad: '2025-06-01', varde: 95.3 }, { serie: 'T23_skordare', manad: '2026-11-01', varde: 110.8 },
  { serie: 'T23_skotare', manad: '2025-06-01', varde: 95.8 }, { serie: 'T23_skotare', manad: '2026-11-01', varde: 111.2 },
];
const H8E: IndexAvtal = { id: 'h', namn: 'Timpeng H8E', kund: 'Vida', serie: 'T23_skordare', enhet: 'kr per timme', baspris: 1265, basmanad: '2025-06-01', tillagg: 10 };
const E810: IndexAvtal = { id: 'e', namn: 'Timpeng 810E', kund: null, serie: 'T23_skotare', enhet: 'kr per timme', baspris: 950, basmanad: '2025-06-01', tillagg: 0 };

describe('ForestLink-tillägget räknas inte upp', () => {
  it('fakturapris = grundpris × index + tillägg', () => {
    const j = justering(H8E, VARDEN);
    expect(prisIdag(H8E)).toBe(1275);
    expect(j.status === 'ok' && j.nyttPris).toBe(1471 + 10);
    expect(mellan(justeringText(H8E, j))).toBe('1 275 → 1 481 kr per timme (+16,3 %)');
  });
});

describe('vad har blivit dyrare', () => {
  it('skördare jun 2025 → nov 2026: diesel står för 13,4 av 16,3 — som sidans egen uträkning', () => {
    const f = forklaring('T23_skordare', '2025-06-01', '2026-11-01', 16.3, DELAR)!;
    expect(f.grupper[0]).toMatchObject({ id: 'diesel', paverkan: 13.4, avHundra: 14, forandringProcent: 97 });
    expect(f.grupper.find(g => g.id === 'lon')).toMatchObject({ paverkan: 1.2, avHundra: 35, forandringProcent: 3 });
    // Summan är summan av det som visas.
    expect(Math.round(f.grupper.reduce((a, g) => a + g.paverkan, 0) * 10) / 10).toBe(16.3);
    expect(f.grupper.reduce((a, g) => a + g.avHundra, 0)).toBe(100);
    expect(forklaringMening(f)).toBe('Det är mest diesel som blivit dyrare: nästan dubbelt så dyr sedan juni 2025.');
  });
  it('saknas en månads uppdelning: ingen halv bild', () => {
    expect(forklaring('T23_skordare', '2025-06-01', '2026-10-01', 16, DELAR)).toBeNull();
  });
  it('avrundning som summerar till målet', () => {
    expect(avrundaTillSumma([13.43, 1.15, 1.32, 0.45, 0.28], 16.6, 0.1)).toEqual([13.4, 1.2, 1.3, 0.4, 0.3]);
    const r = avrundaTillSumma([33.3, 33.3, 33.4], 100, 1);
    expect(r.reduce((a, b) => a + b, 0)).toBe(100);
  });
});

describe('en prisjustering för alla maskiner', () => {
  it('alla avtal i ett dokument, en förklaring per maskintyp', () => {
    const d = prisjusteringAllaDokument([H8E, E810], VARDEN, DELAR, '1 december 2026');
    expect(mellan(d.svar)).toBe('Priserna ändras med +16,3 % för skördare och +16,1 % för skotare');
    const priser = d.sektioner[0];
    expect(priser.rader.map(r => [r.titel, mellan(r.status!)])).toEqual([['Timpeng H8E', '1 481 kr per timme'], ['Timpeng 810E', '1 103 kr per timme']]);
    expect(d.sektioner.map(s => s.rubrik)).toEqual(['Nya priser', 'Vad har blivit dyrare? – skördare', 'Vad har blivit dyrare? – skotare']);
    const diesel = d.sektioner[1].rader[0];
    expect(diesel.titel).toBe('Diesel');
    expect(diesel.stapel).toBe(1);
    expect(d.sektioner[1].rader.at(-1)).toMatchObject({ titel: 'Hela priset' });
  });
  it('ett avtal utan indexvärde står med dagens pris och säger varför', () => {
    const d = prisjusteringAllaDokument([{ ...E810, basmanad: '2024-01-01' }], VARDEN, DELAR, '1 december 2026');
    expect(d.sektioner[0].rader[0]).toMatchObject({ ton: 'dampad', text: 'Indexvärdet för januari 2024 saknas' });
  });
});
