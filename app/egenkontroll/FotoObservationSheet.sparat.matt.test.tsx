// @vitest-environment jsdom
// MÄTT I RIKTIG CHROMIUM: Sparat (tavla 9) — vem körde här, vädret, raden till föraren och Skicka. Alla knappar och fältet minst 44 px,
// ingen sidscroll, inget utanför skärmen. Hoppas över utan Chromium. FOBS_SKRIV=<mapp> sparar bilderna.
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { FARG, FONT, TRAFFYTA } from '@/lib/design/tokens';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock('@/lib/egenkontrollKoKopplad', () => ({ laggIEgenkontrollKo: async () => {}, korEgenkontrollKo: async () => {} }));
vi.mock('@/lib/egenkontroll', async (orig) => ({
  ...(await orig<typeof import('@/lib/egenkontroll')>()),
  hamtaOrsakKontext: async () => ({
    maskiner: [{ roll: 'skotare', maskin_id: 'A130743', namn: 'Elefant 26', forare: 'Daniel', datum: '2026-11-06' }],
    regn: { datum: '2026-11-05', mm: 18 },
  }),
}));

import FotoObservationSheet from './FotoObservationSheet';
import { hittaChromium } from '../../lib/testStod/chromium';

const CHROMIUM = hittaChromium();
const SKARMAR = [{ w: 360, h: 740 }, { w: 390, h: 844 }, { w: 834, h: 1112 }, { w: 1280, h: 800 }];
const BILD = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1600"><rect width="1200" height="1600" fill="#556"/></svg>');

async function html(): Promise<string> {
  (URL as any).createObjectURL = () => BILD;
  (URL as any).revokeObjectURL = () => {};
  document.body.innerHTML = '';
  const c = document.createElement('div');
  document.body.appendChild(c);
  const r = createRoot(c);
  await act(async () => {
    r.render(<FotoObservationSheet bild={new Blob([new Uint8Array([1])])} egenkontrollId="e1" position={{ lat: 56, lng: 14 }} onStang={() => {}} onSparad={() => {}} kanSkicka />);
  });
  const klick = async (t: string | RegExp) => {
    const k = Array.from(document.querySelectorAll('button')).filter((b) => (typeof t === 'string' ? b.textContent?.trim() === t : t.test(b.textContent ?? ''))).pop()!;
    await act(async () => { k.click(); });
  };
  await klick('Dåligt');
  await klick('Körspår');
  const inp = document.querySelector('input[aria-label="En rad om bilden"]') as HTMLInputElement;
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(inp, 'Djupt spår, 40 cm'); inp.dispatchEvent(new Event('input', { bubbles: true })); });
  for (let i = 0; i < 4; i++) await act(async () => { await new Promise((res) => setTimeout(res, 5)); });
  await klick(/^Spara/);
  for (let i = 0; i < 6; i++) await act(async () => { await new Promise((res) => setTimeout(res, 5)); });
  const h = document.body.innerHTML;
  act(() => { r.unmount(); });
  return h;
}

describe(`Sparat — ${CHROMIUM ? 'mätt i Chromium' : 'HOPPAD ÖVER: ingen Chromium i miljön'}`, () => {
  it.skipIf(!CHROMIUM)('knappar och fält minst 44 px, ingen sidscroll, inget utanför skärmen', async () => {
    const inner = await html();
    expect(inner).toContain('fobs-sparat');
    const b = await CHROMIUM!.launch({});
    const skriv = process.env.FOBS_SKRIV;
    try {
      for (const s of SKARMAR) {
        const p = await b.newPage({ viewport: { width: s.w, height: s.h }, deviceScaleFactor: 2, hasTouch: true });
        await p.setContent(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;background:${FARG.bg};color:${FARG.text};font-family:${FONT}}</style></head><body>${inner}</body></html>`);
        await p.waitForTimeout(500);
        const m = await p.evaluate(() => {
          const els = Array.from(document.querySelectorAll('button, input')) as HTMLElement[];
          const sma = els.map((e) => ({ t: (e.textContent || e.getAttribute('aria-label') || '').trim(), h: e.getBoundingClientRect().height, r: e.getBoundingClientRect().right }))
            .filter((x) => x.h > 0 && x.h < 44);
          const utanfor = els.filter((e) => e.getBoundingClientRect().right > window.innerWidth + 0.5).length;
          return { sma, utanfor, sidscroll: document.documentElement.scrollWidth > window.innerWidth };
        });
        if (skriv) { fs.mkdirSync(skriv, { recursive: true }); await p.screenshot({ path: path.join(skriv, `sparat-${s.w}.png`) }); }
        expect(m.sma, `${s.w}: för små`).toEqual([]);
        expect(m.utanfor, `${s.w}: utanför`).toBe(0);
        expect(m.sidscroll, `${s.w}: sidscroll`).toBe(false);
        expect(TRAFFYTA.min).toBe(44);
        await p.close();
      }
    } finally { await b.close(); }
  }, 120000);
});
