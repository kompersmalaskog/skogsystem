// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { antalPunkter, kartaStorlek, lagringsStorlek, minneOchDom, nyckelUtanId } from './mattVaxer';

describe('antalPunkter', () => {
  it('räknar punkter i alla geometrityper och är ofarlig för skräp', () => {
    expect(antalPunkter([1, 2])).toBe(1);
    expect(antalPunkter([[1, 2], [3, 4], [5, 6]])).toBe(3);
    expect(antalPunkter([[[1, 2], [3, 4]], [[5, 6]]])).toBe(3);
    expect(antalPunkter(undefined)).toBe(0);
    expect(antalPunkter('x')).toBe(0);
    let djup: unknown = [1, 2]; for (let i = 0; i < 50; i++) djup = [djup];
    expect(antalPunkter(djup)).toBe(0);   // djupgräns
  });
});

describe('kartaStorlek — kartans data i minnet', () => {
  const kalla = (data: unknown) => ({ getSource: () => ({ _data: data }) });
  const linje = (n: number) => ({ type: 'Feature', geometry: { type: 'LineString', coordinates: Array.from({ length: n }, (_, i) => [i, i]) }, properties: {} });
  it('summerar GeoJSON-källornas features och punkter och visar de största var för sig', () => {
    const map = { style: { _order: ['a', 'b', 'c'], tileManagers: {
      'hyttspar-egen-source': kalla({ geojson: { type: 'FeatureCollection', features: [linje(500), linje(300)] } }),
      'markers-source': kalla({ geojson: { type: 'FeatureCollection', features: Array.from({ length: 100 }, () => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [1, 2] }, properties: {} })) } }),
      'uppdaterbar': kalla({ updateable: new Map([['1', {}], ['2', {}]]) }),
      'rutor': kalla({ url: 'x' }),   // ingen GeoJSON: räknas inte
    } } };
    expect(kartaStorlek(map)).toEqual({ kallor: 3, features: 104, punkter: 902, 'k_hyttspar-egen-source': 800, 'k_markers-source': 100, k_uppdaterbar: 2, lager: 3 });
  });
  it('okänd MapLibre-version eller ingen karta: tomt, aldrig ett fel', () => {
    expect(kartaStorlek(null)).toEqual({});
    expect(kartaStorlek({ style: {} })).toEqual({});
    expect(kartaStorlek({ style: { tileManagers: { x: { getSource: () => { throw new Error('nej'); } } } } })).toEqual({ kallor: 0, features: 0, punkter: 0 });
  });
});

describe('lagringsStorlek', () => {
  const lagring = (o: Record<string, string>) => ({ length: Object.keys(o).length, key: (i: number) => Object.keys(o)[i] ?? null, getItem: (k: string) => o[k] ?? null });
  it('summerar tecken, pekar ut den största nyckeln utan id:n och ger de kända köerna var för sig', () => {
    const l = lagring({ a: 'xx', 'instruktion_sett_v1:11271849:6f1e8c34-8f0d-4d6a-9a52-3b6b0c9d5e11': 'y'.repeat(500), larm_visat_ko_v1: '[1,2,3]' });
    const r = lagringsStorlek(l, ['larm_visat_ko_v1', 'finns_inte']);
    expect(r.nycklar).toBe(3);
    expect(r.storst).toBe('instruktion_sett_v1:11271849:6f1e8c34-8f0d-4d6a-9a52-3b6b0c9d5e11'.length + 500);
    expect(r.storstNyckel).toBe('instruktion_sett_v1:id:id');
    expect(r.k_larm_visat_ko_v1).toBe(7);
    expect(r.k_finns_inte).toBeUndefined();
  });
  it('avstängd lagring ger tomt', () => {
    expect(lagringsStorlek(null)).toEqual({});
    expect(lagringsStorlek({ length: 1, key: () => { throw new Error('x'); }, getItem: () => null })).toEqual({});
  });
});

describe('nyckelUtanId', () => {
  it('tar bort uuid, långa tal och långa slumpade delar', () => {
    expect(nyckelUtanId('a:123:abc')).toBe('a:123:abc');
    expect(nyckelUtanId('a:12345:6f1e8c34-8f0d-4d6a-9a52-3b6b0c9d5e11')).toBe('a:id:id');
  });
});

describe('minneOchDom', () => {
  it('ger DOM-noder för ett dokument (och heap i Chrome)', () => {
    const r = minneOchDom(document, document);
    expect(typeof r.domHuvud).toBe('number'); expect(typeof r.domPip).toBe('number');
  });
});
