// H8-mätningen: räknarna ligger kvar där de gör nytta (2026-12-02). Utan dem är minutraden tom på just det som skulle förklara en låsning — och ingenting annat skulle larma.
import { afterEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { sattMatt, taMinut } from './matt';
import { sattFastGpsPosition, startaFastGpsLage, startaGpsKalla, stoppaFastGpsLage } from '../gpsKalla';

const las = (p: string) => fs.readFileSync(path.join(process.cwd(), p), 'utf8');

afterEach(() => { sattMatt(false); stoppaFastGpsLage(); });

describe('GPS-hubben räknar varje fix som kommer in (`fixIn`)', () => {
  it('tre fixar → fixIn 3, och ingenting räknas när mätningen är av', async () => {
    startaFastGpsLage();
    const h = startaGpsKalla(() => { /* abonnent */ });
    sattFastGpsPosition(56.1, 14.9); sattFastGpsPosition(56.1, 14.91);   // mätningen är av
    expect((await taMinut()).n).toEqual({});
    sattMatt(true);
    sattFastGpsPosition(56.1, 14.92); sattFastGpsPosition(56.1, 14.93); sattFastGpsPosition(56.1, 14.94);
    expect((await taMinut()).n.fixIn).toBe(3);
    h.stop();
  });
});

describe('källvakter: instrumenteringen sitter kvar', () => {
  const page = las('components/planering/PlannerKarna.tsx') + '\n' + las('lib/hooks/useKorvyKamera.ts') + '\n' + las('lib/hooks/useKorvySpar.ts') + '\n' + las('lib/hooks/useKartSynk.ts');   // spårritningen bor sedan steg 4D i useKorvySpar
  it('planeringssidan: renderingar, fixar till sidan, de tunga per-fix-effekterna, spårritningen, avverkat och växer-räknarna', () => {
    expect(page).toMatch(/export default function PlannerPage\(\) \{\n  rakna\('react'\);/);
    expect(page).toContain("rakna('fixSida')");
    expect(las('lib/hooks/useHyttsparLogg.ts'), 'hyttspar').toContain("useGpsEffekt(gps, mt('hyttspar'"); // flyttade till hooken i steg 3E-4
    for (const namn of ['syncMarkers', 'folj', 'gpsPrick', 'besokRing']) expect(page, namn).toContain(`useGpsEffekt(gps, mt('${namn}'`);
    for (const namn of ['fallning', 'maskinPunkt']) expect(las('lib/hooks/useKorvyLarmKarta.ts'), namn).toContain(`useGpsEffekt(gps, mt('${namn}'`); // flyttade till hooken i steg 3E-2
    expect(page).toContain("tid('sparKedja'"); expect(page).toContain("tidKlar('sparRitning'"); expect(page).toContain("rakna('sparRitn')");
    expect(las('lib/hooks/useAvverkadAreal.ts')).toContain("tid('avverkat'"); expect(las('lib/hooks/useAvverkadAreal.ts')).toContain("tid('avverkatParse'");   // flyttade till hooken i steg 3E-4
    expect(page).toMatch(/useMattVaxer\(\{[\s\S]*sparPunkter: \(\) => hyttsparPointsRef\.current\.length/);
  });
  it('larmet, minikartans fix-effekt och minikartans stilsättning mäts', () => {
    expect(las('lib/hooks/useKorvyLarm.ts')).toContain("useGpsEffekt(inp.gps, mt('larm'");
    expect(las('lib/hooks/useMinikarta.ts')).toContain("useGpsEffekt(inp.gps, mt('minikartaFix'");
    const pip = las('lib/minikarta/pipKarta.ts');
    expect((pip.match(/tid\('miniStil'/g) ?? []).length).toBe(2);
    expect(pip).toContain("rakna('styledata')");
    expect(pip).toContain('sattMatt(true)'); expect(pip).toContain('sattMatt(false)');
  });
  it('mätningen är AV tills minifönstret öppnats: ingen annan fil slår på den', () => {
    const filer = ['components/planering/PlannerKarna.tsx', 'lib/hooks/useMinikarta.ts', 'lib/gpsKalla.ts', 'lib/hooks/useKorvyLarm.ts', 'lib/hooks/useMattVaxer.ts'];
    for (const f of filer) expect(las(f), f).not.toMatch(/sattMatt\(\s*true/);
  });
  it('minutraden skriver uppdelningen (alla nycklar som läsanvisningen i pipKarta lovar)', () => {
    const pip = las('lib/minikarta/pipKarta.ts');
    for (const k of ['kartaHuvud', 'kartaMini', 'styledata', 'react', 'fixIn', 'fixSida', 'fixar', 'hamtDb', 'hamtApi', 'hamtLagring', 'hamtOvr', 'tidSumma', 'loafStod', 'loafMs', 'loafSkript', 'loaf1', 'loaf2', 'loaf3', 'sparRitn']) expect(pip, k).toContain(k);
    expect(pip).toContain('minneOchDom(document, w.document)');
  });
});
