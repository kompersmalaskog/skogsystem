import { describe, expect, it } from 'vitest';
import { narmasteLarmplatser } from './nod';

const p = (namn: string, lat: number, lng: number, beskrivning: string | null = null) => ({ namn, lat, lng, beskrivning });

describe('narmasteLarmplatser', () => {
  it('närmast först, högst tre, bara inom 5 km', () => {
    const alla = [p('Långt bort', 57.5, 15.0), p('B', 57.02, 15.0), p('A', 57.001, 15.0, 'Avlägg 01-3 · gräskulla\nVid bommen'), p('C', 57.03, 15.0), p('D', 57.04, 15.0)];
    const ut = narmasteLarmplatser(alla, { lat: 57.0, lng: 15.0 });
    expect(ut.map((x) => x.namn)).toEqual(['A', 'B', 'C']);
    expect(ut[0].avlagg).toBe('Avlägg 01-3 · gräskulla');
    expect(ut[0].avstand_m).toBe(111);
  });
  it('utan position gissas ingen larmplats', () => {
    expect(narmasteLarmplatser([p('A', 57, 15)], null)).toEqual([]);
  });
});
