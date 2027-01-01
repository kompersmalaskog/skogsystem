// Källvakter för steg 4N-2 del 2: testläge, maskinläge och enhetens roll bor i useMaskinLage, anropas EN gång i sidan på den plats där
// `testlage` deklarerades (efter useEnhetMaskin, före useGlasLage och useMaskinSom), och inget av det flyttade ligger kvar i sidan.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const sida = readFileSync('components/planering/PlannerKarna.tsx', 'utf8');
const hook = readFileSync('lib/hooks/useMaskinLage.ts', 'utf8');
const rad = (t: string, s: string) => t.indexOf(s);

describe('maskinläget — anropet i sidan', () => {
  it('useMaskinLage anropas exakt en gång, efter useEnhetMaskin och före useGlasLage och useMaskinSom', () => {
    expect(sida.match(/useMaskinLage\(\{/g)?.length).toBe(1);
    expect(rad(sida, 'useEnhetMaskin()')).toBeLessThan(rad(sida, 'useMaskinLage({'));
    expect(rad(sida, 'useMaskinLage({')).toBeLessThan(rad(sida, 'useGlasLage(maskinlage)'));
    expect(rad(sida, 'useGlasLage(maskinlage)')).toBeLessThan(rad(sida, 'useMaskinSom({'));
  });
  it('useGlasLage anropas exakt en gång (efter useMaskinLage, som ger maskinlage)', () => {
    expect(sida.match(/useGlasLage\(/g)?.length).toBe(1);
  });
  it('anropet får sina indata från enhetens maskin, serial-GPS:en och registret', () => {
    expect(sida).toContain('const { testlage, setTestlage, testlageAktivRef, maskinlage, enhetRoll, enhetRollRef } = useMaskinLage({ serialGpsAktiv, enhetMaskinId, dimMaskiner });');
  });
  it('allt annat som läser maskinläget (maskinfrågan, objektvalet, körvyn) står efter anropet', () => {
    for (const s of ['const maskinFragaSynlig', 'const nyttObjektval', 'const startaVisaSomMaskin', 'useBakgrundsNedladdning(']) expect(rad(sida, 'useMaskinLage({'), s).toBeLessThan(rad(sida, s));
  });
});

describe('maskinläget — flyttat bort ur sidan', () => {
  it('state, ref, effekt, maskinläget och rollen finns inte längre i sidan', () => {
    for (const s of [
      'useState<{ maskinId: string; etikett: string } | null>(null)', 'const testlageAktivRef = useRef(false)', 'testlageAktivRef.current = !!testlage',
      'arMaskinlage(', 'const enhetRoll = enhetMaskinId ?', 'const enhetRollRef = useRef(enhetRoll)', 'enhetRollRef.current = enhetRoll', 'rollForMaskin(',
    ]) expect(sida, s).not.toContain(s);
  });
  it('sidan sätter fortfarande testläget och den synkrona flaggan (startaVisaSomMaskin) — via hookens sättare och ref', () => {
    expect(sida).toMatch(/^\s*testlageAktivRef\.current = true;\s+\/\/ SYNKRONT/m);
    expect(sida).toMatch(/^\s*setTestlage\(\{ maskinId, etikett: maskinId \}\);/m);
  });
});

describe('maskinläget — hooken', () => {
  it('EN effekt (aktiv-flaggan), ingen databas, ingen lagring', () => {
    expect(hook.match(/useEffect\(/g)?.length).toBe(1);
    expect(hook).not.toContain('supabase');
    expect(hook).not.toContain('localStorage');
  });
  it('maskinläget räknas av arMaskinlage med testläget som boolean och rollen ur registret', () => {
    expect(hook).toContain('arMaskinlage(serialGpsAktiv, !!testlage, enhetMaskinId)');
    expect(hook).toContain('enhetMaskinId ? rollForMaskin(dimMaskiner, enhetMaskinId) : null');
  });
  it('aktiv-flaggan följer testläget och roll-refen sätts i renderingen (inte i en effekt)', () => {
    expect(hook).toContain('testlageAktivRef.current = !!testlage');
    expect(hook).toContain('enhetRollRef.current = enhetRoll;');
    expect(hook.indexOf('enhetRollRef.current = enhetRoll;')).toBeGreaterThan(hook.indexOf('useRef(enhetRoll)'));
  });
});
