import { describe, it, expect } from 'vitest';
import { byggDatakoll, GAMMAL_DAGAR } from './datakoll';

// Facit: prod 2026-12-11 (Fortnox Kompersmåla Skog AB, resultatrapport 2026 filtrerad på "utan kostnadsställe").
const PROD = {
  idag: '2026-12-11',
  senast: { lon: '2026-09-18', leverantor: '2026-10-30', kund: '2026-10-26' },
  intakter: 13_628_177,
  intakterUtanKs: 4_272_242,
};

describe('byggDatakoll', () => {
  it('prod 2026-12-11: fyra saker gör siffrorna osäkra', () => {
    const d = byggDatakoll(PROD);
    expect(d.antalProblem).toBe(4);
    expect(d.svar).toBe('4 saker gör siffrorna osäkra');
    expect(d.rader.map(r => [r.nyckel, r.varde])).toEqual([
      ['lon', '18 sep'],
      ['leverantor', '30 okt'],
      ['kund', '26 okt'],
      ['utan_ks', '31 %'],
    ]);
    expect(d.rader[0].under).toBe('84 dagar sedan — bokför det som kommit efter');
    // toLocaleString('sv-SE') skriver hårt mellanslag mellan tusentalen.
    expect(d.rader[3].under.replace(/\s/g, ' ')).toBe('4 272 242 kr saknar kostnadsställe — sätt maskin på fakturorna');
  });

  it('gränsen: exakt GAMMAL_DAGAR är i tid, en dag till är inte', () => {
    const iTid = byggDatakoll({ ...PROD, senast: { lon: '2026-11-06', leverantor: '2026-11-06', kund: '2026-11-06' }, intakterUtanKs: 0 });
    expect(GAMMAL_DAGAR).toBe(35);
    expect(iTid.antalProblem).toBe(0);
    expect(iTid.svar).toBe('Siffrorna är aktuella');
    const sen = byggDatakoll({ ...PROD, senast: { lon: '2026-11-05', leverantor: '2026-11-06', kund: '2026-11-06' }, intakterUtanKs: 0 });
    expect(sen.antalProblem).toBe(1);
    expect(sen.svar).toBe('1 sak gör siffrorna osäkra');
  });

  it('inget bokfört är ett problem, aldrig "i tid"', () => {
    const d = byggDatakoll({ ...PROD, senast: { lon: null, leverantor: '2026-12-01', kund: '2026-12-01' }, intakterUtanKs: 0 });
    expect(d.rader[0]).toMatchObject({ varde: '–', under: 'Inget bokfört', problem: true });
  });

  it('10 % utan kostnadsställe är ok, 11 % är det inte', () => {
    const ok = byggDatakoll({ ...PROD, senast: { lon: '2026-12-01', leverantor: '2026-12-01', kund: '2026-12-01' }, intakter: 1000, intakterUtanKs: 100 });
    expect(ok.rader[3].problem).toBe(false);
    const inte = byggDatakoll({ ...PROD, senast: { lon: '2026-12-01', leverantor: '2026-12-01', kund: '2026-12-01' }, intakter: 1000, intakterUtanKs: 110 });
    expect(inte.rader[3].problem).toBe(true);
  });

  it('ingen intäkt ger 0 %, aldrig NaN', () => {
    const d = byggDatakoll({ ...PROD, intakter: 0, intakterUtanKs: 0 });
    expect(d.rader[3].varde).toBe('0 %');
  });

  it('datum från ett annat år skriver ut året', () => {
    const d = byggDatakoll({ ...PROD, senast: { ...PROD.senast, lon: '2025-12-19' } });
    expect(d.rader[0].varde).toBe('19 dec 2025');
  });

  it('ej bokförda leverantörsfakturor: egen rad under leverantörsfakturorna, ett problem när de finns', () => {
    // Facit prod 2026-12-11: 16 ej bokförda fakturor i Fortnox.
    const d = byggDatakoll({ ...PROD, levEjBokford: { antal: 16, kr: 260_608, storst: { namn: 'Giant', kr: 120_000 } } });
    expect(d.rader.map(r => r.nyckel)).toEqual(['lon', 'leverantor', 'lev_ej_bokford', 'kund', 'utan_ks']);
    expect(d.antalProblem).toBe(5);
    const rad = d.rader[2];
    expect(rad.varde).toBe('16 st');
    expect(rad.under.replace(/\s/g, ' ')).toBe('260 608 kr kostnad räknas inte än, mest Giant 120 000 kr — bokför dem');
  });

  it('inga väntande fakturor är inget problem; ej synkat ger ingen rad alls', () => {
    const noll = byggDatakoll({ ...PROD, levEjBokford: { antal: 0, kr: 0, storst: null } });
    expect(noll.rader[2]).toMatchObject({ nyckel: 'lev_ej_bokford', under: 'Inga', problem: false });
    expect(byggDatakoll({ ...PROD, levEjBokford: null }).rader.some(r => r.nyckel === 'lev_ej_bokford')).toBe(false);
  });
});

describe('datakoll: intäkt satt på maskin i appen', () => {
  it('sägs på raden "Intäkt utan maskin" — en rättelse i appen, inte i Fortnox', () => {
    const d = byggDatakoll({ idag: '2026-12-11', senast: { kund: '2026-12-01', leverantor: '2026-12-01', lon: '2026-12-01' },
      intakter: 10_000_000, intakterUtanKs: 1_940_000, fordelatIAppen: 2_329_590.02 });
    const r = d.rader.find(x => x.nyckel === 'utan_ks')!;
    expect(r.under.replace(/\s/g, ' ')).toContain('2 329 590 kr är satt på maskin här i appen, inte i Fortnox');
  });
  it('ingen fördelning → ingen extra text', () => {
    const d = byggDatakoll({ idag: '2026-12-11', senast: { kund: '2026-12-01', leverantor: '2026-12-01', lon: '2026-12-01' },
      intakter: 100, intakterUtanKs: 0 });
    expect(d.rader.find(x => x.nyckel === 'utan_ks')!.under).toBe('Nästan allt har en maskin');
  });
});
