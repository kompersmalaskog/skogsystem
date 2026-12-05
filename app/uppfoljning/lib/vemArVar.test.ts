import { describe, it, expect } from 'vitest';
import { arbetsdagarSedan, arNu, dagText, skotareSenast, paTraktText, skotareStatus, type LassRad } from './vemArVar';

const IDAG = '2026-12-07'; // måndag

describe('arbetsdagar', () => {
  it('räknar bara mån–fre efter dagen', () => {
    expect(arbetsdagarSedan('2026-12-07', IDAG)).toBe(0);
    expect(arbetsdagarSedan('2026-12-04', IDAG)).toBe(1); // fredag → måndag
    expect(arbetsdagarSedan('2026-12-03', IDAG)).toBe(2);
    expect(arbetsdagarSedan('2026-12-02', IDAG)).toBe(3);
  });
  it('nu = högst två arbetsdagar bort, aldrig framtid', () => {
    expect(arNu('2026-12-03', IDAG)).toBe(true);
    expect(arNu('2026-12-02', IDAG)).toBe(false);
    expect(arNu('2026-12-08', IDAG)).toBe(false);
    expect(arNu(null, IDAG)).toBe(false);
  });
  it('dagtext i ord', () => {
    expect(dagText(IDAG, IDAG)).toBe('idag');
    expect(dagText('2026-12-06', IDAG)).toBe('igår');
    expect(dagText('2026-11-20', IDAG)).toBe('20 nov');
  });
});

const r = (maskin_id: string, objekt_id: string, datum: string, kalla = 'app', volym_m3sub = 10): LassRad => ({ maskin_id, objekt_id, datum, kalla, volym_m3sub });

describe('skotareSenast', () => {
  it('senaste dagen och trakten, Opti/app före manuell samma dag', () => {
    const m = skotareSenast([
      r('810', 'lidhem', '2026-12-01'),
      r('810', 'man', '2026-12-04', 'manuell', 99),
      r('810', 'softe', '2026-12-04', 'opti', 5),
    ], new Set());
    expect(m.get('810')).toEqual({ datum: '2026-12-04', objektId: 'softe' });
  });
  it('bara manuella den dagen räknas', () => {
    const m = skotareSenast([r('810', 'man', '2026-12-04', 'manuell')], new Set());
    expect(m.get('810')?.objektId).toBe('man');
  });
  it('klar trakt är aldrig "kör"', () => {
    const m = skotareSenast([r('810', 'lidhem', '2026-12-04')], new Set(['lidhem']));
    expect(m.get('810')).toEqual({ datum: '2026-12-04', objektId: null });
  });
});

describe('paTraktText', () => {
  it('grön när den kör där nu, grå senast här annars, ingenting utan data', () => {
    expect(paTraktText('Skördare', { namn: 'Giant', datum: '2026-12-04' }, IDAG)).toEqual({ text: 'Skördare Giant · 4 dec', nu: true });
    expect(paTraktText('Skördare', { namn: 'Giant', datum: '2026-11-23' }, IDAG)).toEqual({ text: 'Skördare Giant senast här 23 nov', nu: false });
    expect(paTraktText('Skördare', { namn: 'Giant', datum: null }, IDAG)).toBeNull();
    expect(paTraktText('Skördare', null, IDAG)).toBeNull();
  });
});

describe('skotareStatus', () => {
  const namn = (id: string) => ({ lidhem: 'Lidhem', softe: 'Söftesmåla' } as Record<string, string>)[id] ?? null;
  it('inga lass på över två arbetsdagar → orange', () => {
    expect(skotareStatus({ datum: '2026-11-20', objektId: null }, new Set(), namn, IDAG)).toEqual({ text: 'Inga lass sedan 20 nov', varning: true });
  });
  it('kör på en trakt utanför gruppen → grå', () => {
    expect(skotareStatus({ datum: '2026-12-04', objektId: 'lidhem' }, new Set(['softe']), namn, IDAG)).toEqual({ text: 'Kör Lidhem · 4 dec', varning: false });
  });
  it('kör på sin egen trakt eller på en klar trakt → ingen rad', () => {
    expect(skotareStatus({ datum: '2026-12-04', objektId: 'softe' }, new Set(['softe']), namn, IDAG)).toBeNull();
    expect(skotareStatus({ datum: '2026-12-04', objektId: null }, new Set(['softe']), namn, IDAG)).toBeNull();
    expect(skotareStatus(undefined, new Set(), namn, IDAG)).toBeNull();
  });
});
