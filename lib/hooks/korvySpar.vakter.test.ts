// Källvakt för uppdelningen steg 4D: körspårens ritning bor i lib/hooks/useKorvySpar.ts (tre hooks); sidan äger refarna (de läses av loggningen, mätningen, lass-logiken och
// Lager-menyn) och anropar hookarna där koden stod, så effektordningen är oförändrad: ritning → loggning → redo/historik → ackumulering → auto-uppdatering → andras spår.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { KORVY_SPAR_KALLA } from '../testStod/korvySparKalla';

const page = readFileSync(new URL('../../components/planering/PlannerKarna.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

describe('steg 4D — körspårens ritning ligger i hooks', () => {
  it('sidan importerar och anropar de tre hookarna med sina refar', () => {
    expect(page).toContain("import { useKorvySparRitning, useKorvySparBas, useAndrasSpar } from '../../lib/hooks/useKorvySpar'");
    expect(page).toContain('const { ritaKorvySpar, uppdateraHyttsparLager } = useKorvySparRitning({ mapInstanceRef, hyttsparPointsRef, egetHistLinjerRef, andrasLinjerRef, hyttRollRef });');
    expect(page).toContain('useKorvySparBas({ korvyActive, mapLibreReady, valtObjekt, hyttRoll, hyttsparBasVersion, ritaKorvySpar, egetHistLinjerRef, setHyttsparBasVersion });');
    expect(page).toContain('const { andrasRoll, hamtaAndrasSpar } = useAndrasSpar({ korvyActive, valtObjekt, hyttRoll, mapInstanceRef, andrasLinjerRef, andrasFeaturesRef, ritaKorvySpar });');
  });
  it('anropen sitter där koden stod: ritning före loggningen, redo/historik före ackumuleringen, andras spår efter auto-uppdateringen', () => {
    const i = (s: string) => { const n = page.indexOf(s); expect(n, s).toBeGreaterThan(0); return n; };
    const ordning = [i('= useKorvySparRitning({'), i('= useHyttsparLogg({'), i('useKorvySparBas({'), i('useHyttsparAckumulering({'), i('AUTOMATISK APP-UPPDATERING'), i('= useAndrasSpar({'), i('PLUSRADEN, PLACERING')];
    for (let k = 1; k < ordning.length; k++) expect(ordning[k], String(k)).toBeGreaterThan(ordning[k - 1]);
  });
  it('refarna som andra delar läser ligger kvar i sidan, de tre tidsrefarna bor i hooken', () => {
    for (const s of ['const egetHistLinjerRef = useRef', 'const andrasLinjerRef = useRef', 'const andrasFeaturesRef = useRef', 'const hyttRollRef = useRef', 'hyttRollRef.current = ']) expect(page, s).toContain(s);
    for (const s of ['korvySparSenastRef', 'korvyHistKlartRef', 'korvySparTimerRef']) { expect(page, s).not.toContain(s); expect(KORVY_SPAR_KALLA, s).toContain(`const ${s} = useRef`); }
  });
  it('ingen ritnings- eller laddningslogik kvar i sidan', () => {
    for (const s of ['korsparLinjer(', "satt('hyttspar-egen-source'", 'const memo = <T,>', 'setAndrasSparLaddar', 'setAndrasSparTid', "'[Hyttspår] eget-historik:'", "'[Hyttspår] andras-hämtning:'", "'[Hyttspår] ritning:'", 'tidKlar(']) expect(page, s).not.toContain(s);
    expect(page).not.toMatch(/const ritaKorvySpar = useCallback/);
    expect(page).not.toMatch(/const hamtaAndrasSpar = useCallback/);
  });
  it('effekternas ordning i hooken är oförändrad: redo-ritning före historikens läsning', () => {
    const i = (s: string) => KORVY_SPAR_KALLA.indexOf(s);
    let fore = -1;
    for (const s of ['export function useKorvySparRitning', 'export function useKorvySparBas', 'ritaKorvySpar();\n    // eslint-disable-next-line react-hooks/exhaustive-deps\n  }, [korvyActive, mapLibreReady', ".select('objekt_id, datum, points')", 'export function useAndrasSpar', "supabase.from('hyttspar')\n        .select('datum, points')"]) { const n = i(s); expect(n, s).toBeGreaterThan(fore); fore = n; }
  });
  it('hooken läser bara (select) och ritar — rådatan hyttsparPointsRef skrivs aldrig här och inget sparas', () => {
    expect(KORVY_SPAR_KALLA).not.toMatch(/\.insert\(|\.update\(|\.upsert\(|\.delete\(|\.rpc\(/);
    expect(KORVY_SPAR_KALLA).not.toMatch(/hyttsparPointsRef\.current\s*=[^=]/);
    expect(KORVY_SPAR_KALLA).not.toContain('fetch(');
  });
  it('ritningen går genom körspårskedjan (lib/korspar) och delningen mot den andra maskinen (lib/korsparKlart)', () => {
    expect(KORVY_SPAR_KALLA).toContain('korsparLinjer(hyttsparPointsRef.current as any)');
    expect(KORVY_SPAR_KALLA).toContain("import { delaKlart, delaUtanfor } from '../korsparKlart'");
    expect((KORVY_SPAR_KALLA.match(/cachadeKorspar\(/g) || []).length).toBe(3);   // historik, den andres, virkesobjektets
  });
});
