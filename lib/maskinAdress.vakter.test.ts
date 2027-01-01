// Maskinflödena går till /maskin via konstanten — aldrig en hårdkodad '/planering' (lib/maskinAdress).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const lasFil = (p: string) => readFileSync(p, 'utf8');

describe('maskinflöden använder MASKIN_SIDA', () => {
  const filer: [string, RegExp][] = [
    ['components/AppStartVakt.tsx', /replace\(MASKIN_SIDA\)/],
    ['lib/maskinkonto/aterstall.ts', /MASKIN_SIDA/],
    ['lib/maskinkonto/klient.ts', /assign\(MASKIN_SIDA\)/],
    ['components/TopBar.tsx', /maskinAdress\('\?maskinmeny=1'\)/],
    ['lib/hytt/notiser.ts', /url: MASKIN_SIDA/],
    ['lib/hytt/maskinPush.ts', /url: MASKIN_SIDA/],
    ['components/planering/HyttNotiserKort.tsx', /testNotis\(MASKIN_SIDA\)/],
  ];
  for (const [fil, re] of filer) {
    it(`${fil} går via konstanten`, () => {
      const k = lasFil(fil);
      expect(k).toMatch(re);
      // ingen hårdkodad planeringsadress kvar som mål (kommentarer undantagna)
      const utanKommentar = k.split('\n').filter((r) => !r.trim().startsWith('//') && !r.trim().startsWith('*')).join('\n');
      expect(utanKommentar).not.toMatch(/(assign|replace)\(\s*['"`]\/planering/);
      expect(utanKommentar).not.toMatch(/url:\s*['"`]\/planering/);
    });
  }
  it('maskinlådan tar emot länkar till båda sidorna (den står på /maskin på maskinen)', () => {
    expect(lasFil('components/startsida/MaskinMeny.tsx')).toMatch(/sokvag !== '\/planering' && sokvag !== '\/maskin'/);
  });
  it('PlaneringsVy (/planering) har en vakt och MaskinVy (/maskin) utan ?som= har samma vakt', () => {
    expect(lasFil('components/planering/PlaneringsVy.tsx')).toMatch(/<SidaVakt sokvag=\{PLANERING_SIDA\}>/);
    expect(lasFil('components/maskin/MaskinVy.tsx')).toMatch(/som \? sida : <SidaVakt sokvag=\{MASKIN_SIDA\}>/);
  });
  it('sidorna är bara skal: /planering renderar PlaneringsVy, /maskin renderar MaskinVy, och ingen layout bär vakten', () => {
    expect(lasFil('app/planering/page.tsx')).toMatch(/<PlaneringsVy \/>/);
    expect(lasFil('app/maskin/page.tsx')).toMatch(/<MaskinVy \/>/);
    expect(() => lasFil('app/planering/layout.tsx')).toThrow();
  });
  it('testläget (?som=) monteras direkt, utan vakt', () => {
    const k = lasFil('components/maskin/MaskinVy.tsx');
    expect(k).toMatch(/useForeGps\(\(\) => \{\s*if \(!som\) return;/);
  });
});
