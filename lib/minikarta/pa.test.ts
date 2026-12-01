import { describe, it, expect } from 'vitest';
import { arMiniMojlig, arMinikartaMaskin, MINIKARTA_MASKINER, lasMiniLage, sparaMiniLage, klamStorlek, lasPipStorlek, sparaPipStorlek, markeraVarOppen, varOppen, stodjerMinikarta, PIP_STANDARD, PIP_MIN, PIP_MAX } from './pa';

const minne = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), m }; };

describe('brytaren: H8E -26 och Giant', () => {
  it('R64428 och Giant har minikartan, ingen annan maskin', () => {
    expect(MINIKARTA_MASKINER).toEqual(['R64428', 'PONS20SDJAA270231']);
    expect(arMinikartaMaskin('R64428')).toBe(true);
    expect(arMinikartaMaskin('PONS20SDJAA270231')).toBe(true);
    for (const id of ['R64101', 'A030353', 'A110148', '', null, undefined]) expect(arMinikartaMaskin(id as any)).toBe(false);
  });
});

describe('läget minns per maskin', () => {
  it('Alltid uppe är standard, Följer maskinen sparas per maskin', () => {
    const m = minne();
    expect(lasMiniLage('R64428', m)).toBe('alltid');
    sparaMiniLage('R64428', 'foljer', m);
    expect(lasMiniLage('R64428', m)).toBe('foljer');
    expect(lasMiniLage('A030353', m)).toBe('alltid');
  });
  it('trasigt minne kastar aldrig', () => {
    const trasig: any = { getItem: () => { throw new Error('x'); }, setItem: () => { throw new Error('x'); }, removeItem: () => { throw new Error('x'); } };
    expect(lasMiniLage('R64428', trasig)).toBe('alltid');
    expect(() => sparaMiniLage('R64428', 'foljer', trasig)).not.toThrow();
  });
});

describe('fönstrets storlek', () => {
  it('standard 360×300, klamras mellan min och max, minns per maskin', () => {
    const m = minne();
    expect(lasPipStorlek('R64428', m)).toEqual(PIP_STANDARD);
    sparaPipStorlek('R64428', { b: 500, h: 420 }, m);
    expect(lasPipStorlek('R64428', m)).toEqual({ b: 500, h: 420 });
    expect(klamStorlek({ b: 5000, h: 10 })).toEqual({ b: PIP_MAX.b, h: PIP_MIN.h });
  });
  it('en krympt rad (Följer maskinen) är inte förarens val av storlek: under minimum sparas inget', () => {
    const m = minne();
    sparaPipStorlek('R64428', { b: 500, h: 420 }, m);
    sparaPipStorlek('R64428', { b: 500, h: 96 }, m);
    expect(lasPipStorlek('R64428', m)).toEqual({ b: 500, h: 420 });
  });
  it('trasig lagring ger standard', () => {
    const m = minne(); m.setItem('minikarta_storlek_v1:R64428', 'inte json');
    expect(lasPipStorlek('R64428', m)).toEqual(PIP_STANDARD);
  });
});

describe('"var öppen" överlever omladdning', () => {
  it('flaggan sätts och tas bort', () => {
    const m = minne();
    expect(varOppen(m)).toBe(false);
    markeraVarOppen(true, m); expect(varOppen(m)).toBe(true);
    markeraVarOppen(false, m); expect(varOppen(m)).toBe(false);
  });
});

describe('webbläsarstöd', () => {
  it('bara när documentPictureInPicture finns (Safari på 810E har den inte)', () => {
    expect(stodjerMinikarta({ documentPictureInPicture: {} } as any)).toBe(true);
    expect(stodjerMinikarta({} as any)).toBe(false);
    expect(stodjerMinikarta(undefined)).toBe(false);
  });
});

describe('arMiniMojlig (testläget får prova vilken maskin som helst)', () => {
  it('riktig drift: bara maskiner i listan', () => {
    expect(arMiniMojlig('R64428', false)).toBe(true);
    expect(arMiniMojlig('PONS20SDJAA270231', false)).toBe(true);
    expect(arMiniMojlig('A030353', false)).toBe(false);
  });
  it('testläget: Giant och andra går, men aldrig utan maskin', () => {
    expect(arMiniMojlig('PONS20SDJAA270231', true)).toBe(true);
    expect(arMiniMojlig('A030353', true)).toBe(true);
    expect(arMiniMojlig(null, true)).toBe(false);
    expect(arMiniMojlig('', true)).toBe(false);
  });
});
