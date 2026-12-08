// @vitest-environment jsdom
// MÄTT I RIKTIG CHROMIUM: att rutorna, staplarna och väderkolumnen ryms på en smal telefon syns bara här.
// KORNING_SKRIV=<mapp> sparar bilderna.
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { FARG, FONT } from '@/lib/design/tokens';
import { byggKorning, type KorningDygn } from '@/lib/egenkontrollKorning';
import { KorningInnehall } from './KorningArk';
import { hittaChromium } from '../../lib/testStod/chromium';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const CHROMIUM = hittaChromium();

const G = 'PONS20SDJAA270231';
const E = 'A130743';
const skordat: KorningDygn[] = ([['2026-11-24', 176.9], ['2026-11-25', 63], ['2026-11-26', 104.4], ['2026-11-27', 101.3], ['2026-11-30', 134.3], ['2026-12-01', 277.5], ['2026-12-02', 262.4]] as const)
  .map(([datum, volym]) => ({ datum, maskin_id: G, volym }));
const skotat: KorningDygn[] = ([['2026-12-01', 54], ['2026-12-02', 74]] as const).map(([datum, volym]) => ({ datum, maskin_id: E, volym }));
const korning = byggKorning(skordat, skotat, new Map([[G, 'Giant'], [E, 'Elefant 26']]), {
  status: 'ok', fel: null, kalla: 't', hamtad: 'x', skord_start: null, skord_slut: null, skot_start: null, skot_slut: null,
  skord_kalla: null, skot_kalla: null, mm_fore: null, mm_under: null, min_temp: null, frostnatter: null, tjale: null,
  dygn: [{ datum: '2026-11-24', nederbord_mm: 0.1, min_temp: -2 }, { datum: '2026-11-26', nederbord_mm: 11.4, min_temp: 3.6 }, { datum: '2026-12-01', nederbord_mm: 6, min_temp: -12.2 }],
});

describe(`Så kördes trakten — ${CHROMIUM ? 'mätt i Chromium' : 'HOPPAD ÖVER: ingen Chromium i miljön'}`, () => {
  it.skipIf(!CHROMIUM)('ingen sidscroll, väderkolumnen ryms på varje rad', async () => {
    document.body.innerHTML = '';
    const c = document.createElement('div');
    document.body.appendChild(c);
    const r = createRoot(c);
    await act(async () => { r.render(<div style={{ padding: 16 }}><KorningInnehall korning={korning} /></div>); });
    const inner = document.body.innerHTML;
    act(() => r.unmount());
    const b = await CHROMIUM!.launch({});
    try {
      for (const w of [360, 390, 520]) {
        const p = await b.newPage({ viewport: { width: w, height: 900 }, deviceScaleFactor: 2 });
        await p.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;background:${FARG.kort};color:${FARG.text};font-family:${FONT}}</style></head><body>${inner}</body></html>`);
        const m = await p.evaluate(() => {
          const rader = Array.from(document.querySelectorAll('[data-testid=korning-dag]'));
          const trangt = rader.filter((rad) => {
            const v = rad.lastElementChild as HTMLElement;
            return v.scrollWidth > v.clientWidth + 0.5 || v.getBoundingClientRect().right > rad.getBoundingClientRect().right + 0.5;
          }).length;
          return { rader: rader.length, trangt, sidscroll: document.documentElement.scrollWidth > window.innerWidth };
        });
        if (process.env.KORNING_SKRIV) { fs.mkdirSync(process.env.KORNING_SKRIV, { recursive: true }); await p.screenshot({ path: path.join(process.env.KORNING_SKRIV, `korning-${w}.png`), fullPage: true }); }
        expect(m.rader).toBe(9);
        expect(m.sidscroll, `${w}: sidscroll`).toBe(false);
        expect(m.trangt, `${w}: väderkolumnen ryms inte`).toBe(0);
        await p.close();
      }
    } finally { await b.close(); }
  }, 60_000);
});
