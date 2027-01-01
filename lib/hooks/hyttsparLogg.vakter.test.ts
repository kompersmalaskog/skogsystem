// Källvakt för uppdelningen steg 3E-4: hyttspårets loggning och arealen bor i hooks, sidan äger bara refarna och anropar dem där blocken stod.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { HYTTSPAR_LOGG_KALLA, AVVERKAT_KALLA } from '../testStod/hyttsparLoggKalla';

const page = readFileSync(new URL('../../components/planering/PlannerKarna.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

describe('steg 3E-4 — hyttspår och areal ligger i hooks', () => {
  it('sidan anropar hookarna och äger refarna (de delas med auto-uppdateringen, ritningen och arealen)', () => {
    expect(page).toContain("import { useHyttsparLogg, useHyttsparAckumulering } from '@/lib/hooks/useHyttsparLogg'");
    expect(page).toContain("import { useAvverkadAreal } from '@/lib/hooks/useAvverkadAreal'");
    expect(page).toMatch(/const \{ sparaHyttspar, rullaTillNyDag, skapaHyttsparRadVidForstaPunkt \} = useHyttsparLogg\(\{ refs: hyttsparRefs,/);
    expect(page).toMatch(/useHyttsparAckumulering\(\{ refs: hyttsparRefs,/);
    expect(page).toMatch(/const \{ avverkat, framsteg, framstegIndataRef, raknaAvverkat \} = useAvverkadAreal\(\{/);
    for (const ref of ['hyttsparRowIdRef', 'hyttsparPointsRef', 'hyttsparSealingRef', 'hyttsparSaveTimerRef', 'hyttsparSkaparRef', 'hyttsparSyncedRef']) expect(page).toContain(`const ${ref} = useRef`);
  });
  it('ordningen i sidan är oförändrad: livscykeln före ritningen av basen, ackumuleringen efter, arealen efter figurens effekter', () => {
    const iLogg = page.indexOf('= useHyttsparLogg({'), iRita = page.indexOf('// Rita det INLADDADE eget-spåret'), iAck = page.indexOf('useHyttsparAckumulering({'), iAreal = page.indexOf('= useAvverkadAreal({');
    expect(iLogg).toBeGreaterThan(0); expect(iRita).toBeGreaterThan(iLogg); expect(iAck).toBeGreaterThan(iRita); expect(iAreal).toBeGreaterThan(iAck);
  });
  it('inga databasanrop mot hyttspar och ingen arealräkning kvar i sidan', () => {
    expect(page).not.toMatch(/rpc\('hyttspar_append'/);
    expect(page).not.toMatch(/new AvverkadYta|new SkivKorare|beraknaFramsteg\(/);
    expect(page).not.toMatch(/\.insert\(hyttsparInsertRad/);
  });
  it('hookarna håller sig till rådata och till testläget', () => {
    expect(HYTTSPAR_LOGG_KALLA).toContain('if (testlageAktivRef.current) return;   // TESTLÄGE: logga aldrig hyttspår');
    expect(HYTTSPAR_LOGG_KALLA).toContain('if (testlageAktivRef.current) return;   // TESTLÄGE: ingen hyttspår-rad skapas/återupptas/skrivs');
    expect(HYTTSPAR_LOGG_KALLA).not.toMatch(/hyttsparRitadeLinjer|jamnaSpar/);
    expect(AVVERKAT_KALLA).not.toMatch(/hyttsparRitadeLinjer|jamnaSpar|korsparLinjer/);
  });
});
