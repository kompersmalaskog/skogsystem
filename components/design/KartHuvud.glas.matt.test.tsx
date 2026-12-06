// @vitest-environment jsdom
// MÄTT I RIKTIG CHROMIUM: KartHuvud i glasläget (planeringsvyns översta rad) — tre fristående bitar, ⓘ syns som egen rund knapp,
// alla träffytor 44 px, pillret krockar inte med knapparna, ingen sidscroll. Hoppas över utan Chromium. KARTHUVUD_SKRIV=<mapp> sparar bilderna.
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { FARG, FONT, GLAS_CSS, TRAFFYTA } from '@/lib/design/tokens';
import KartHuvud, { GLAS_RUND, InfoIkon } from './KartHuvud';
import { hittaChromium } from '../../lib/testStod/chromium';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const CHROMIUM = hittaChromium();
const SKARMAR = [
  { namn: 'smal telefon 360', w: 360, h: 740 },
  { namn: 'telefon 390', w: 390, h: 844 },
  { namn: 'iPad 834', w: 834, h: 1112 },
  { namn: 'dator 1440', w: 1440, h: 900 },
];

async function html(titel: string): Promise<string> {
  document.body.innerHTML = '';
  const c = document.createElement('div');
  document.body.appendChild(c);
  const r = createRoot(c);
  await act(async () => {
    r.render(
      <div style={{ position: 'relative', width: '100%', height: '100%' }}>
        <KartHuvud flytande glas tillbakaHref="/egenkontroll" tillbakaEtikett="Tillbaka" titel={titel} meta="Klart" onTryck={() => {}}
          hoger={<button type="button" data-testid="trakt-info" aria-label="Vad är sagt om trakten" className="glas glas-ikon" style={GLAS_RUND}><InfoIkon /></button>} />
      </div>,
    );
  });
  const h = document.body.innerHTML;
  act(() => { r.unmount(); });
  return h;
}

// En skogsaktig bakgrund så glaset prövas mot något som liknar kartan.
const sida = (inner: string) =>
  `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">`
  + `<link rel="stylesheet" href="data:text/css,"><style>${GLAS_CSS}html,body{margin:0;height:100%;color:${FARG.text};font-family:${FONT};`
  + `background:repeating-linear-gradient(45deg,#2f4b14 0 30px,#6e8f4a 30px 60px,#b4c4a0 60px 90px)}`
  + `.material-symbols-outlined{display:inline-block;width:22px;height:22px;overflow:hidden}</style></head><body>${inner}</body></html>`;

describe(`KartHuvud glas — ${CHROMIUM ? 'mätt i Chromium' : 'HOPPAD ÖVER: ingen Chromium i miljön'}`, () => {
  it.skipIf(!CHROMIUM)('tillbaka, namn och ⓘ är tre bitar, 44 px, ingen krock, ingen sidscroll', async () => {
    const kort = await html('Tröjemåla 1:115');
    const lang = await html('Gallring Santhe 2026 · Brokamåla 1:5 V-H -26 med ett mycket långt namn');
    const b = await CHROMIUM!.launch({});
    const skriv = process.env.KARTHUVUD_SKRIV;
    try {
      for (const s of SKARMAR) {
        for (const [etikett, innehall] of [['kort', kort], ['lang', lang]] as const) {
          const p = await b.newPage({ viewport: { width: s.w, height: s.h }, deviceScaleFactor: 2 });
          await p.setContent(sida(innehall));
          const m = await p.evaluate(() => {
            const r = (el: Element | null) => el!.getBoundingClientRect();
            const huvud = document.querySelector('[data-testid=kart-huvud]')!;
            const bak = r(huvud.querySelector('a'));
            const pill = r(huvud.querySelector('button[aria-label]:not([data-testid])'));
            const info = r(document.querySelector('[data-testid=trakt-info]'));
            return {
              bak: [Math.round(bak.width), Math.round(bak.height)], info: [Math.round(info.width), Math.round(info.height)],
              pillH: Math.round(pill.height), krockV: pill.left < bak.right, krockH: pill.right > info.left,
              infoHoger: Math.round(window.innerWidth - info.right), sidscroll: document.documentElement.scrollWidth > window.innerWidth,
            };
          });
          if (skriv) { fs.mkdirSync(skriv, { recursive: true }); await p.screenshot({ path: path.join(skriv, `karthuvud-${s.w}-${etikett}.png`), clip: { x: 0, y: 0, width: s.w, height: 90 } }); }
          expect(m.sidscroll, `${s.namn} ${etikett}: sidscroll`).toBe(false);
          expect(m.bak, `${s.namn}: tillbaka`).toEqual([TRAFFYTA.min, TRAFFYTA.min]);
          expect(m.info, `${s.namn}: ⓘ`).toEqual([TRAFFYTA.min, TRAFFYTA.min]);
          expect(m.pillH, `${s.namn}: namnpillret`).toBe(TRAFFYTA.min);
          expect(m.krockV || m.krockH, `${s.namn} ${etikett}: pillret krockar med en knapp`).toBe(false);
          expect(m.infoHoger, `${s.namn}: ⓘ vid högerkanten`).toBeLessThanOrEqual(20);
          await p.close();
        }
      }
    } finally { await b.close(); }
  }, 120000);
});
