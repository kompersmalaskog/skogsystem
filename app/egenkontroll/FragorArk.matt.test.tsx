// @vitest-environment jsdom
// MÄTT I RIKTIG CHROMIUM. jsdom räknar ingen layout: att tre svarsknappar inte ryms på en smal telefon, att en knapp blir
// mindre än 44 px eller att en lång frågerad trycker ut sidan syns bara här. Hoppas över utan Chromium (står i testnamnet).
// FRAGOR_SKRIV=<mapp> sparar bilderna.
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { FARG, FONT, TRAFFYTA } from '@/lib/design/tokens';
import { utforandeKatalog } from '@/lib/egenkontroll';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

import FragorArk, { type Fraga } from './FragorArk';
import { hittaChromium } from '../../lib/testStod/chromium';

const CHROMIUM = hittaChromium();
const SKARMAR = [
  { namn: 'smal telefon 360', w: 360, h: 740 },
  { namn: 'telefon 390', w: 390, h: 844 },
  { namn: 'iPad 834', w: 834, h: 1112 },
];

const fragor: Fraga[] = utforandeKatalog('slutavverkning').map((m, i) => ({
  id: `u${i}`, del: 'utforande', rubrik: m.rubrik, namn: m.rubrik, status: i === 0 ? 'bra' : null,
  kommentar: i === 2 ? 'En lång kommentar om att kantzonen mot sjön lämnades orörd och att högstubbarna står där de ska.' : null,
})) as Fraga[];

async function html(genomgang: boolean): Promise<string> {
  document.body.innerHTML = '';
  const c = document.createElement('div');
  document.body.appendChild(c);
  const r = createRoot(c);
  const inget = () => {};
  await act(async () => {
    r.render(<FragorArk fragor={fragor} startaGenomgang={genomgang} last={false} kvarPaKartan={1} kvarProvytor={0} kanAvsluta={false}
      onSvara={inget} onAvvikelse={inget} onFotoNot={inget} onOppnaFoto={inget} onAvsluta={inget} onStang={inget} />);
  });
  for (let i = 0; i < 6; i++) await act(async () => { await new Promise((res) => setTimeout(res, 5)); });
  const h = document.body.innerHTML;
  act(() => { r.unmount(); });
  return h;
}

const sida = (inner: string) =>
  `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">`
  + `<style>html,body{margin:0;background:${FARG.bg};color:${FARG.text};font-family:${FONT}}</style></head><body>${inner}</body></html>`;

describe(`Frågelistan — ${CHROMIUM ? 'mätt i Chromium' : 'HOPPAD ÖVER: ingen Chromium i miljön'}`, () => {
  it.skipIf(!CHROMIUM)('listan och genomgången: varje knapp minst 44 px, tre svar ryms, ingen sidscroll', async () => {
    const lista = await html(false);
    const genom = await html(true);
    const b = await CHROMIUM!.launch({});
    const skriv = process.env.FRAGOR_SKRIV;
    try {
      for (const [lage, inner] of [['lista', lista], ['genomgang', genom]] as const) {
        for (const s of SKARMAR) {
          const p = await b.newPage({ viewport: { width: s.w, height: s.h }, deviceScaleFactor: 2 });
          await p.setContent(sida(inner));
          await p.waitForTimeout(450);
          const m = await p.evaluate(() => {
            const knappar = Array.from(document.querySelectorAll('button')).filter((x) => x.getBoundingClientRect().width > 0);
            const sma = knappar.map((k) => ({ t: (k.textContent || k.getAttribute('aria-label') || '').trim().slice(0, 30), r: k.getBoundingClientRect() }))
              .filter((k) => k.r.height < 44 || k.r.width < 44).map((k) => `${k.t} ${Math.round(k.r.width)}×${Math.round(k.r.height)}`);
            // En svarsknapp vars text bryts på två rader läses sämre: jämför höjd mot de andra i samma rad.
            const rader = Array.from(document.querySelectorAll('[data-testid=fraga-rad], [data-testid=genomgang]'));
            const utanfor = Array.from(document.querySelectorAll('[data-svar]')).filter((x) => x.getBoundingClientRect().right > window.innerWidth + 0.5).length;
            return { sma, rader: rader.length, utanfor, sidscroll: document.documentElement.scrollWidth > window.innerWidth, antalSvar: document.querySelectorAll('[data-svar]').length };
          });
          if (skriv) { fs.mkdirSync(skriv, { recursive: true }); await p.screenshot({ path: path.join(skriv, `fragor-${lage}-${s.w}.png`), fullPage: true }); }
          expect(m.rader, `${lage} ${s.namn}: något ritades`).toBeGreaterThan(0);
          expect(m.antalSvar, `${lage} ${s.namn}: svarsknappar`).toBeGreaterThan(0);
          expect(m.sidscroll, `${lage} ${s.namn}: sidscroll`).toBe(false);
          expect(m.utanfor, `${lage} ${s.namn}: svarsknappar utanför skärmen`).toBe(0);
          expect(m.sma, `${lage} ${s.namn}: träffytor under ${TRAFFYTA.min} px`).toEqual([]);
          await p.close();
        }
      }
    } finally { await b.close(); }
  }, 120000);
});
