import { describe, expect, it } from 'vitest';
import { appLassPerDag, arLass, byggLassRader, svenskDag, type HeliLassRad, type LassRad } from './lassRader';

const hl = (datum: string, vol: number, kalla: string, maskin = 'A130743', objekt = '11271860'): HeliLassRad =>
  ({ objekt_id: objekt, maskin_id: maskin, datum, volym_m3sub: vol, kalla });

describe('appLassPerDag', () => {
  it('räknar Klar-lass per maskin och svensk lossningsdag', () => {
    const m = appLassPerDag([
      { id: 'a', maskin_id: 'A130743', status: 'bekraftat', bekraftad_av: 'forare', skotar_lass_del: [{ lossad_tid: '2026-11-04T08:00:00Z' }] },
      { id: 'b', maskin_id: 'A130743', status: 'bekraftat', bekraftad_av: 'forare', skotar_lass_del: [{ lossad_tid: '2026-11-04T12:00:00Z' }] },
      // 23:30 UTC = 00:30 svensk tid nästa dag
      { id: 'c', maskin_id: 'A130743', status: 'bekraftat', bekraftad_av: 'forare', skotar_lass_del: [{ lossad_tid: '2026-11-04T23:30:00Z' }] },
    ]);
    expect(m.get('A130743|2026-11-04')).toBe(2);
    expect(m.get('A130743|2026-11-05')).toBe(1);
  });

  it('räknar inte obekräftade, strukna eller automatiska lass', () => {
    const m = appLassPerDag([
      { id: 'a', maskin_id: 'M', status: 'vantar_forare', bekraftad_av: null, skotar_lass_del: [{ lossad_tid: '2026-11-04T08:00:00Z' }] },
      { id: 'b', maskin_id: 'M', status: 'struket', bekraftad_av: 'forare', skotar_lass_del: [{ lossad_tid: '2026-11-04T08:00:00Z' }] },
      { id: 'c', maskin_id: 'M', status: 'bekraftat', bekraftad_av: 'auto', skotar_lass_del: [{ lossad_tid: '2026-11-04T08:00:00Z' }] },
    ]);
    expect(m.size).toBe(0);
  });

  it('ett lass med två delar samma dag är ett lass', () => {
    const m = appLassPerDag([{ id: 'a', maskin_id: 'M', status: 'bekraftat', bekraftad_av: 'forare',
      skotar_lass_del: [{ lossad_tid: '2026-11-04T08:00:00Z' }, { lossad_tid: '2026-11-04T08:20:00Z' }] }]);
    expect(m.get('M|2026-11-04')).toBe(1);
  });

  it('svenskDag följer svensk tid', () => {
    expect(svenskDag('2026-11-04T23:30:00Z')).toBe('2026-11-05');
  });
});

describe('byggLassRader', () => {
  it('app-dag: en rad per riktigt lass, dagens volym delad', () => {
    const r = byggLassRader([hl('2026-11-04', 159, 'app')], [], new Map([['A130743|2026-11-04', 8]]));
    expect(r.filter(arLass)).toHaveLength(8);
    expect(r.reduce((a, b) => a + b.volym_m3sub, 0)).toBeCloseTo(159);
  });

  it('app-dag där lassen inte hittas: volymen står kvar men det blir INTE "1 lass"', () => {
    const r = byggLassRader([hl('2026-11-04', 159, 'app')], [], new Map());
    expect(r).toHaveLength(1);
    expect(r.filter(arLass)).toHaveLength(0);
    expect(r[0].volym_m3sub).toBe(159);
  });

  it('appens lass kunde inte läsas: inga påhittade lass', () => {
    const r = byggLassRader([hl('2026-11-04', 159, 'app')], [], null);
    expect(r.filter(arLass)).toHaveLength(0);
  });

  it('manuell total: antalet lass ur appen, den manuella volymen delad (Skälviken 4/11: 6 lass, 159 m³)', () => {
    const r = byggLassRader([hl('2026-11-04', 159.3, 'manuell')], [], new Map([['A130743|2026-11-04', 6]]));
    expect(r.filter(arLass)).toHaveLength(6);
    expect(r.reduce((a, b) => a + b.volym_m3sub, 0)).toBeCloseTo(159.3);
  });

  it('manuell total utan registrerade lass: bara volym, aldrig ett lass', () => {
    const r = byggLassRader([hl('2026-11-13', 9.3, 'manuell')], [], new Map([['A130743|2026-11-12', 8]]));
    expect(r).toHaveLength(1);
    expect(arLass(r[0])).toBe(false);
  });

  it('Skälviken: 85 lass, inte 38 (prod 2026-12-01)', () => {
    const dagar: [string, number, string, number][] = [
      ['2026-10-26', 20, 'app', 1], ['2026-10-27', 180, 'app', 9], ['2026-10-28', 148, 'app', 9], ['2026-10-30', 140, 'app', 8],
      ['2026-11-02', 118.6, 'manuell', 4], ['2026-11-03', 121.7, 'manuell', 6], ['2026-11-04', 159.3, 'manuell', 6],
      ['2026-11-05', 137.9, 'manuell', 7], ['2026-11-06', 120.9, 'manuell', 4], ['2026-11-09', 126.9, 'manuell', 7],
      ['2026-11-10', 145.5, 'manuell', 10], ['2026-11-11', 126.4, 'manuell', 6], ['2026-11-12', 170.5, 'manuell', 8],
      ['2026-11-13', 9.3, 'manuell', 0],
    ];
    const antal = new Map(dagar.filter(d => d[3] > 0).map(d => [`A130743|${d[0]}`, d[3]] as [string, number]));
    const r = byggLassRader(dagar.map(d => hl(d[0], d[1], d[2])), [], antal);
    expect(r.filter(arLass)).toHaveLength(85);
    expect(r.reduce((a, b) => a + b.volym_m3sub, 0)).toBeCloseTo(1725);
  });

  it('opti-dag: Optis egna rader används, med körsträcka', () => {
    const opti: LassRad[] = [
      { objekt_id: '11271860', maskin_id: 'A130743', datum: '2026-10-26', volym_m3sub: 20, korstracka_m: 900 },
      { objekt_id: '11271860', maskin_id: 'A130743', datum: '2026-10-26', volym_m3sub: 20, korstracka_m: 1100 },
    ];
    const r = byggLassRader([hl('2026-10-26', 40, 'opti')], opti, new Map());
    expect(r).toEqual(opti);
  });

  it('Opti-rader helikoptern inte känner behålls', () => {
    const grot: LassRad = { objekt_id: '11271860', maskin_id: null, datum: null, volym_m3sub: 12, korstracka_m: null };
    const r = byggLassRader([hl('2026-11-04', 40, 'app')], [grot], new Map([['A130743|2026-11-04', 2]]));
    expect(r).toContainEqual(grot);
  });
});
