// KÄLLVAKTER FÖR GPS-TAKTEN (2026-12-05). Grinden (lib/gpsTakt) måste sitta FÖRST i sidans fix-hantering — innan kameraföljet, larmen, markörerna och minikartan körs — annars gör den
// ingen nytta (mätning efter #1310: 8–23 fixar/s fick kameran att animera lika ofta). Testerna läser sidans källa och larmar om kopplingen bryts.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { KORVY_KAMERA_KALLA } from './testStod/korvyKameraKalla';

const rot = path.resolve(__dirname, '..');
const sida = fs.readFileSync(path.join(rot, 'components/planering/PlannerKarna.tsx'), 'utf8') + '\n' + KORVY_KAMERA_KALLA;
const takt = fs.readFileSync(path.join(rot, 'lib/gpsTakt.ts'), 'utf8');
const pip = fs.readFileSync(path.join(rot, 'lib/minikarta/pipKarta.ts'), 'utf8');

/** Blocket i sidan från `const behandlaFix` till nästa `}, [platsAktiverad`-rad (hela fix-hanteringen). */
function fixBlock(): string {
  const a = sida.indexOf('const behandlaFix = ');
  const b = sida.indexOf('}, [platsAktiverad, serialGpsAktiv]');
  expect(a, 'behandlaFix saknas i sidan').toBeGreaterThan(0);
  expect(b, 'fix-effektens slut hittades inte').toBeGreaterThan(a);
  return sida.slice(a, b);
}
const behandlaDel = () => { const f = fixBlock(); const s = f.indexOf('const handle: GpsKallaHandle'); return { behandla: f.slice(0, s), callback: f.slice(s) }; };

describe('GPS-takten sitter först i sidans fix-hantering', () => {
  it('sidan importerar grinden', () => { expect(sida).toMatch(/from '@\/lib\/gpsTakt'/); });

  it('stegaTakt körs i callbacken INNAN fixen behandlas — och en kastad fix returnerar före allt annat', () => {
    const { callback } = behandlaDel();
    const iSteg = callback.indexOf('stegaTakt(');
    const iBeh = callback.indexOf('behandlaFix(');
    expect(iSteg, 'stegaTakt anropas inte i fix-callbacken').toBeGreaterThan(-1);
    expect(iBeh, 'behandlaFix anropas inte i fix-callbacken').toBeGreaterThan(-1);
    expect(iSteg).toBeLessThan(iBeh);
    const mellan = callback.slice(iSteg, iBeh);
    expect(mellan, 'en kastad fix måste returnera innan behandlaFix').toMatch(/if \(!svar\.ta\)[\s\S]*return;/);
    expect(mellan, 'grindens tillstånd måste sparas efter varje fix — annars släpps allt igenom').toMatch(/takt = svar\.tillstand;/);
  });

  it('allt som rör positionen ligger i behandlaFix — callbacken skriver aldrig positionen direkt', () => {
    const { behandla, callback } = behandlaDel();
    expect(behandla).toMatch(/gps\.satt\(/);
    expect(callback, 'gps.satt i callbacken skulle gå förbi grinden').not.toMatch(/gps\.satt\(/);
    expect(callback).not.toMatch(/stegaKurs\(/);
    expect(callback).not.toMatch(/senasteGiltigFixRef\.current = /);
  });

  it('den nyaste kastade fixen släpps av sekund-timern (spolaTakt) — aldrig en gammal', () => {
    const f = fixBlock();
    expect(f).toMatch(/spolaTakt\(takt, Date\.now\(\), taktKonfig\)/);
    expect(f).toMatch(/vantandeFix = fix;/);   // varje kastad (ej dubblett) fix ersätter den väntande
  });

  it('kameraföljet startar aldrig en ny animation oftare än grindens intervall (säkerhetsnät för fixar på andra vägar)', () => {
    const a = sida.indexOf("useGpsEffekt(gps, mt('folj'");
    const b = sida.indexOf('map.easeTo({', a);
    expect(a).toBeGreaterThan(0);
    const korpa = sida.slice(a, b);
    expect(korpa).toMatch(/nuMs - foljForraRef\.current < foljMinMsRef\.current\) \{ rakna\('foljHoppad'\); return; \}/);
    expect(korpa).toMatch(/rakna\('foljHoppad'\)/);
    expect(korpa).toMatch(/rakna\('foljAnimation'\)/);
  });

  it('loggen visar hur många fixar som kom och hur många som behandlades', () => {
    for (const k of ['fixTagen', 'fixSlappt', 'fixDubblett', 'fixSpolad', 'foljAnimation', 'foljHoppad']) {
      expect(pip, `minikarta:minut saknar ${k} i raden`).toContain(`${k}: n('${k}')`);
    }
    expect(sida).toContain("rakna('fixTagen')");
    expect(sida).toContain("rakna('fixSlappt')");
    expect(sida).toContain("rakna('fixDubblett')");
  });
});

describe('grinden är ren', () => {
  it('lib/gpsTakt har inga beroenden till React, kartan eller klockan (tiden kommer in som argument)', () => {
    const utanKommentarer = takt.split('\n').filter((r) => !r.trim().startsWith('//')).join('\n');
    expect(utanKommentarer).not.toMatch(/from 'react'/);
    expect(utanKommentarer).not.toMatch(/maplibre/);
    expect(utanKommentarer).not.toMatch(/Date\.now\(/);
    expect(utanKommentarer).not.toMatch(/setTimeout|setInterval/);   // Chrome stryper timers i ett dolt fönster — grinden får inte bero på dem
  });

  it('taket är högst ~2 fixar i sekunden som standard', () => {
    expect(takt).toMatch(/MIN_INTERVALL_MS: 500/);
  });
});
