// @vitest-environment jsdom
// MÄTT I RIKTIG CHROMIUM (jsdom räknar ingen layout): Info med veckoraden och med hela månaden utfälld.
// Ingen sidscroll, dagarna minst 44 px höga och breda nog att träffa, ingen dag utanför skärmen.
// Hoppas över utan Chromium. INFO_SKRIV=<mapp> sparar bilderna.
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FARG, FONT, TRAFFYTA } from '@/lib/design/tokens';
import { hittaChromium } from '../../lib/testStod/chromium';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
import Info from './Info';

const CHROMIUM = hittaChromium();
const SKARMAR = [
  { namn: 'smal telefon 360', w: 360, h: 740 },
  { namn: 'telefon 390', w: 390, h: 844 },
  { namn: 'iPad 834', w: 834, h: 1112 },
  { namn: 'dator 1440', w: 1440, h: 900 },
];
const M = 'm', J = 'j';
const bas = { ansvarig_id: null, skapad_av: J, skapad_at: '2026-12-01T06:00:00Z', klar_av: null, klar_at: null, sett: [] };
const RADER = [
  { ...bas, id: 'a', typ: 'att_gora', text: 'Ring Vida om Santhe', dag: '2026-12-01', ansvarig_id: M },
  { ...bas, id: 'b', typ: 'info', text: 'Oljan kommer till LBC efter lunch', dag: '2026-12-01', skapad_av: M, sett: [{ medarbetare_id: J, sett_at: '2026-12-01T06:42:00Z' }] },
  { ...bas, id: 'c', typ: 'info', text: 'Daniel börjar 09 – tandläkare', dag: '2026-12-02' },
  { ...bas, id: 'd', typ: 'info', text: 'Stefan slutar 14', dag: '2026-12-04', skapad_av: M },
  { ...bas, id: 'e', typ: 'info', text: 'Vida kommer kl 10', dag: '2027-01-15' },
];

beforeEach(() => {
  (globalThis as any).fetch = vi.fn((url: string) => {
    const data = url === '/api/info'
      ? { ok: true, jagId: M, idag: '2026-12-01', personer: [{ id: J, namn: 'Joacim' }, { id: M, namn: 'Martin' }], rader: RADER, nya: ['c'] }
      : { ok: true, utskick: [], antal: { alla: 7, skordare: 3, skotare: 4 } };
    return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(data) } as Response);
  });
});

async function html(klicka?: string): Promise<string> {
  document.body.innerHTML = '';
  const c = document.createElement('div'); document.body.appendChild(c);
  const r = createRoot(c);
  await act(async () => { r.render(<Info />); });
  for (let i = 0; i < 6; i++) await act(async () => { await Promise.resolve(); });
  if (klicka) await act(async () => { (document.querySelector(klicka) as HTMLElement).click(); });
  const h = document.body.innerHTML;
  act(() => r.unmount());
  return h;
}

const sida = (inner: string) =>
  `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">`
  + `<style>html,body{margin:0;background:${FARG.bg};color:${FARG.text};font-family:${FONT}}`
  + `.material-symbols-outlined{font-size:0 !important;display:inline-block;width:22px;height:22px}</style></head><body>${inner}</body></html>`;

describe(`Info kalendern — ${CHROMIUM ? 'mätt i Chromium' : 'HOPPAD ÖVER: ingen Chromium i miljön'}`, () => {
  it.skipIf(!CHROMIUM)('ingen sidscroll, dagarna minst 44 px, inget utanför skärmen', async () => {
    const vyer = [{ namn: 'vecka', html: await html() }, { namn: 'manad', html: await html('[data-testid="kal-manad"]') }];
    const b = await CHROMIUM!.launch({});
    try {
      for (const v of vyer) for (const s of SKARMAR) {
        const p = await b.newPage({ viewport: { width: s.w, height: s.h }, deviceScaleFactor: 2 });
        await p.setContent(sida(v.html));
        const r = await p.evaluate((min: number) => ({
          sidscroll: document.documentElement.scrollWidth > window.innerWidth,
          dagar: Array.from(document.querySelectorAll('[data-kal-dag]')).map(e => {
            const b = (e as HTMLElement).getBoundingClientRect();
            return { d: e.getAttribute('data-kal-dag'), h: Math.round(b.height), w: Math.round(b.width), ut: b.right > window.innerWidth + 0.5 };
          }).filter(x => x.h < min || x.w < 36 || x.ut),
          knappar: Array.from(document.querySelectorAll('button')).map(e => ({ t: (e.textContent || '').trim().slice(0, 20), h: Math.round(e.getBoundingClientRect().height) })).filter(x => x.h + 0.5 < min),
        }), TRAFFYTA.min);
        expect(r.sidscroll, `${v.namn} ${s.namn}: sidscroll`).toBe(false);
        expect(r.dagar, `${v.namn} ${s.namn}: dagar ${JSON.stringify(r.dagar)}`).toEqual([]);
        expect(r.knappar, `${v.namn} ${s.namn}: små knappar ${JSON.stringify(r.knappar)}`).toEqual([]);
        if (process.env.INFO_SKRIV) {
          fs.mkdirSync(process.env.INFO_SKRIV, { recursive: true });
          await p.screenshot({ path: path.join(process.env.INFO_SKRIV, `${v.namn}-${s.w}.png`), fullPage: true });
        }
        await p.close();
      }
    } finally { await b.close(); }
  }, 120_000);
});
