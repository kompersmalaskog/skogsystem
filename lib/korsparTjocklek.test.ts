// @vitest-environment jsdom
// Körspårens tjocklek per roll (Daniel/Elefanten 2026-12-01): sparas per maskin, Mellan = som förut, uttrycken är giltiga MapLibre-uttryck.
import { describe, it, expect, beforeEach } from 'vitest';
import * as spec from '@maplibre/maplibre-gl-style-spec';
import { STANDARD_TJOCKLEK, TJOCKLEK_FAKTOR, arStandardTjocklek, hamtaTjocklek, sparaTjocklek, tjocklekNyckel, tolkaTjocklek } from './korsparTjocklek';
import { BAND_BREDD_M, BAND_KANT_M, BAND_KANT_SUDD_M, MITTLINJE_BREDD, kartSpar, meterBredd, mittBredd, bandPerRoll } from './sparStil';
import { miniSparBredd, miniSparMittBredd, MINI_SPAR_BREDD, MINI_SPAR_MITT_BREDD } from './minikarta/miniStil';

const feature = (ute: boolean) => ({ type: 'Feature', properties: ute ? { ute: true } : { band: 'skordare' }, geometry: { type: 'LineString', coordinates: [[0, 0], [1, 1]] } } as any);
const bredd = (uttryck: any, ute: boolean, zoom: number): number => {
  const r = spec.expression.createPropertyExpression(uttryck, { type: 'number', 'property-type': 'data-driven', expression: { interpolated: true, parameters: ['zoom', 'feature'] } } as any);
  if (r.result !== 'success') throw new Error(JSON.stringify((r as any).value));
  return (r.value as any).evaluate({ zoom }, feature(ute));
};

describe('lagring per maskin', () => {
  beforeEach(() => { localStorage.clear(); });
  it('standard är Mellan på båda — och inget sparat', () => {
    expect(hamtaTjocklek('A130743')).toEqual(STANDARD_TJOCKLEK);
    expect(arStandardTjocklek(STANDARD_TJOCKLEK)).toBe(true);
  });
  it('valet gäller bara den maskin det gjordes för, och består', () => {
    sparaTjocklek('A130743', { skordare: 'mellan', skotare: 'bred' });
    expect(hamtaTjocklek('A130743')).toEqual({ skordare: 'mellan', skotare: 'bred' });
    expect(hamtaTjocklek('A030353')).toEqual(STANDARD_TJOCKLEK);
  });
  it('tillbaka till Mellan på båda tar bort nyckeln', () => {
    sparaTjocklek('X', { skordare: 'tunn', skotare: 'mellan' });
    expect(localStorage.getItem(tjocklekNyckel('X'))).not.toBeNull();
    sparaTjocklek('X', STANDARD_TJOCKLEK);
    expect(localStorage.getItem(tjocklekNyckel('X'))).toBeNull();
  });
  it('ett trasigt värde ger standard, aldrig ett kast', () => {
    for (const raw of ['', 'abc', '{"skordare":"jättetjock"}', '[]', 'null']) expect(tolkaTjocklek(raw)).toEqual(STANDARD_TJOCKLEK);
    expect(tolkaTjocklek('{"skordare":"tunn"}')).toEqual({ skordare: 'tunn', skotare: 'mellan' });
  });
});

describe('kartSpar: Mellan är exakt som förut', () => {
  it('utan tjocklek, med Mellan på båda och med null är uttrycken byte för byte desamma som förut', () => {
    const gammal = { bredd: meterBredd(BAND_BREDD_M, 1), kantBredd: meterBredd(BAND_KANT_M, 1.5), kantSudd: meterBredd(BAND_KANT_SUDD_M, 0.5) };
    for (const tj of [undefined, null, STANDARD_TJOCKLEK]) {
      const s = kartSpar('egen', false, tj as any);
      expect(JSON.stringify(s.bredd)).toBe(JSON.stringify(gammal.bredd));
      expect(JSON.stringify(s.kantBredd)).toBe(JSON.stringify(gammal.kantBredd));
      expect(JSON.stringify(s.kantSudd)).toBe(JSON.stringify(gammal.kantSudd));
    }
    expect(mittBredd(null)).toBe(MITTLINJE_BREDD);
    expect(mittBredd(STANDARD_TJOCKLEK)).toBe(MITTLINJE_BREDD);
  });
});

describe('tjocklek per roll', () => {
  it('skördarens band följer skördarens val, skotarens (ute) följer skotarens', () => {
    const tj = { skordare: 'tunn', skotare: 'bred' } as const;
    const s = kartSpar('egen', false, tj);
    const m = (f: number) => bredd(meterBredd(BAND_BREDD_M * f, 1), false, 17);
    expect(bredd(s.bredd, false, 17)).toBeCloseTo(m(TJOCKLEK_FAKTOR.tunn), 6);
    expect(bredd(s.bredd, true, 17)).toBeCloseTo(m(TJOCKLEK_FAKTOR.bred), 6);
    expect(bredd(s.bredd, false, 17)).toBeLessThan(bredd(s.bredd, true, 17));
  });
  it('rollerna är oberoende: ändrar man bara skotaren rör sig inte skördarens band', () => {
    const a = kartSpar('egen', false, { skordare: 'mellan', skotare: 'tunn' });
    const b = kartSpar('egen', false, { skordare: 'mellan', skotare: 'bred' });
    for (const z of [15, 17, 19]) {   // utzoomat ligger alla på samma golv (en smal linje)
      expect(bredd(a.bredd, false, z)).toBeCloseTo(bredd(b.bredd, false, z), 6);
      expect(bredd(a.bredd, true, z)).toBeLessThan(bredd(b.bredd, true, z));
    }
  });
  it('tunn < mellan < bred på alla zoomnivåer, för kärnan, ytterkanten och mittlinjen', () => {
    for (const ute of [false, true]) for (const z of [15, 17, 20]) {
      const per = (t: 'tunn' | 'mellan' | 'bred') => kartSpar('egen', false, { skordare: t, skotare: t } as any);
      const [t, mm, b] = [per('tunn'), per('mellan'), per('bred')];
      // Mellan på båda går via standardgrenen: samma som meterBredd direkt.
      expect(bredd(t.bredd, ute, z)).toBeLessThan(bredd(mm.bredd, ute, z));
      expect(bredd(mm.bredd, ute, z)).toBeLessThan(bredd(b.bredd, ute, z));
      expect(bredd(t.kantBredd, ute, z)).toBeLessThan(bredd(b.kantBredd, ute, z));
    }
    expect(bredd(mittBredd({ skordare: 'mellan', skotare: 'tunn' }), false, 17)).toBeLessThan(bredd(MITTLINJE_BREDD as any, false, 17));
    expect(bredd(mittBredd({ skordare: 'mellan', skotare: 'bred' }), false, 17)).toBeGreaterThan(bredd(MITTLINJE_BREDD as any, false, 17));
  });
  it('mittlinjen följer SKOTARENS val, aldrig skördarens', () => {
    const a = mittBredd({ skordare: 'bred', skotare: 'mellan' });
    expect(a).toBe(MITTLINJE_BREDD);
  });
  it('uttrycken validerar i MapLibre (zoom överst, exponentiell bas 2)', () => {
    const layers: any[] = [];
    for (const sk of ['tunn', 'mellan', 'bred'] as const) for (const st of ['tunn', 'mellan', 'bred'] as const) {
      const tj = { skordare: sk, skotare: st }, s = kartSpar('egen', false, tj), id = `${sk}-${st}`;
      layers.push({ id: id + '-l', type: 'line', source: 's', paint: { 'line-color': s.farg, 'line-width': s.bredd, 'line-opacity': s.opacitet } });
      layers.push({ id: id + '-c', type: 'line', source: 's', paint: { 'line-color': s.kantFarg, 'line-width': s.kantBredd, 'line-opacity': s.kantOpacitet, 'line-blur': s.kantSudd } });
      layers.push({ id: id + '-m', type: 'line', source: 's', paint: { 'line-width': mittBredd(tj) } });
      layers.push({ id: id + '-mini', type: 'line', source: 's', paint: { 'line-width': miniSparBredd(tj) } });
      layers.push({ id: id + '-minimitt', type: 'line', source: 's', paint: { 'line-width': miniSparMittBredd(tj) } });
    }
    const fel = spec.validateStyleMin({ version: 8, sources: { s: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } } }, layers } as any);
    expect(fel.map((e: any) => e.message)).toEqual([]);
  });
  it('stoppen stiger strikt (MapLibre kräver det)', () => {
    const u = bandPerRoll(BAND_BREDD_M, 1, { skordare: 'tunn', skotare: 'bred' });
    const z = u.slice(3).filter((_: any, i: number) => i % 2 === 0);
    for (let i = 1; i < z.length; i++) expect(z[i]).toBeGreaterThan(z[i - 1]);
  });
});

describe('minikartan följer valet i sin tunnare skala', () => {
  it('standard = minikartans gamla bredder; annars per roll, och alltid tunnare än stora kartans', () => {
    expect(miniSparBredd(null)).toBe(MINI_SPAR_BREDD);
    expect(miniSparBredd(STANDARD_TJOCKLEK)).toBe(MINI_SPAR_BREDD);
    expect(miniSparMittBredd(STANDARD_TJOCKLEK)).toBe(MINI_SPAR_MITT_BREDD);
    const tj = { skordare: 'tunn', skotare: 'bred' } as const;
    const mini = miniSparBredd(tj);
    expect(bredd(mini, false, 16)).toBeCloseTo(2.2 * TJOCKLEK_FAKTOR.tunn, 3);
    expect(bredd(mini, true, 16)).toBeCloseTo(2.2 * TJOCKLEK_FAKTOR.bred, 3);
    const stor = kartSpar('egen', false, tj);
    expect(bredd(mini, false, 16)).toBeLessThan(bredd(stor.bredd, false, 16));
    expect(bredd(mini, true, 16)).toBeLessThan(bredd(stor.bredd, true, 16));
  });
});
