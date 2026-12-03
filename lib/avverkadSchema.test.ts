import { describe, it, expect, vi } from 'vitest';
import { SkivKorare, yielda } from './avverkadSchema';

/** Eget "uppehåll": köar och kör för hand, så testet styr exakt när nästa skiva får gå. */
function manuell() {
  const ko: (() => void)[] = [];
  return { ide: (f: () => void) => { ko.push(f); }, kor: () => { const f = ko.shift(); f?.(); return !!f; }, langd: () => ko.length };
}

describe('SkivKorare — arbete i skivor med uppehåll emellan', () => {
  it('kör en skiva per uppehåll tills den säger klart, och anropar klart() EN gång', () => {
    const m = manuell();
    let kvar = 3;
    const klart = vi.fn();
    const k = new SkivKorare(() => --kvar <= 0, klart, m.ide);
    k.starta();
    expect(k.kaor).toBe(true);
    expect(m.langd()).toBe(1);                                // inget körs förrän webbläsaren fått andas
    m.kor(); expect(klart).not.toHaveBeenCalled();
    m.kor(); expect(klart).not.toHaveBeenCalled();
    m.kor(); expect(klart).toHaveBeenCalledTimes(1);
    expect(k.kaor).toBe(false);
    expect(m.langd()).toBe(0);
  });

  it('starta() medan en körning pågår startar ingen andra (inga dubbla körningar)', () => {
    const m = manuell();
    let kvar = 2;
    const k = new SkivKorare(() => --kvar <= 0, () => {}, m.ide);
    k.starta(); k.starta(); k.starta();
    expect(m.langd()).toBe(1);
  });

  it('efter klart går det att starta igen (nästa omgång nya punkter)', () => {
    const m = manuell();
    const klart = vi.fn();
    const k = new SkivKorare(() => true, klart, m.ide);
    k.starta(); m.kor();
    k.starta(); m.kor();
    expect(klart).toHaveBeenCalledTimes(2);
  });

  it('ett kast i skivan fäller aldrig sidan: körningen avslutas och felet loggas', () => {
    const m = manuell();
    const fel = vi.spyOn(console, 'error').mockImplementation(() => {});
    const klart = vi.fn();
    const k = new SkivKorare(() => { throw new Error('bang'); }, klart, m.ide);
    k.starta();
    expect(() => m.kor()).not.toThrow();
    expect(k.kaor).toBe(false);
    expect(fel).toHaveBeenCalled();
    fel.mockRestore();
  });

  it('stoppa() (objektbyte, körvyn stängs) gör att en köad skiva aldrig körs', () => {
    const m = manuell();
    const skiva = vi.fn(() => true);
    const k = new SkivKorare(skiva, () => {}, m.ide);
    k.starta(); k.stoppa(); m.kor();
    expect(skiva).not.toHaveBeenCalled();
    k.starta();
    expect(m.langd()).toBe(0);
  });

  it('yielda kör funktionen i en EGEN uppgift, inte synkront', async () => {
    let kord = false;
    yielda(() => { kord = true; });
    expect(kord).toBe(false);
    await new Promise((r) => setTimeout(r, 20));
    expect(kord).toBe(true);
  });
});
