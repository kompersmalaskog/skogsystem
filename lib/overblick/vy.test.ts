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

describe('byggOverblick', () => {
  const v = byggOverblick(bas());

  it('avslutade är inte med', () => {
    expect(JSON.stringify(v)).not.toContain('"Klar"');
    expect(v.svar).toBe('6 trakter · 2 pågår · 1 oplanerade');
  });

  it('kategorier i fast ordning, bara de som har trakter', () => {
    expect(v.perManad.map((k) => k.rubrik)).toEqual(['Slutavverkning', 'Gallring', 'GROT']);
  });

  it('Pågår nu först, sedan månaderna, Ingen månad sist', () => {
    const sl = v.perManad[0];
    expect(sl.grupper.map((g) => g.rubrik)).toEqual(['Pågår nu', 'December', 'Januari 2027', 'Ingen månad']);
  });

  it('planerat och oplanerat i summan, utan volym sägs', () => {
    const sl = v.perManad[0];
    // Brokamåla kvar 2660 + Hönshylte 600 (opl) + Åker 900, Utan saknar volym
    expect(sl.summa).toBe('4 160 m³ · planerat 3 560 · oplanerat 600 · 1 utan volym');
    expect(sl.grupper[3].rader[0].volymText).toBe('volym saknas');
  });

  it('pågående visar hur långt den kommit', () => {
    const r = v.perManad[0].grupper[0].rader[0];
    expect(r.lage).toBe('Skördat 1 654 av 4 314 m³');
    expect(r.andel).toBeCloseTo(1654 / 4314);
    expect(r.extra).toBe('Skotat 54 m³');
    expect(r.volymText).toBe('2 660 m³ kvar');
  });

  it('köplats räknar bara öppna trakter, och oplanerat är orange', () => {
    const aker = v.perManad[0].grupper[2].rader[0];
    expect(aker.maskiner).toBe('Giant · 2:a'); // "Klar" räknas inte
    const hons = v.perManad[0].grupper[1].rader[0];
    expect(hons.lage).toBe('Oplanerad');
    expect(hons.lageOrange).toBe(true);
    expect(hons.extra).toBe('Egen skotning');
    expect(hons.maskiner).toBe('H8E -26 · 2:a');
  });

  it('ingen maskin sägs', () => {
    const grot = v.perManad[2].grupper[0].rader[0];
    expect(grot.ingenMaskin).toBe(true);
    expect(grot.maskiner).toBe('Ingen maskin');
  });

  it('per maskin: kön i ordning, maskiner utan kö visas inte', () => {
    expect(v.perMaskin.map((s) => s.rubrik)).toEqual(['Skördare']);
    const giant = v.perMaskin[0].maskiner.find((m) => m.namn === 'Giant')!;
    expect(giant.rader.map((r) => [r.nr, r.namn, r.nu])).toEqual([[1, 'Brokamåla', true], [2, 'Åker', false]]);
    expect(giant.under).toBe('2 trakter · 3 560 m³ · står på Brokamåla');
  });

  it('framsteg som inte gick att läsa sägs, inget gissas', () => {
    const x = byggOverblick(bas({ framsteg: null }));
    expect(x.framstegFel).toBe(true);
    expect(x.perManad[0].grupper[0].rader[0].lage).toBe('Pågår');
  });

  it('markägarens löfte står på raden, orange när det närmar sig', () => {
    const x = byggOverblick(bas({
      krav: [{ id: 'k', objekt_id: 'aker', markagare: null, plats_text: null, lat: null, lng: null, vad: 'slutavverkning', nar_typ: 'senast', datum: '2026-12-15', anteckning: null, skapad_av: null, skapad_at: '', klar_at: null }],
    }));
    const aker = x.perManad[0].grupper[2].rader[0];
    expect(aker.lofte).toMatch(/^Lovat senast 15 dec/);
    expect(aker.lofteOrange).toBe(true);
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
    const v = byggOverblick(bas({ ko: [{ maskin_id: 'wisent', objekt_id: 'broka', ordning: 1 }, { maskin_id: 'giant', objekt_id: 'broka', ordning: 1 }] }));
    expect(v.perManad[0].grupper[0].rader[0].maskiner).toBe('Giant · 1:a · Wisent · 1:a');
  });
});
