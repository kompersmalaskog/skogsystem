// @vitest-environment jsdom
// MÄTT I RIKTIG CHROMIUM: fotoarket med knappen "Skriv på bilden" under bilden — minst 44 px, ingen sidscroll, inget utanför skärmen.
// Hoppas över utan Chromium (står i testnamnet). FOBS_SKRIV=<mapp> sparar bilderna.
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { FARG, FONT, TRAFFYTA } from '@/lib/design/tokens';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock('@/lib/egenkontrollKoKopplad', () => ({ laggIEgenkontrollKo: async () => {} }));

import FotoObservationSheet from './FotoObservationSheet';
import { hittaChromium } from '../../lib/testStod/chromium';

const CHROMIUM = hittaChromium();
const SKARMAR = [{ w: 360, h: 740 }, { w: 390, h: 844 }, { w: 834, h: 1112 }];
// En grå 3:4-bild som data-URL, så bilden får sin riktiga höjd i Chromium.
const BILD = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1600"><rect width="1200" height="1600" fill="#556"/></svg>');

async function html(): Promise<string> {
  (URL as any).createObjectURL = () => BILD;
  (URL as any).revokeObjectURL = () => {};
  document.body.innerHTML = '';
  const c = document.createElement('div');
  document.body.appendChild(c);
  const r = createRoot(c);
  await act(async () => {
    r.render(<FotoObservationSheet bild={new Blob([new Uint8Array([1])])} egenkontrollId="e1" position={{ lat: 56, lng: 14 }} onStang={() => {}} onSparad={() => {}} />);
  });
  for (let i = 0; i < 6; i++) await act(async () => { await new Promise((res) => setTimeout(res, 5)); });
  const h = document.body.innerHTML;
  act(() => { r.unmount(); });
  return h;
}

describe(`Fotoarket med Skriv på bilden — ${CHROMIUM ? 'mätt i Chromium' : 'HOPPAD ÖVER: ingen Chromium i miljön'}`, () => {
  it.skipIf(!CHROMIUM)('knappen är minst 44 px och ligger under bilden, ingen sidscroll', async () => {
    const inner = await html();
    const b = await CHROMIUM!.launch({});
    const skriv = process.env.FOBS_SKRIV;
    try {
      for (const s of SKARMAR) {
        const p = await b.newPage({ viewport: { width: s.w, height: s.h }, deviceScaleFactor: 2, hasTouch: true });
        await p.setContent(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;background:${FARG.bg};color:${FARG.text};font-family:${FONT}}</style></head><body>${inner}</body></html>`);
        await p.waitForTimeout(500);
        const m = await p.evaluate(() => {
          const k = document.querySelector('[data-testid=fobs-skriv]') as HTMLElement;
          const img = document.querySelector('img[alt="Fotot du tog"]') as HTMLElement;
          const r = k.getBoundingClientRect(), ir = img.getBoundingClientRect();
          const ton = Array.from(document.querySelectorAll('[aria-label="Omdöme"] button')).map((b) => {
            const q = b.getBoundingClientRect();
            return { t: b.textContent, h: q.height, w: q.width, l: q.left, r: q.right, rader: Math.round(q.height / 24) };
          });
          return { h: r.height, w: r.width, under: r.top >= ir.bottom - 0.5, hoger: r.right, sidscroll: document.documentElement.scrollWidth > window.innerWidth, text: k.textContent, ton };
        });
        // Tre omdömen på en rad: Bra · Bättre · Dåligt — alla 44 px, inom skärmen, ingen överlappning.
        expect(m.ton.map((t: { t: string | null }) => t.t)).toEqual(['Bra', 'Bättre', 'Dåligt']);
        for (const t of m.ton) {
          expect(t.h, `${s.w}: ${t.t} höjd`).toBeGreaterThanOrEqual(TRAFFYTA.min);
          expect(t.w, `${s.w}: ${t.t} bredd`).toBeGreaterThanOrEqual(TRAFFYTA.min);
          expect(t.r, `${s.w}: ${t.t} inom skärmen`).toBeLessThanOrEqual(s.w);
        }
        for (let i = 1; i < m.ton.length; i++) expect(m.ton[i].l, `${s.w}: överlapp`).toBeGreaterThanOrEqual(m.ton[i - 1].r);
        if (skriv) { fs.mkdirSync(skriv, { recursive: true }); await p.screenshot({ path: path.join(skriv, `fobs-${s.w}.png`) }); }
        expect(m.h, `${s.w}: höjd`).toBeGreaterThanOrEqual(TRAFFYTA.min);
        expect(m.under, `${s.w}: under bilden`).toBe(true);
        expect(m.hoger, `${s.w}: inom skärmen`).toBeLessThanOrEqual(s.w);
        expect(m.sidscroll, `${s.w}: sidscroll`).toBe(false);
        expect(m.text).toContain('Skriv på bilden');
        await p.close();
      }
    } finally { await b.close(); }
  }, 120000);
});
