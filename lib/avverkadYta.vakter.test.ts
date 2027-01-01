// Källvakter för arealräkningen och minikartans logg (2026-12-03). Ingen av dem körs i webbläsare — de låser inkopplingen i sidan så att det gamla, tunga sättet
// inte kommer tillbaka av misstag (H8: 7,6 s per anrop, ~22 s låst per minut).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { AVVERKAT_KALLA } from './testStod/hyttsparLoggKalla';
import { Logg, LOGG_MAX, LOGG_NYCKEL } from './minikarta/logg';

const las = (f: string) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const page = las('components/planering/PlannerKarna.tsx') + '\n' + AVVERKAT_KALLA;   // arealen bor sedan steg 3E-4 i lib/hooks/useAvverkadAreal
const ram = (start: string, slut: string) => { const a = page.indexOf(start); const b = page.indexOf(slut, a); expect(a).toBeGreaterThan(-1); expect(b).toBeGreaterThan(a); return page.slice(a, b); };

describe('raknaAvverkat räknar inkrementellt', () => {
  const kropp = ram('const raknaAvverkat = useCallback(', 'useEffect(() => {\n    skordarSparDagRef.current = [];');
  const publ = ram('const publiceraAvverkat = useCallback(', 'const raknaAvverkat = useCallback(');

  it('rastrerar aldrig om alla spår: varken avverkadAreaM2 eller hyttsparTillLinjer anropas i räkningen eller publiceringen', () => {
    for (const k of [kropp, publ]) {
      expect(k).not.toMatch(/avverkadAreaM2\s*\(/);
      expect(k).not.toMatch(/hyttsparTillLinjer\s*\(/);
    }
  });
  it('spåren går till motorn (mata) och arbetet delas i skivor (SkivKorare, AVVERKAT_SKIVA_MS)', () => {
    expect(kropp).toMatch(/\.mata\(/);
    expect(kropp).toMatch(/new SkivKorare\(/);
    expect(kropp).toContain('AVVERKAT_SKIVA_MS');
  });
  it('beraknaFramsteg får det färdiga resultatet (yta) och inga spår att rastrera', () => {
    expect(publ).toMatch(/beraknaFramsteg\(\{[\s\S]*?spar: \[\][\s\S]*?yta\s*\}\)/);
  });
  it('publiceringen väntar tills allt är målat (klar()) — aldrig en halv siffra', () => {
    expect(publ).toMatch(/if \(!motor \|\| !motor\.klar\(\)\) return;/);
  });
  it('räkningen begärs bara av intervallet (var 30:e s) och av de fyra händelserna — varje orsak räknas i minutraden', () => {
    const orsaker = [...page.matchAll(/raknaAvverkat\('([a-z]+)'\)/g)].map((m) => m[1]).sort();
    expect(orsaker).toEqual(['framsteg', 'hamtad', 'indata', 'intervall']);
    expect(page).toMatch(/setInterval\(\(\) => raknaAvverkat\('intervall'\), 30 \* 1000\)/);
    expect(kropp).toMatch(/rakna\(`avverkatFran_\$\{orsak\}`\)/);
  });
  it('spåren sparas som rådata per källa (id db:<datum>:<maskin>), aldrig som färdiga segment', () => {
    expect(page).toMatch(/const bas = `db:\$\{datum\}:\$\{r\.maskin_id \?\? ''\}`/);
    expect(page).not.toMatch(/skordarSparRef\b/);
  });
});

describe('minikartans logg växer inte hela dagen', () => {
  const logg = las('lib/minikarta/logg.ts');
  const hook = las('lib/hooks/useMinikarta.ts');
  it('loggen är kapad (LOGG_MAX) och städar bort den gamla nyckeln i localStorage', () => {
    expect(logg).toMatch(/LOGG_MAX = \d+/);
    expect(logg).toMatch(/static stada\(/);
  });
  it('minikartan startar utan att läsa eller skriva localStorage-nyckeln', () => {
    expect(hook).toMatch(/Logg\.stada\(localStorage\)/);
    expect(hook).toMatch(/new Logg\(null\)/);
  });
});

describe('Logg — beteende', () => {
  const minne = () => { const m = new Map<string, string>(); return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); } }; };

  it('stada() tar bort den gamla sparade loggen (44–86 tusen tecken) ur localStorage', () => {
    const s = minne();
    s.setItem(LOGG_NYCKEL, JSON.stringify(Array.from({ length: 300 }, (_, i) => ({ t: i, text: 'x'.repeat(150) }))));
    Logg.stada(s);
    expect(s.m.has(LOGG_NYCKEL)).toBe(false);
  });
  it('stada() tål att lagringen saknas eller kastar', () => {
    expect(() => Logg.stada(null)).not.toThrow();
    expect(() => Logg.stada({ getItem: () => null, setItem: () => {}, removeItem: () => { throw new Error('nej'); } })).not.toThrow();
  });
  it('en logg utan minne skriver aldrig något (inget synkront JSON.stringify per rad) och håller högst LOGG_MAX rader', () => {
    const l = new Logg(null);
    l.start([]);
    for (let i = 0; i < LOGG_MAX * 3; i++) l.add(`rad ${i}`, i);
    expect(l.rader().length).toBe(LOGG_MAX);
    expect(l.rader()[l.rader().length - 1].text).toBe(`rad ${LOGG_MAX * 3 - 1}`);
  });
  it('LOGG_MAX är 100 (var 300: ≈ 86 000 tecken skrivna vid varje rad)', () => { expect(LOGG_MAX).toBe(100); });
});
