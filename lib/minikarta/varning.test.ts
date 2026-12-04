import { describe, it, expect } from 'vitest';
import { stegaVarning, nivaFor, VARN_FARG, GRANS_FARG, TROSKLAR, type VarnKalla, type VarnState } from './varning';

const k = (id: string, typ: VarnKalla['typ'], d: number): VarnKalla => ({ id, typ, avstandM: d });
const kor = (steg: Array<VarnKalla[]>) => { let s: VarnState = {}; const ut: string[][] = []; for (const kallor of steg) { const r = stegaVarning(s, kallor); s = r.state; ut.push(r.handelser.map((h) => `${h.id}:${h.niva}`)); } return ut; };

describe('nivå per avstånd', () => {
  it('fara: diskret vid 50 m, tydlig vid 20 m (gränsvärdena räknas in)', () => {
    expect(nivaFor('fara', 80)).toBe(0); expect(nivaFor('fara', 50)).toBe(1); expect(nivaFor('fara', 21)).toBe(1); expect(nivaFor('fara', 20)).toBe(2);
  });
  it('kultur/RAÄ: EN nivå, vid larmradien 40 m (då larmraden kommer) — ingen andra, starkare nivå', () => {
    expect(nivaFor('kultur', 41)).toBe(0); expect(nivaFor('kultur', 40)).toBe(1); expect(nivaFor('kultur', 3)).toBe(1);
  });
  it('hänsynsyta: bara själva inkörningen, en nivå (en mjuk puls)', () => { expect(nivaFor('hansyn', 5)).toBe(0); expect(nivaFor('hansyn', 0)).toBe(1); });
  it('traktgränsen: en svag nivå vid 15 m', () => { expect(nivaFor('grans', 30)).toBe(0); expect(nivaFor('grans', 16)).toBe(0); expect(nivaFor('grans', 15)).toBe(1); expect(nivaFor('grans', 2)).toBe(1); });
  it('okänt avstånd varnar aldrig', () => { expect(nivaFor('fara', Infinity)).toBe(0); expect(nivaFor('fara', NaN)).toBe(0); });
});

describe('en gång per närmande', () => {
  it('närmar sig fara: 50 m ger nivå 1, 20 m nivå 2, sedan tyst hur nära man än kommer', () => {
    expect(kor([[k('a', 'fara', 90)], [k('a', 'fara', 48)], [k('a', 'fara', 45)], [k('a', 'fara', 18)], [k('a', 'fara', 10)], [k('a', 'fara', 2)]])).toEqual([[], ['a:1'], [], ['a:2'], [], []]);
  });
  it('kommer man direkt in nära (hoppar över 50 m) får man bara den tydliga', () => {
    expect(kor([[k('a', 'fara', 200)], [k('a', 'fara', 15)]])).toEqual([[], ['a:2']]);
  });
  it('GPS-brus kring 50 m ger inte nya varningar (hysteres)', () => {
    expect(kor([[k('a', 'fara', 49)], [k('a', 'fara', 52)], [k('a', 'fara', 49)], [k('a', 'fara', 55)], [k('a', 'fara', 48)]])).toEqual([['a:1'], [], [], [], []]);
  });
  it('kör man bort (över 70 m) och tillbaka varnar den en gång till', () => {
    expect(kor([[k('a', 'fara', 40)], [k('a', 'fara', 80)], [k('a', 'fara', 40)]])).toEqual([['a:1'], [], ['a:1']]);
  });
  it('tydlig varning igen först när man varit bortom 30 m', () => {
    expect(kor([[k('a', 'fara', 15)], [k('a', 'fara', 25)], [k('a', 'fara', 15)], [k('a', 'fara', 40)], [k('a', 'fara', 15)]])).toEqual([['a:2'], [], [], [], ['a:2']]);
  });
  it('olika källor varnar var för sig', () => {
    expect(kor([[k('a', 'fara', 40), k('b', 'kultur', 40)]])[0].sort()).toEqual(['a:1', 'b:1']);
  });
  it('flera samma sekund: tydligast först, sedan fara före kultur före hänsyn före gräns', () => {
    const r = stegaVarning({}, [k('c', 'kultur', 10), k('f', 'fara', 10), k('g', 'grans', 5), k('h', 'hansyn', 0)]);
    expect(r.handelser.map((h) => h.id)).toEqual(['f', 'c', 'h', 'g']);
  });
  it('kultur och gräns pulserar EN gång per närmande — kör man runt vid gränsen tjatar det inte', () => {
    expect(kor([[k('c', 'kultur', 39)], [k('c', 'kultur', 20)], [k('c', 'kultur', 45)], [k('c', 'kultur', 39)]])).toEqual([['c:1'], [], [], []]);
    expect(kor([[k('g', 'grans', 14)], [k('g', 'grans', 5)], [k('g', 'grans', 25)], [k('g', 'grans', 14)], [k('g', 'grans', 35)], [k('g', 'grans', 14)]])).toEqual([['g:1'], [], [], [], [], ['g:1']]);
  });
  it('bara faran pulserar vidare: faraPagar är sann så länge maskinen är inom 20 m (hysteres 30 m) och aldrig för kultur, hänsyn eller gräns', () => {
    let s: VarnState = {}; const pagar: boolean[] = [];
    for (const d of [90, 45, 18, 10, 25, 29, 31, 15, 60]) { const r = stegaVarning(s, [k('a', 'fara', d)]); s = r.state; pagar.push(r.faraPagar); }
    expect(pagar).toEqual([false, false, true, true, true, true, false, true, false]);
    expect(stegaVarning({}, [k('c', 'kultur', 5), k('h', 'hansyn', 0), k('g', 'grans', 3)]).faraPagar).toBe(false);
  });
  it('hänsynsytan varnar bara när man kör in, en gång', () => {
    expect(kor([[k('h', 'hansyn', 30)], [k('h', 'hansyn', 0)], [k('h', 'hansyn', 0)], [k('h', 'hansyn', 20)], [k('h', 'hansyn', 0)]])).toEqual([[], ['h:1'], [], [], ['h:1']]);
  });
  it('färgen är symbolens: fara röd, kultur brun, hänsyn grön, gräns gul (kartans snitsel, inte Viktigt-gult). Viktigt har ingen egen puls — det larmar som kort (lib/larm)', () => {
    expect(new Set(Object.values(VARN_FARG)).size).toBe(4);
    expect(VARN_FARG.grans).toBe(GRANS_FARG);
    expect(GRANS_FARG).toBe('#fbbf24');
    expect(stegaVarning({}, [k('f', 'fara', 10)]).handelser[0].farg).toBe(VARN_FARG.fara);
  });
  it('källor som försvunnit glöms (nytt objekt, ny varning)', () => {
    const r1 = stegaVarning({}, [k('a', 'fara', 10)]);
    const r2 = stegaVarning(r1.state, []);
    expect(r2.state).toEqual({});
    expect(stegaVarning(r2.state, [k('a', 'fara', 10)]).handelser).toHaveLength(1);
  });
  it('gränserna är de beställda: 50 och 20', () => { expect(TROSKLAR.fara.l1).toBe(50); expect(TROSKLAR.fara.l2).toBe(20); });
});
