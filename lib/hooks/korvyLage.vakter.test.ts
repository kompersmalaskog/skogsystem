// Källvakter för steg 4N-2 del 3: körvyns läge och roll bor i useKorvyLage, anropas EN gång i sidan där startaKorvy stod (efter useMaskinLage och useMaskinSom,
// före alla som öppnar körvyn), och inget av det flyttade ligger kvar i sidan.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const sida = readFileSync('components/planering/PlannerKarna.tsx', 'utf8');
const hook = readFileSync('lib/hooks/useKorvyLage.ts', 'utf8');
const rad = (t: string, s: string) => t.indexOf(s);
const ANROP = 'const { korvyActive, setKorvyActive, korvyForceRoll, setKorvyForceRoll, korvyFarStartaRef, startaKorvy, oppnaKorvyPa, skotarKorvy, malbildRoll, hyttRoll, setKorvyAterstall } = useKorvyLage({ maskinlage, maskinSomParam, minRoll, enhetRoll, setValtObjekt });';

describe('körvyns läge — anropet i sidan', () => {
  it('useKorvyLage anropas exakt en gång med exakt de här indata och utdata', () => {
    expect(sida.match(/useKorvyLage\(\{/g)?.length).toBe(1);
    expect(sida).toContain(ANROP);
  });
  it('anropet står efter maskinläget och maskinSom, och före alla som öppnar eller läser körvyn', () => {
    const a = rad(sida, 'useKorvyLage({');
    for (const s of ['useMaskinLage({', 'useMaskinSom({', 'const minRoll:']) expect(rad(sida, s), s).toBeLessThan(a);
    for (const s of ['useMaskindatorStart({', 'setKorvyActive(false)', 'useGpsVakter({', 'useKorvyStart({', 'useKorvyKamera({', 'useKorvyLagerSynlighet(', 'useAndrasSpar({', 'if (pendingRestore.korvyActive) setKorvyAterstall(']) expect(rad(sida, s), s).toBeGreaterThan(a);
  });
});

describe('körvyns läge — flyttat bort ur sidan', () => {
  it('state, ref, callbacks, härledda roller och återgångseffekten finns inte längre i sidan', () => {
    for (const s of [
      'const [korvyActive', 'const [korvyForceRoll', 'const [korvyAterstall', 'const korvyFarStartaRef', 'korvyFarStartaRef.current =',
      'const startaKorvy = useCallback', 'const oppnaKorvyPa = useCallback', 'const skotarKorvy =', 'const malbildRoll', 'const hyttRoll =',
      'fårStartaKorvy', "from '../../lib/malbilder'",
    ]) expect(sida, s).not.toContain(s);
  });
  it('sidan har kvar det som bara SÄTTER lägena: återställningen efter auto-omladdning och stängningarna', () => {
    expect(sida).toContain('if (pendingRestore.korvyActive) setKorvyAterstall({ roll: pendingRestore.korvyForceRoll });');
    expect(sida.match(/setKorvyActive\(false\)/g)?.length).toBe(2);
    expect(sida.match(/setKorvyForceRoll\(null\)/g)?.length).toBe(2);
  });
});

describe('körvyns läge — hooken', () => {
  it('EN effekt (återgången efter auto-omladdning), ingen databas, ingen lagring', () => {
    expect(hook.match(/useEffect\(/g)?.length).toBe(1);
    expect(hook).not.toContain('supabase');
    expect(hook).not.toContain('localStorage');
    expect(hook).not.toContain('sessionStorage');
  });
  it('EN plats sätter körvyn till true och den frågar fårStartaKorvy; refen sätts i renderingen', () => {
    expect(hook.match(/setKorvyActive\(true\)/g)?.length).toBe(1);
    expect(hook).toContain('korvyFarStartaRef.current = fårStartaKorvy({ maskinlage, maskinSom: maskinSomParam });');
    expect(rad(hook, 'if (!korvyFarStartaRef.current) return false;')).toBeLessThan(rad(hook, 'setKorvyActive(true)'));
  });
  it('rollerna räknas som förut: admins val före tilldelningen, enhetens maskin först för målbilden', () => {
    expect(hook).toContain("const skotarKorvy = korvyActive && (korvyForceRoll ? korvyForceRoll === 'skotare' : minRoll === 'skotare');");
    expect(hook).toContain('const malbildRoll: Maskinroll | null = enhetRoll ?? korvyForceRoll ?? minRoll ?? null;');
    expect(hook).toContain('const hyttRoll = korvyForceRoll ?? minRoll;');
  });
  it('hookens anrop i ordning: korvyActive, korvyForceRoll, refen, två callbacks, återställningen, effekten', () => {
    const delar = hook.match(/\buse(State|Ref|Callback|Effect)\b(?=[<(])/g);
    expect(delar).toEqual(['useState', 'useState', 'useRef', 'useCallback', 'useCallback', 'useState', 'useEffect']);
  });
  it('återgången startar körvyn via startaKorvy och bara när maskinläget är känt', () => {
    const eff = hook.slice(hook.indexOf('const [korvyAterstall'));
    expect(eff).toContain('!fårStartaKorvy({ maskinlage, maskinSom: maskinSomParam })');
    expect(eff).toContain('if (korvyAterstall.roll) setKorvyForceRoll(korvyAterstall.roll);');
    expect(eff).toContain('startaKorvy();');
    expect(eff).toContain('setKorvyAterstall(null);');
  });
});
