// Källvakter för kartbasens hooks (steg 4F-1): inkopplingen i sidan och att de flyttade effekterna inte ligger kvar där.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { KARTBAS_SYNK_KALLA, KARTBAS_LAGERVISNING_KALLA, KARTBAS_STATE_KALLA } from '../testStod/kartBasKalla';

const sida = readFileSync('app/planering/page.tsx', 'utf8');

describe('kartbasens hooks (4F-1)', () => {
  it('sidan anropar useKartBas (som anropar useKartBasSynk, 4N-1 del 1) och useKartLagerVisning, i den ordningen och med skyddslagren/Klar-hooken emellan', () => {
    const a = sida.indexOf('} = useKartBas({ valtObjekt });');
    const skydd = sida.indexOf('useKorvySkyddslager(enhetMaskinId');
    const klar = sida.indexOf('useKorvyKlar(enhetMaskinId');
    const b = sida.indexOf('useKartLagerVisning({');
    expect(a).toBeGreaterThan(0);
    expect(skydd).toBeGreaterThan(a);
    expect(klar).toBeGreaterThan(skydd);
    expect(b).toBeGreaterThan(klar);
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

  it('sidan skickar den egna hogarPa (inte ett fast värde) till lagervisningen', () => {
    expect(sida).toMatch(/useKartLagerVisning\(\{[^}]*\bhogarPa,/);
  });

  it('hogarPa räknas i sidan (andra delar läser det) och skickas in', () => {
    expect(sida).toMatch(/const hogarPa = hogarSynliga\(overlays, skotarKorvy\);/);
    expect(KARTBAS_LAGERVISNING_KALLA).not.toMatch(/hogarSynliga\(/);
  });
});
