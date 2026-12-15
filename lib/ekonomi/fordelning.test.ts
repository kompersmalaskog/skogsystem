import { describe, it, expect } from 'vitest';
import { tillampaFordelning, type VerRad, type Fordelning } from './fordelning';

// Facit prod: B106 2026-05-29, faktura 2026108 (uppdraget norrut), 994 769,88 kr på 3001 utan kostnadsställe.
const b106: VerRad[] = [
  { account: '3001', debit: 0, credit: 994769.88, costcenter: null, transaction_date: '2026-05-29', voucher_series: 'B', voucher_number: 106 },
  { account: '1510', debit: 1243462.35, credit: 0, costcenter: null, transaction_date: '2026-05-29', voucher_series: 'B', voucher_number: 106 },
  { account: '3001', debit: 0, credit: 5000, costcenter: 'M14', transaction_date: '2026-05-29', voucher_series: 'B', voucher_number: 107 },
];
const f = (costcenter: string, belopp: number, nr = 106): Fordelning =>
  ({ voucher_series: 'B', voucher_number: nr, transaction_date: '2026-05-29', account: '3001', costcenter, belopp });

const intakt = (rader: VerRad[], cc: string | null) =>
  Math.round(rader.filter(r => r.account.startsWith('3') && (r.costcenter || null) === cc).reduce((s, r) => s + r.credit - r.debit, 0) * 100) / 100;

describe('tillampaFordelning', () => {
  it('flyttar skördare till SCO och skotare till M10, företagets total oförändrad', () => {
    const ut = tillampaFordelning(b106, [f('SCO', 557589.82), f('M10', 437180.06)]);
    expect(intakt(ut.rader, 'SCO')).toBe(557589.82);
    expect(intakt(ut.rader, 'M10')).toBe(437180.06);
    expect(intakt(ut.rader, null)).toBe(0);
    const tot = (r: VerRad[]) => Math.round(r.reduce((s, x) => s + x.credit - x.debit, 0) * 100);
    expect(tot(ut.rader)).toBe(tot(b106));
    expect(ut.tillampade).toBe(2);
    expect(ut.ejTillampade).toEqual([]);
  });
  it('en delflytt lämnar resten utan kostnadsställe (flytt och boende står kvar)', () => {
    const ut = tillampaFordelning(b106, [f('SCO', 500000)]);
    expect(intakt(ut.rader, null)).toBe(494769.88);
  });
  it('mer än det som saknar kostnadsställe → inget alls för verifikationen', () => {
    const ut = tillampaFordelning(b106, [f('SCO', 600000), f('M10', 400000)]);
    expect(ut.tillampade).toBe(0);
    expect(intakt(ut.rader, null)).toBe(994769.88);
    expect(ut.ejTillampade[0].orsak).toMatch(/Mer än/);
  });
  it('verifikation utanför perioden → ej tillämpad, ingenting ändras', () => {
    const ut = tillampaFordelning(b106, [f('SCO', 100, 999)]);
    expect(ut.rader).toEqual(b106);
    expect(ut.ejTillampade).toEqual([{ voucher: 'B999', orsak: 'Verifikationen finns inte i perioden' }]);
  });
  it('rör aldrig en rad som redan har kostnadsställe', () => {
    const ut = tillampaFordelning(b106, [f('SCO', 100, 107)]);
    expect(ut.tillampade).toBe(0);
    expect(intakt(ut.rader, 'M14')).toBe(5000);
  });
  it('öresgräns: exakt hela beloppet går (B125 45 409,27 = 21 643,67 + 23 765,60)', () => {
    const r: VerRad[] = [{ account: '3001', debit: 0, credit: 45409.27, costcenter: null, transaction_date: '2026-07-03', voucher_series: 'B', voucher_number: 125 }];
    const ut = tillampaFordelning(r, [
      { voucher_series: 'B', voucher_number: 125, transaction_date: '2026-07-03', account: '3001', costcenter: 'SCO', belopp: 21643.67 },
      { voucher_series: 'B', voucher_number: 125, transaction_date: '2026-07-03', account: '3001', costcenter: 'M10', belopp: 23765.60 },
    ]);
    expect(ut.tillampade).toBe(2);
    expect(intakt(ut.rader, null)).toBe(0);
  });
});
