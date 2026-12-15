import { describe, it, expect } from 'vitest';
import { levEjBokford, type LevFakturaRad } from './levEjBokford';
import type { KostnadsstalleRad } from './kostnadsstalle';

const MAPP: KostnadsstalleRad[] = [
  { maskin_id: 'SCORPION', kostnadsstalle_kod: 'SCO', giltig_fran: null, giltig_till: null },
  { maskin_id: 'H8E23', kostnadsstalle_kod: 'M12', giltig_fran: null, giltig_till: '2026-03-11' },
  { maskin_id: 'H8E26', kostnadsstalle_kod: 'M12', giltig_fran: '2026-03-12', giltig_till: null },
];
const NAMN = { SCORPION: 'Giant', H8E23: 'H8E -23', H8E26: 'H8E -26' };

// En faktura som Fortnox bokför den: kostnad debet, moms debet, leverantörsskuld kredit.
function faktura(nr: number, datum: string, cc: string | null, netto: number): LevFakturaRad[] {
  const moms = Math.round(netto * 0.25);
  return [
    { given_number: nr, leverantor: 'Lbc', fakturadatum: datum, account: '2440', debit: 0, credit: netto + moms, costcenter: null },
    { given_number: nr, leverantor: 'Lbc', fakturadatum: datum, account: '5503', debit: netto, credit: 0, costcenter: cc },
    { given_number: nr, leverantor: 'Lbc', fakturadatum: datum, account: '2641', debit: moms, credit: 0, costcenter: null },
  ];
}

describe('levEjBokford', () => {
  it('räknar bara kostnaden exkl. moms, per maskin, och summan går att räkna ihop', () => {
    const r = levEjBokford([
      ...faktura(1, '2026-10-29', 'SCO', 10_355),
      ...faktura(2, '2026-10-30', 'SCO', 12_194),
      ...faktura(3, '2026-10-30', null, 5_634),
    ], MAPP, NAMN);
    expect(r.antal).toBe(3);
    expect(r.perMaskin).toEqual([{ maskin_id: 'SCORPION', namn: 'Giant', kr: 22_549 }]);
    expect(r.utanMaskin).toBe(5_634);
    expect(r.kr).toBe(22_549 + 5_634);
    expect(r.aldsta).toBe('2026-10-29');
  });

  it('en återanvänd kod hamnar på den maskin som hade den på fakturadatumet', () => {
    const r = levEjBokford([...faktura(1, '2026-03-01', 'M12', 1000), ...faktura(2, '2026-10-01', 'M12', 2000)], MAPP, NAMN);
    expect(r.perMaskin).toEqual([
      { maskin_id: 'H8E26', namn: 'H8E -26', kr: 2000 },
      { maskin_id: 'H8E23', namn: 'H8E -23', kr: 1000 },
    ]);
  });

  it('ett maskinköp (1xxx) är ingen kostnad', () => {
    const r = levEjBokford([
      { given_number: 9, leverantor: 'Ponsse', fakturadatum: '2026-10-01', account: '1220', debit: 4_000_000, credit: 0, costcenter: 'SCO' },
    ], MAPP, NAMN);
    expect(r.antal).toBe(1);
    expect(r.kr).toBe(0);
    expect(r.perMaskin).toEqual([]);
  });

  it('inga rader → noll fakturor, inget äldsta datum', () => {
    expect(levEjBokford([], MAPP, NAMN)).toEqual({ antal: 0, kr: 0, perMaskin: [], utanMaskin: 0, aldsta: null });
  });
});
