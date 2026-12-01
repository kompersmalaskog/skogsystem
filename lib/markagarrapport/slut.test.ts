import { describe, it, expect } from 'vitest';
import { delaOmgangar, grovleksklasser, hansynUrMarkeringar, langdMotFonster } from './slut';

describe('delaOmgangar', () => {
  it('Tåget: uppehållet 14 aug–31 aug delar i två omgångar, helgen 5–6 sep gör det inte', () => {
    const st = (dag: string, n: number, lat: number) => Array.from({ length: n }, () => ({ dag, lat, lng: 15 }));
    const o = delaOmgangar([
      ...st('2026-08-11', 599, 56.567), ...st('2026-08-12', 724, 56.566), ...st('2026-08-13', 240, 56.566),
      ...st('2026-09-01', 89, 56.571), ...st('2026-09-02', 852, 56.572), ...st('2026-09-04', 815, 56.573),
      ...st('2026-09-07', 709, 56.573), ...st('2026-09-08', 610, 56.573), ...st('2026-09-03', 845, 56.573),
      { dag: null, lat: 1, lng: 1 },
    ]);
    expect(o.map(x => [x.fran, x.till, x.stammar])).toEqual([['2026-08-11', '2026-08-13', 1563], ['2026-09-01', '2026-09-08', 3920]]);
    expect(o[0].lat!).toBeLessThan(o[1].lat!);
  });
  it('exakt 7 dagars uppehåll är samma omgång, 8 är en ny', () => {
    expect(delaOmgangar([{ dag: '2026-01-01', lat: null, lng: null }, { dag: '2026-01-08', lat: null, lng: null }])).toHaveLength(1);
    expect(delaOmgangar([{ dag: '2026-01-01', lat: null, lng: null }, { dag: '2026-01-09', lat: null, lng: null }])).toHaveLength(2);
  });
});

describe('grovleksklasser', () => {
  it('klasser i cm, tomma ändar bort, tom mitt kvar', () => {
    expect(grovleksklasser([250, 260, 450, null, 0]).map(k => [k.fran_cm, k.till_cm, k.stammar]))
      .toEqual([[20, 30, 2], [30, 40, 0], [40, 50, 1]]);
    expect(grovleksklasser([550, 199]).map(k => k.stammar)).toEqual([1, 0, 0, 0, 1]);
  });
});

describe('hansynUrMarkeringar', () => {
  it('Tåget: kulturlämningar, kulturstubbe, naturhänsyn och avlägg; varningar och linjer räknas inte', () => {
    const r = hansynUrMarkeringar([
      { data: { type: 'culturemonument', photoPath: 'a/1.jpg', comment: '' } },
      { data: { type: 'culturemonument', comment: 'Märkt med ett K ' } },
      { data: { type: 'culturemonument', comment: 'Stenrös' } },
      { data: { type: 'culturestump' } },
      { data: { isZone: true, zoneType: 'protected' } },
      { data: { type: 'warning', comment: 'Vak koja' } },
      { data: { lineType: 'nature' } },
      { data: { type: 'landing' } }, { data: { type: 'landing' } }, { data: { type: 'landing' } },
      { data: null },
    ]);
    expect(r.hansyn).toEqual([{ typ: 'Kulturlämning', antal: 3 }, { typ: 'Kulturstubbe', antal: 1 }, { typ: 'Naturhänsyn', antal: 1 }]);
    expect(r.avlagg).toBe(3);
    expect(r.foton).toEqual([{ sokvag: 'a/1.jpg', typ: 'Kulturlämning', kommentar: null }]);
  });
});

describe('langdMotFonster', () => {
  it('räknar bara stockar vars sortiment har ett fönster', () => {
    const f = [{ sortiment_id: 'm', langd_min_cm: 300, langd_max_cm: 600 }];
    expect(langdMotFonster([
      { sortiment_id: 'm', langd_cm: 299 }, { sortiment_id: 'm', langd_cm: 300 }, { sortiment_id: 'm', langd_cm: 600 },
      { sortiment_id: 'm', langd_cm: 601 }, { sortiment_id: 'x', langd_cm: 10 }, { sortiment_id: null, langd_cm: 10 },
    ], f)).toEqual({ bedomda: 4, utanfor: 2 });
    expect(langdMotFonster([{ sortiment_id: 'x', langd_cm: 10 }], f)).toBeNull();
  });
});
