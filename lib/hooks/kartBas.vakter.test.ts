// Källvakter för kartbasens hooks (steg 4F-1): inkopplingen i sidan och att de flyttade effekterna inte ligger kvar där.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { KARTBAS_SYNK_KALLA, KARTBAS_LAGERVISNING_KALLA, KARTBAS_STATE_KALLA, KARTLAGERVAL_KALLA } from '../testStod/kartBasKalla';

const sida = readFileSync('components/planering/PlannerKarna.tsx', 'utf8');

describe('kartbasens hooks (4F-1)', () => {
  it('sidan anropar useKartBas (som anropar useKartBasSynk, 4N-1 del 1) och sedan useKartLagerVal (4N-1 del 2); useKartLagerVal anropar skyddslagren, Klar-hooken och lagervisningen i den ordningen', () => {
    const a = sida.indexOf('} = useKartBas({ valtObjekt });');
    const b = sida.indexOf('} = useKartLagerVal({');
    expect(a).toBeGreaterThan(0);
    expect(b).toBeGreaterThan(a);
    expect((sida.match(/useKartLagerVal\(/g) ?? []).length).toBe(1);
    const skydd = KARTLAGERVAL_KALLA.indexOf('useKorvySkyddslager(maskinId, objektId)');
    const klar = KARTLAGERVAL_KALLA.indexOf('useKorvyKlar(maskinId, objektId)');
    const vis = KARTLAGERVAL_KALLA.indexOf('useKartLagerVisning({');
    expect(skydd).toBeGreaterThan(0);
    expect(klar).toBeGreaterThan(skydd);
    expect(vis).toBeGreaterThan(klar);
    // hooksen anropas inte längre direkt i sidan
    for (const bit of ['useKorvySkyddslager(', 'useKorvyKlar(', 'useKartLagerVisning(']) expect(sida, bit).not.toContain(bit);
  });

  it('kartMoveRenderRef skapas i hooken, inte i sidan, och sidan sätter den vid varje rendering', () => {
    expect(sida).not.toMatch(/const kartMoveRenderRef = useRef/);
    expect(sida).toMatch(/\bkartMoveRenderRef\b[^}]*\} = useKartBas\(/);
    expect(KARTBAS_STATE_KALLA).toMatch(/const \{ kartMoveRenderRef \} = useKartBasSynk\(/);
    expect(sida).toMatch(/kartMoveRenderRef\.current = /);
    expect(KARTBAS_SYNK_KALLA).toMatch(/const kartMoveRenderRef = useRef\(true\);/);
  });

  it('effekterna som flyttades ligger inte kvar i sidan', () => {
    for (const bit of ["setVis('satellite-layer'", "'vida-overlay'", 'const allWmsIds = [', "map.on('move', onMove)", "'grot-shadow', 'visibility'", "'hogar-cluster', 'visibility'"]) {
      expect(sida, bit).not.toContain(bit);
    }
  });

  it('hooken rör bara det den ska: inga markeringar, ingen databas, inget React-tillstånd utöver rörelseräknaren', () => {
    for (const k of [KARTBAS_SYNK_KALLA, KARTBAS_LAGERVISNING_KALLA]) {
      expect(k).not.toMatch(/supabase/);
      expect(k).not.toMatch(/\bmarkers\b/);
    }
    expect(KARTBAS_LAGERVISNING_KALLA).not.toMatch(/useState|useRef/);
    expect((KARTBAS_SYNK_KALLA.match(/useState\(/g) ?? []).length).toBe(1);
  });

  it('useKartLagerVal skickar den egna hogarPa (inte ett fast värde) till lagervisningen', () => {
    expect(KARTLAGERVAL_KALLA).toMatch(/useKartLagerVisning\(\{[^}]*\bhogarPa,/);
  });

  it('hogarPa och dampaPa räknas i useKartLagerVal och går tillbaka till sidan (andra delar läser dem); lagervisningen räknar inte själv', () => {
    expect(KARTLAGERVAL_KALLA).toMatch(/const hogarPa = hogarSynliga\(overlays, skotarKorvy\);/);
    expect(KARTLAGERVAL_KALLA).toMatch(/const dampaPa = korvyActive && !skotarKorvy;/);
    expect(KARTLAGERVAL_KALLA).toMatch(/return \{[^}]*\bdampaPa\b[^}]*\bhogarPa\b[^}]*\};/);
    expect(sida).toMatch(/const \{ skyddSlackta, skyddSlacktaRef, vaxlaSkyddslager, klaraSymboler, vaxlaKlarSymbol, dampaPa, hogarPa \} = useKartLagerVal\(/);
    expect(sida).not.toMatch(/hogarSynliga\(/);
    expect(KARTBAS_LAGERVISNING_KALLA).not.toMatch(/hogarSynliga\(/);
  });

  it('sidan skickar sina egna värden till useKartLagerVal (kartan, overlays, lagerTick, körvyn, skotarläget, maskinen och objektet) — inga fasta', () => {
    const anrop = sida.slice(sida.indexOf('} = useKartLagerVal({'), sida.indexOf('} = useKartLagerVal({') + 600).split('});')[0];
    expect(anrop).toMatch(/mapInstanceRef, mapLibreReady, overlays, lagerTick, korvyActive, skotarKorvy,/);
    expect(anrop).toMatch(/maskinId: enhetMaskinId \?\? maskinSomParam \?\? null, objektId: valtObjekt\?\.id \? String\(valtObjekt\.id\) : null,/);
  });

  it('useKartLagerVal äger inget tillstånd och rör varken databas, markeringar eller kartan direkt', () => {
    const utan = KARTLAGERVAL_KALLA.replace(/\/\/.*$/gm, '');
    expect(utan).not.toMatch(/supabase|\bmarkers\b|useState|useRef|useEffect|mapInstanceRef\.current|localStorage/);
  });
});
