// Källvakter för förarens två kartval (maskinläget, 2026-12-01): körspårens tjocklek per roll och kartans riktning (Följ riktning · Norr uppåt) + kompassen.
// Regeln: valen gäller BARA förarens körvy (korvyActive && foraresKarta) — planeringsvyn, övriga kartor och Kompass-raden på telefon rörs inte. Beteendet är mätt i
// korvyKartlage.hytt.test.ts / korsparTjocklek.hytt.test.ts; här vaktas att sidan är inkopplad så och att ingen ny symbol hamnar på kartan.
import { describe, it, expect } from 'vitest';
import { PLUS_MENY_KALLA } from './testStod/plusMenyKalla';
import fs from 'node:fs';
import { KORVY_KARTLAGER_KALLA } from './testStod/korvyKartlagerKalla';
import { KORVY_LARMKARTA_KALLA } from './testStod/korvyLarmKartaKalla';
import { IMMERSION_KALLA } from './testStod/immersionKalla';
import { KORVY_KAMERA_KALLA, MINIKARTA_KOPPLING_KALLA } from './testStod/korvyKameraKalla';

const las = (f: string) => fs.readFileSync(f, 'utf8');
const sida = las('components/planering/PlannerKarna.tsx') + '\n' + KORVY_KARTLAGER_KALLA + '\n' + KORVY_LARMKARTA_KALLA + '\n' + KORVY_KAMERA_KALLA + '\n' + MINIKARTA_KOPPLING_KALLA + '\n' + IMMERSION_KALLA + '\n' + PLUS_MENY_KALLA;

describe('körspårens tjocklek', () => {
  it('bara förarens körvy får en tjocklek — sidan skickar null utanför', () => {
    expect(sida).toContain('const korspTjEff = korvyActive && foraresKarta ? korspTj.tjocklek : null;');
    expect(sida).toContain("const s = kartSpar(art, skotarKorvy, korspTjEff);");
    expect(sida).toContain("satt(`${namn}-mitt`, 'line-width', mittBredd(korspTjEff));");
  });
  it('planeringsvyns spår (planspar-*) och alla andra kartor använder kartSpar utan tjocklek', () => {
    expect(sida).toContain("const st = kartSpar('plan');");
    for (const f of ['lib/korsparLager.ts']) expect(las(f)).toContain("kartSpar('plan', false)");
    // ingen annan anropare skickar ett tredje argument
    const anrop = Array.from(sida.matchAll(/kartSpar\(([^)]*)\)/g)).map((m) => m[1]);
    expect(anrop.filter((a) => a.split(',').length >= 3)).toEqual(['art, skotarKorvy, korspTjEff']);
  });
  it('Lager-raderna finns bara för föraren (foraresKarta) och bara i körvyns gren', () => {
    const i = sida.indexOf("...(foraresKarta ? (['skordare', 'skotare'] as const).map(");
    expect(i).toBeGreaterThan(0);
    const fore = sida.slice(Math.max(0, i - 900), i);
    expect(fore).toContain("...(korvyActive ? [");
    expect(sida).toContain("if (korvyActive && foraresKarta) {\n      g.push({\n        id: 'kartan-riktning'");
  });
  it('minikartan får samma val', () => { expect(sida).toContain('tjocklek: korspTjEff,'); });
});

describe('kartans riktning och kompassen', () => {
  it('Norr uppåt gäller bara förarens körvy; Följ riktning är standard', () => {
    expect(sida).toContain("const kartlageEff: Kartlage = korvyActive && foraresKarta ? kartlageVal.lage : 'folj';");
    expect(sida).toContain('kartaBearing(kartlageEff, kartRoterar, kartRoterar ? kartRiktning(kartBearingRef.current, korvyHeading) : 0)');
  });
  it('foraresKarta = maskinläge eller testläget — aldrig planeringsvyn', () => { expect(sida).toContain('const foraresKarta = maskinlage || !!testlage;'); });
  it('kompassen visas bara medan kartan är vriden för hand och släpps av kompassen, Centrera och Spara zoomen', () => {
    expect(sida).toContain('{hand.roterad && !mini.kartaIMini && <KartKompass');
    expect(sida).toContain('{hand.roterad && <div style={{ pointerEvents: \'auto\' }}><KartKompass');
    const centrera = sida.slice(sida.indexOf('const centreraTryck = () => {'), sida.indexOf('// === Håll in Centrera'));
    expect(centrera).toContain('slappHandRotation();');
    const spara = sida.slice(sida.indexOf('const sparaZoomNu = () => {'));
    expect(spara.slice(0, 900)).toContain('slappHandRotation();');
  });
  it('bara en äkta gest räknas (originalEvent) och följet pausas', () => {
    const h = las('lib/hooks/useHandRotation.ts');
    expect(h).toContain('!e.originalEvent');
    expect(h).toContain("map.on('rotatestart', start)");
    expect(sida).toContain('() => setKorvyFollowPaused(true)');
  });
  it('INGA nya symboler på kartan: kompassen är en knapp ovanpå kartan, inget kartlager', () => {
    const k = las('components/planering/KartKompass.tsx');
    expect(k).not.toMatch(/addLayer|addSource|maplibre/i);
    const lager = Array.from(sida.matchAll(/id: 'kompass[^']*'|'kart-kompass'|norrpil|norr-pil/g)).map((m) => m[0]);
    expect(lager).toEqual(["id: 'kompass'"]);   // bara den gamla Kompass-raden i Lager (telefon) — orörd
  });
  it('Kompass-raden i Lager på telefon är orörd', () => {
    expect(sida).toContain('if (!(serialGpsAktiv || testlage || maskinlage)) g.push({\n      id: \'kompass\',');
  });
  it('maskinens pil vrids efter kursen oavsett kartans riktning (icon-rotate = heading, mot kartan)', () => {
    expect(sida).toContain("'icon-rotate': ['get', 'heading'],\n            'icon-rotation-alignment': 'map',");
    expect(sida).toContain('properties: { heading: liveKorvyHeading(),');
  });
});
