// Källvakter för steg 4N-2 del 1: maskinens identitet (useEnhetMaskin, useMaskinSom) bor i sina hooks, anropas EN gång i sidan på exakt den plats där
// den första effekten stod, och inget av det flyttade ligger kvar i sidan.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const sida = readFileSync('app/planering/page.tsx', 'utf8');
const enhet = readFileSync('lib/hooks/useEnhetMaskin.ts', 'utf8');
const som = readFileSync('lib/hooks/useMaskinSom.ts', 'utf8');
const rad = (t: string, s: string) => t.indexOf(s);

describe('maskinens identitet — anropen i sidan', () => {
  it('useEnhetMaskin anropas exakt en gång, före "?installningar=1"-effekten', () => {
    expect(sida.match(/useEnhetMaskin\(\)/g)?.length).toBe(1);
    expect(rad(sida, 'useEnhetMaskin()')).toBeGreaterThan(0);
    expect(rad(sida, 'useEnhetMaskin()')).toBeLessThan(rad(sida, "u.searchParams.get('installningar')"));
  });
  it('useMaskinSom anropas exakt en gång, efter useGlasLage och före maskinfrågan', () => {
    expect(sida.match(/useMaskinSom\(\{/g)?.length).toBe(1);
    expect(rad(sida, 'useGlasLage(maskinlage)')).toBeLessThan(rad(sida, 'useMaskinSom({'));
    expect(rad(sida, 'useMaskinSom({')).toBeLessThan(rad(sida, 'const maskinFragaSynlig'));
  });
  it('useEnhetMaskin anropas före testläget och maskinläget som läser enhetMaskinId', () => {
    expect(rad(sida, 'useEnhetMaskin()')).toBeLessThan(rad(sida, 'const [testlage, setTestlage]'));
    expect(rad(sida, 'useEnhetMaskin()')).toBeLessThan(rad(sida, 'const maskinlage = arMaskinlage('));
  });
});

describe('maskinens identitet — flyttat bort ur sidan', () => {
  it('state, init-effekt och valjEnhetMaskin finns inte längre i sidan', () => {
    for (const s of [
      'useState<string | null>(null);\n  // enhetMaskinLast', 'setEnhetMaskinLast', 'setMaskinFragaHoppad', 'useState(false);     // "Till appen"',
      'const valjEnhetMaskin = useCallback', "has('valjmaskin')", 'sessionStorage.getItem(FRAGA_HOPPAD_NYCKEL)', 'setEnhetMaskinIdState(hamtaEnhetMaskin())',
    ]) expect(sida, s).not.toContain(s);
  });
  it('maskinSom: kontexten, väntetimern och beslutet finns inte längre i sidan', () => {
    for (const s of ['useContext(MaskinSomContext)', 'setMaskinSomVantatForLange', 'beslutaMaskinSom(', 'VANTA_MAX_MS']) expect(sida, s).not.toContain(s);
  });
  it('det sidan fortfarande äger (setEnhetMaskinIdState för testläget, valjEnhetMaskin som indata) kommer ur hooken', () => {
    expect(sida).toMatch(/const \{ enhetMaskinId, setEnhetMaskinIdState, enhetMaskinLast, maskinFragaHoppad, valjMaskinBegard, setValjMaskinBegard, valjEnhetMaskin \} = useEnhetMaskin\(\)/);
    expect(sida).toContain('const { maskinSomParam, maskinSomBeslut } = useMaskinSom({ medarbetareLaddar, roll: currentMedarbetare?.roll ?? null, dimMaskiner });');
    expect(sida).toContain('setEnhetMaskinIdState(maskinId);             // enbart state');
  });
});

describe('maskinens identitet — hookarna', () => {
  it('useEnhetMaskin har EN effekt och rör localStorage/sessionStorage bara via enhetMaskin och appStart', () => {
    expect(enhet.match(/useEffect\(/g)?.length).toBe(1);
    expect(enhet).not.toContain('supabase');
    expect(enhet).toContain('hamtaEnhetMaskin()');
    expect(enhet).toContain('sattEnhetMaskin(maskinId)');
  });
  it('init-effekten sätter "läst" SIST (frågan får inte blinka till)', () => {
    const e = enhet.slice(enhet.indexOf('useEffect('));
    expect(e.indexOf('setEnhetMaskinLast(true)')).toBeGreaterThan(e.indexOf("has('valjmaskin')"));
    expect(e.indexOf('setEnhetMaskinLast(true)')).toBeGreaterThan(e.indexOf('setEnhetMaskinIdState(hamtaEnhetMaskin())'));
  });
  it('useMaskinSom har EN effekt (väntetimern), ingen databas', () => {
    expect(som.match(/useEffect\(/g)?.length).toBe(1);
    expect(som).not.toContain('supabase');
    expect(som).toContain('clearTimeout(t)');
  });
});
