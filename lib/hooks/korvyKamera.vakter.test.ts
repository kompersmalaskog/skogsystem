// Källvakt för uppdelningen steg 3E-3: kamera/följ och minikartans koppling bor i hooks; sidan äger tillståndet och anropar dem där blocken stod (effektordningen styr).
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { KORVY_KAMERA_KALLA, MINIKARTA_KOPPLING_KALLA } from '../testStod/korvyKameraKalla';

const page = readFileSync(new URL('../../components/planering/PlannerKarna.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

describe('steg 3E-3 — kamera/följ och minikartans koppling ligger i hooks', () => {
  it('sidan anropar hookarna och äger tillståndet och refarna (startsekvensen, minikartan och Centrera-knappen läser dem)', () => {
    expect(page).toContain("import { useKorvyKamera } from '../../lib/hooks/useKorvyKamera'");
    expect(page).toContain("import { useMinikartaKoppling } from '../../lib/hooks/useMinikartaKoppling'");
    expect(page).toMatch(/const \{ hand, kompassTryck, centreraSynlig, centreraTryck, zoomValOppen, setZoomValOppen, zoomKvitto, sparaZoomNu, aterFoljKarta \} = useKorvyKamera\(\{/);
    expect(page).toMatch(/const \{ mini, kortPortal \} = useMinikartaKoppling\(\{/);
    for (const rad of ['const [korvyFollowPaused, setKorvyFollowPaused]', 'const korvyZoomRef', 'const korvyNextItemsRef', 'const korvyPrevCameraRef', 'const korvyGrundzoomRef', 'const sparaKorvyGrundzoom', 'const dotPadFrac', 'const miniOppenRef', 'const miniFonsterOppetRef']) expect(page).toContain(rad);
  });
  it('ordningen i sidan är oförändrad: kameran före ikon-/whitelist-effekten, minikartan efter kartspåren och före larmet i hytten', () => {
    const iKam = page.indexOf('= useKorvyKamera({'), iIkoner = page.indexOf('useKorvyIkonerOchWhitelist({'), iMini = page.indexOf('= useMinikartaKoppling({'), iAreal = page.indexOf('= useAvverkadAreal({');
    expect(iKam).toBeGreaterThan(0); expect(iIkoner).toBeGreaterThan(iKam); expect(iMini).toBeGreaterThan(iIkoner); expect(iAreal).toBeGreaterThan(0);
  });
  it('ingen kamera-, följ- eller zoomlogik kvar i sidan', () => {
    expect(page).not.toContain('foljTid(');
    expect(page).not.toContain("useGpsEffekt(gps, mt('folj'");
    expect(page).not.toContain("map.on('dragstart', onDrag)");
    expect(page).not.toContain('korvyProximityZoom(');
    expect(page).not.toContain('jamkaMarkhojd(');
    expect(page).not.toContain('setZoomKvitto(');
    expect(page).not.toContain('useMinikarta({');
  });
  it('effekternas ordning i hooken är oförändrad: kamerasetup, nästa-kö, följ, landar rätt', () => {
    const i = (s: string) => KORVY_KAMERA_KALLA.indexOf(s);
    expect(i('// 1) Camera setup')).toBeGreaterThan(0);
    expect(i("useGpsEffekt(gps, mt('folj'")).toBeGreaterThan(i('// 7) (flyttad före följ-effekten'));
    expect(i('// 7) (flyttad före följ-effekten')).toBeGreaterThan(i('// 1) Camera setup'));
    expect(i('// KAMERAN LANDAR RÄTT')).toBeGreaterThan(i("useGpsEffekt(gps, mt('folj'"));
    expect(i('const sparaZoomNu')).toBeGreaterThan(i('const centreraTryck'));
  });
  it('hookarna rör varken databas eller nät — bara kartan, GPS-butiken och sidans refar', () => {
    for (const k of [KORVY_KAMERA_KALLA, MINIKARTA_KOPPLING_KALLA]) {
      expect(k).not.toMatch(/supabase|fetch\(|\.from\(|\.rpc\(/);
    }
    expect(KORVY_KAMERA_KALLA).not.toMatch(/localStorage/);   // grundzoomen sparas via sidans sparaKorvyGrundzoom (lib/korvyZoom)
  });
  it('kameran får aldrig starta en ny animation oftare än GPS-taktens intervall, och kompass/Centrera/Spara släpper handrotationen', () => {
    expect(KORVY_KAMERA_KALLA).toContain('foljMinMsRef = useRef<number>(hamtaTaktKonfig().intervallMs)');
    expect(KORVY_KAMERA_KALLA).toContain("rakna('foljHoppad')");
    expect((KORVY_KAMERA_KALLA.match(/slappHandRotation\(\)/g) ?? []).length).toBe(3);
  });
});
