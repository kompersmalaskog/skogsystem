// @vitest-environment jsdom
import { describe, expect, it, beforeEach } from 'vitest';
import { forval, lasSett, naraPunkt, sparaSett, stegaSett, SETT_RADIE_M, NARA_RADIE_M } from './egenkontrollSett';

const av = (o: Record<string, number>) => new Map(Object.entries(o).map(([k, m]) => [k, { m }]));

describe('stegaSett', () => {
  it('inom 25 m blir punkten besökt, och bara den är ny', () => {
    const r = stegaSett(new Set(), av({ a: 10, b: SETT_RADIE_M, c: SETT_RADIE_M + 1 }), 8);
    expect([...r.sett].sort()).toEqual(['a', 'b']);
    expect(r.nya.sort()).toEqual(['a', 'b']);
  });
  it('en besökt punkt förblir besökt, och är inte ny igen (ingen ny vibration)', () => {
    const r = stegaSett(new Set(['a']), av({ a: 200, b: 5 }), 8);
    expect([...r.sett].sort()).toEqual(['a', 'b']);
    expect(r.nya).toEqual(['b']);
  });
  it('en dålig fix räknas inte', () => {
    const fore = new Set<string>();
    const r = stegaSett(fore, av({ a: 5 }), 60);
    expect(r.sett).toBe(fore);
    expect(r.nya).toEqual([]);
  });
});

describe('naraPunkt', () => {
  it('närmaste inom 30 m som varken är besökt eller besvarad — högst en', () => {
    expect(naraPunkt(av({ a: 20, b: 12, c: 5 }), new Set(['c']), new Set())).toBe('b');
    expect(naraPunkt(av({ a: 20, b: 12 }), new Set(), new Set(['b']))).toBe('a');
    expect(naraPunkt(av({ a: NARA_RADIE_M + 1 }), new Set(), new Set())).toBeNull();
  });
});

describe('forval', () => {
  const s = new Set(['p1']);
  it('utförandet är förvalt Bra, besökt planpunkt OK, obesökt ingenting, besvarad ingenting', () => {
    expect(forval({ id: 'u', del: 'utforande', status: null, harPlats: false }, s)).toBe('bra');
    expect(forval({ id: 'p1', del: 'plan', status: null, harPlats: true }, s)).toBe('ok');
    expect(forval({ id: 'p2', del: 'plan', status: null, harPlats: true }, s)).toBeNull();
    expect(forval({ id: 'p1', del: 'plan', status: null, harPlats: false }, s)).toBeNull();
    expect(forval({ id: 'u', del: 'utforande', status: 'battre', harPlats: false }, s)).toBeNull();
  });
});

describe('lagring', () => {
  beforeEach(() => localStorage.clear());
  it('per runda, och trasigt innehåll ger tomt', () => {
    sparaSett('r1', new Set(['a', 'b']));
    expect([...lasSett('r1')].sort()).toEqual(['a', 'b']);
    expect(lasSett('r2').size).toBe(0);
    localStorage.setItem('ek_sett_v1:r3', '{inte json');
    expect(lasSett('r3').size).toBe(0);
  });
});
