import { describe, expect, it } from 'vitest';
import { byggOverblick, kategoriFor, raknadVolym, type Indata, type OverblickObjekt } from './vy';

const o = (p: Partial<OverblickObjekt> & { id: string }): OverblickObjekt => ({
  namn: p.id, typ: 'slutavverkning', status: 'planerad', ar: 2026, manad: 12, volym: 1000, ...p,
});

const bas = (p: Partial<Indata> = {}): Indata => ({
  objekt: [
    o({ id: 'broka', namn: 'Brokamåla', status: 'pagaende', volym: 4314, ar: 2026, manad: 11 }),
    o({ id: 'santhe', namn: 'Santhe', typ: 'gallring', status: 'pagaende', volym: 1620, ar: 2026, manad: 11 }),
    o({ id: 'hons', namn: 'Hönshylte', status: 'oplanerad', volym: 600, ar: 2026, manad: 12, egen_skotning: true }),
    o({ id: 'aker', namn: 'Åker', status: 'planerad', volym: 900, ar: 2027, manad: 1 }),
    o({ id: 'utan', namn: 'Utan', status: 'planerad', volym: null, ar: null, manad: null }),
    o({ id: 'grot', namn: 'GROT X', typ: 'grot', status: 'planerad', volym: 200 }),
    o({ id: 'klar', namn: 'Klar', status: 'avslutat' }),
  ],
  ko: [
    { maskin_id: 'giant', objekt_id: 'broka', ordning: 1 },
    { maskin_id: 'giant', objekt_id: 'klar', ordning: 2 },
    { maskin_id: 'giant', objekt_id: 'aker', ordning: 3 },
    { maskin_id: 'h8', objekt_id: 'santhe', ordning: 1 },
    { maskin_id: 'h8', objekt_id: 'hons', ordning: 2 },
  ],
  maskiner: [
    { id: 'giant', namn: 'Giant', roll: 'skordare' },
    { id: 'h8', namn: 'H8E -26', roll: 'skordare' },
    { id: 'wisent', namn: 'Wisent', roll: 'skotare' },
  ],
  nu: new Map([['giant', 'broka']]),
  framsteg: new Map([['broka', { skordat: 1654, skotat: 54 }], ['santhe', { skordat: 1145, skotat: 0 }]]),
  krav: [],
  idag: '2026-12-05',
  ...p,
});

describe('kategoriFor', () => {
  it('läser objekt.typ', () => {
    expect(kategoriFor('Slutavverkning')).toBe('slutavverkning');
    expect(kategoriFor('gallring')).toBe('gallring');
    expect(kategoriFor('grot')).toBe('grot');
    expect(kategoriFor('energiklippning')).toBe('energiklippning');
    expect(kategoriFor(null)).toBe('ovrigt');
  });
});

describe('raknadVolym', () => {
  it('pågående räknas på det som är kvar, aldrig under 0', () => {
    expect(raknadVolym(o({ id: 'a', status: 'pagaende', volym: 1000 }), { skordat: 400, skotat: 0 })).toBe(600);
    expect(raknadVolym(o({ id: 'a', status: 'pagaende', volym: 600 }), { skordat: 673, skotat: 0 })).toBe(0);
  });
  it('saknad volym är null, aldrig 0', () => {
    expect(raknadVolym(o({ id: 'a', volym: null }), undefined)).toBeNull();
    expect(raknadVolym(o({ id: 'a', volym: 0 }), undefined)).toBeNull();
  });
});

const txt = (d: { text: string }[]) => d.map((x) => x.text).join(' · ');

describe('byggOverblick', () => {
  const v = byggOverblick(bas());

  it('avslutade är inte med', () => {
    expect(JSON.stringify(v)).not.toContain('"Klar"');
  });

  it('svaret är ETT tal: det som är kvar att köra, oplanerat i orange', () => {
    // Brokamåla kvar 2660 + Hönshylte 600 + Åker 900 + Santhe kvar 475 + GROT 200; Utan saknar volym
    expect(v.tal).toBe('4 835 m³');
    expect(v.under).toEqual([{ text: 'varav 600 oplanerat', orange: true }, { text: '1 utan volym' }]);
  });

  it('kategorier i fast ordning, bara de som har trakter', () => {
    expect(v.perManad.map((k) => k.rubrik)).toEqual(['Slutavverkning', 'Gallring', 'GROT']);
    expect(v.perManad[0].tal).toBe('4 160 m³');
  });

  it('Pågår nu först, sedan månaderna, Ingen månad sist', () => {
    expect(v.perManad[0].grupper.map((g) => g.rubrik)).toEqual(['Pågår nu', 'December', 'Januari 2027', 'Ingen månad']);
    expect(v.perManad[0].grupper[3].rader[0].volymText).toBe('volym saknas');
  });

  it('pågående: hur långt i procent, en rad', () => {
    const r = v.perManad[0].grupper[0].rader[0];
    expect(txt(r.underManad)).toBe('Skördat 38 % · skotat 1 %');
    expect(r.andel).toBeCloseTo(1654 / 4314);
    expect(r.volymText).toBe('2 660 m³');
  });

  it('skördningen klar (Söftesmåla 2 dec): skotat mot det som skördats, inget kvar för skördaren', () => {
    const x = byggOverblick(bas({
      objekt: [o({ id: 'soft', namn: 'Söftesmåla', typ: 'gallring', status: 'pagaende', fas: 'vantar_skotare', volym: 265 })],
      ko: [], framsteg: new Map([['soft', { skordat: 140, skotat: 35 }]]),
    }));
    const r = x.perManad[0].grupper[0].rader[0];
    expect(txt(r.underManad)).toBe('Skördad · skotat 25 %');
    expect(r.andel).toBeCloseTo(0.25);
    expect(r.volymText).toBe('skördad');
    expect(x.tal).toBe('0 m³');
  });

  it('allt skördat står i ord, inte 0 m³', () => {
    const x = byggOverblick(bas({ framsteg: new Map([['broka', { skordat: 4400, skotat: 100 }]]) }));
    expect(x.perManad[0].grupper[0].rader[0].volymText).toBe('skördad');
  });

  it('inplanerad: maskinen och platsen i kön i ord, oplanerad orange', () => {
    const aker = v.perManad[0].grupper[2].rader[0];
    expect(txt(aker.underManad)).toBe('Nästa för Giant'); // Brokamåla körs redan och "Klar" räknas inte — Åker är nästa
    const hons = v.perManad[0].grupper[1].rader[0];
    expect(hons.underManad).toEqual([{ text: 'Oplanerad', orange: true }, { text: 'Nästa för H8E -26' }, { text: 'egen skotning' }]);
  });

  it('ingen maskin sägs i orange', () => {
    expect(v.perManad[2].grupper[0].rader[0].underManad).toEqual([{ text: 'Ingen maskin', orange: true }]);
  });

  it('per maskin: kön i ordning, ALLA aktiva maskiner står med — en tom kö sägs', () => {
    expect(v.perMaskin.map((m) => m.namn)).toEqual(['Giant', 'H8E -26', 'Wisent']);
    expect(v.perMaskin.map((m) => m.tomKo)).toEqual([false, false, true]);
    expect(v.perMaskin[2].rader).toEqual([]);
    expect(v.perMaskin[2].under).toBe('Skotare');
    const giant = v.perMaskin[0];
    expect(giant.rader.map((r) => [r.nr, r.namn])).toEqual([[1, 'Brokamåla'], [2, 'Åker']]);
    expect(giant.under).toBe('Skördare · står på Brokamåla');
    expect(txt(giant.rader[1].underMaskin)).toBe('Slutavverkning');
  });

  it('framsteg som inte gick att läsa sägs, inget gissas', () => {
    const x = byggOverblick(bas({ framsteg: null }));
    expect(x.framstegFel).toBe(true);
    expect(txt(x.perManad[0].grupper[0].rader[0].underManad)).toBe('Pågår');
  });

  it('markägarens löfte står bara när det närmar sig', () => {
    const krav = (datum: string) => [{ id: 'k', objekt_id: 'aker', markagare: null, plats_text: null, lat: null, lng: null, vad: 'slutavverkning', nar_typ: 'senast', datum, anteckning: null, skapad_av: null, skapad_at: '', klar_at: null }] as any;
    const nara = byggOverblick(bas({ krav: krav('2026-12-15') })).perManad[0].grupper[2].rader[0];
    expect(nara.underManad.at(-1)).toMatchObject({ orange: true });
    expect(nara.underManad.at(-1)!.text).toMatch(/^Lovat senast 15 dec/);
    const langt = byggOverblick(bas({ krav: krav('2027-06-30') })).perManad[0].grupper[2].rader[0];
    expect(txt(langt.underManad)).toBe('Nästa för Giant');
  });
});

import { sammanstallFramsteg, traktIds } from './las';

describe('framsteg (facit prod 2026-12-05)', () => {
  const komp = { id: 'komp', vo_nummer: 'P-1029', dim_objekt_id: null, status: 'pagaende' };
  const alt = [{ objekt_id: 'komp', nummer: 'k57', maskin_id: 'R64428' }];
  it('P-VO och maskinens k-nummer', () => {
    expect(traktIds(komp, alt, []).sort()).toEqual(['P-1029', 'R64428_57']);
  });
  it('skördat och skotat summeras över alla nummer, bara pågående', () => {
    const m = sammanstallFramsteg(
      [komp, { id: 'lid', vo_nummer: '11280880', status: 'pagaende' }, { id: 'plan', vo_nummer: '1', status: 'planerad' }],
      alt, [{ objekt_id: 'X_1', vo_nummer: '11280880' }],
      [{ objekt_id: 'R64428_57', volym_m3sub: 46.5668 }, { objekt_id: '11280880', volym_m3sub: 600 }, { objekt_id: 'X_1', volym_m3sub: 72.6 }],
      [{ objekt_id: '11280880', volym_m3sub: 673 }, { objekt_id: '1', volym_m3sub: 9 }],
    );
    expect(m.get('komp')).toEqual({ skordat: 46.5668, skotat: 0 });
    expect(m.get('lid')!.skordat).toBeCloseTo(672.6);
    expect(m.get('lid')!.skotat).toBe(673);
    expect(m.has('plan')).toBe(false);
  });
});

describe('maskinerna på raden', () => {
  it('skördaren står före skotaren', () => {
    const v = byggOverblick(bas({ ko: [{ maskin_id: 'wisent', objekt_id: 'aker', ordning: 1 }, { maskin_id: 'giant', objekt_id: 'aker', ordning: 1 }] }));
    expect(txt(v.perManad[0].grupper[2].rader[0].underManad)).toBe('Nästa för Giant, Nästa för Wisent');
  });
});
