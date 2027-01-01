// Källvakt för uppdelningen steg 4A: start/GPS-vakterna bor i lib/hooks/useKorvyStart.ts; sidan äger tillståndet och refarna (andra delar läser dem) och anropar hookarna där blocken stod.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { KORVY_START_KALLA } from '../testStod/korvyStartKalla';

const page = readFileSync(new URL('../../components/planering/PlannerKarna.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

describe('steg 4A — start/GPS-vakter ligger i hooks', () => {
  it('sidan anropar hookarna och äger tillståndet och refarna', () => {
    expect(page).toContain("import { useGpsVakter, useKorvyStart } from '../../lib/hooks/useKorvyStart'");
    expect(page).toMatch(/useGpsVakter\(\{ valtObjekt, korvyActive, gpsSaknasNu, setGpsSaknasNu, senasteGiltigFixRef, testlageAktivRef \}\);/);
    expect(page).toMatch(/const \{ startFasNu, startKameraLasNu, startOverlayAktiv, startMaskinNamn, startM3Kvar, maskinSomTackSvart \} = useKorvyStart\(\{/);
    for (const rad of ['const [startSekvensStart, setStartSekvensStart]', 'const startFasRef', 'const startKameraLasRef', 'const startPosRef', 'const senasteGiltigFixRef', 'const startRadSenasteRef']) {
      expect(page, rad).toContain(rad);
    }
  });
  it('ordningen i sidan är oförändrad: GPS-vakterna efter korvyActive, startsekvensen före kameran (som läser dess fas)', () => {
    const iAktiv = page.indexOf('} = useKorvyLage({')   /* korvyActive kommer ur useKorvyLage (4N-2 del 3) */, iVakt = page.indexOf('useGpsVakter({'), iStart = page.indexOf('= useKorvyStart({'), iKam = page.indexOf('= useKorvyKamera({');
    expect(iAktiv).toBeGreaterThan(0); expect(iVakt).toBeGreaterThan(iAktiv); expect(iStart).toBeGreaterThan(iVakt); expect(iKam).toBeGreaterThan(iStart);
  });
  it('ingen start-, wake lock- eller GPS-saknas-logik kvar i sidan', () => {
    expect(page).not.toContain('hallSkarmenVakenIWebblasare');
    expect(page).not.toContain('loggaGps(');
    expect(page).not.toContain('setInterval(kolla, 5000)');
    expect(page).not.toContain('vantaPaGrundkarta(');
    expect(page).not.toContain('duration: FLY_MS');
    expect(page).not.toContain("markeraStart('sekvensStart')");
    expect(page).not.toContain('const startFlygKlar');
  });
  it('effekternas ordning i hooken är oförändrad: wake lock, GPS saknas-logg, 5 s-kollen; sekvens-start, hinder, tick, position, klar, översikt, flygning, dämpad prick', () => {
    const i = (s: string) => KORVY_START_KALLA.indexOf(s);
    const ordning = ['hallSkarmenVakenIWebblasare()', "loggaGps('saknas'", 'setInterval(kolla, 5000)', "markeraStart('sekvensStart')", 'if (harStartHinder) setStartIngenKarta(true)', 'setInterval(() => setStartSekvensNu', "markeraStart('positionKand')", 'setTimeout(() => setStartDold(true)', 'vantaPaGrundkarta(map', 'map.flyTo({', 'setGpsFixFarsk(false)'];
    let fore = -1;
    for (const s of ordning) { const n = i(s); expect(n, s).toBeGreaterThan(fore); fore = n; }
  });
  it('hookarna rör inte databasen och har inga nya beroenden', () => {
    expect(KORVY_START_KALLA).not.toMatch(/supabase/i);
    expect(KORVY_START_KALLA).not.toContain('fetch(');
  });
});
