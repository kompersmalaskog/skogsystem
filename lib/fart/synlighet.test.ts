import { describe, expect, it } from 'vitest';
import { Synlighet } from './synlighet';

function dok(start: 'visible' | 'hidden') {
  const d = { visibilityState: start as string, lyssnare: [] as Array<() => void>, addEventListener(_: 'visibilitychange', f: () => void) { d.lyssnare.push(f); } };
  const satt = (s: 'visible' | 'hidden') => { d.visibilityState = s; d.lyssnare.forEach((f) => f()); };
  return { d, satt };
}

describe('Synlighet — tid med synligt fönster', () => {
  it('ett fönster som alltid varit synligt: allt är aktiv tid', () => {
    let nu = 0; const { d } = dok('visible');
    const s = new Synlighet(d, () => nu);
    nu = 1800; expect(s.aktivMs(nu)).toBe(1800); expect(s.dolt(nu)).toBe(0);
  });
  it('appen startar bakom ett annat program och kommer fram efter 10 min: räknas bara tiden efter att den syntes', () => {
    let nu = 0; const { d, satt } = dok('hidden');
    const s = new Synlighet(d, () => nu);
    nu = 600_000; satt('visible');
    nu = 600_900;
    expect(s.dolt(nu)).toBe(600_000);
    expect(s.aktivMs(nu)).toBe(900);   // inte 600 900 (taket i fart_logg)
  });
  it('dold en stund i mitten: den stunden dras av, och en pågående dold period räknas fram till `t`', () => {
    let nu = 0; const { d, satt } = dok('visible');
    const s = new Synlighet(d, () => nu);
    nu = 400; satt('hidden'); nu = 5400; satt('visible'); nu = 5900;
    expect(s.aktivMs(nu)).toBe(900);
    nu = 6000; satt('hidden'); nu = 7000;
    expect(s.dolt(nu)).toBe(5000 + 1000);
    expect(s.aktivMs(nu)).toBe(1000);
  });
  it('aldrig negativt', () => {
    const { d } = dok('hidden'); const s = new Synlighet(d, () => 50);
    expect(s.aktivMs(10)).toBe(0);
  });
});
