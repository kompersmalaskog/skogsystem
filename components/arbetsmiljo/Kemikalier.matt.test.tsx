// @vitest-environment jsdom
// MÄTT I RIKTIG CHROMIUM. jsdom räknar ingen layout: platsknappar som blir för låga, symboler som trycker ut raden eller
// ett ark som hamnar utanför skärmen syns inte där. Vyn renderas i jsdom mot påhittad data, HTML:en mäts i Playwright-Chromium.
// Hoppas över om det inte finns någon Chromium — det står i testnamnet. KEMIKALIER_SKRIV=<mapp> sparar bilderna.
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { FARG, TRAFFYTA, FONT } from '@/lib/design/tokens';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const JAG = { medarbetare: { id: 'm', roll: 'admin', maskin_id: 'A030353' }, loading: false };
vi.mock('@/lib/CurrentMedarbetareContext', () => ({ useCurrentMedarbetare: () => JAG }));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/lib/enhetMaskin', () => ({ hamtaEnhetMaskin: () => null }));
vi.mock('@/components/design/Tillstand', () => ({ default: ({ children }: any) => children }));
const PLATSER = [
  { nyckel: 'maskin:PONS', namn: 'Giant', slag: 'skordare' },
  { nyckel: 'maskin:R64428', namn: 'H8E -26', slag: 'skordare' },
  { nyckel: 'maskin:A030353', namn: 'Wisent', slag: 'skotare' },
  { nyckel: 'maskin:A130743', namn: 'Elefant 26', slag: 'skotare' },
  { nyckel: 'maskin:810E', namn: '810E', slag: 'skotare' },
  { nyckel: 'lastbil', namn: 'Lastbilen', slag: 'lastbil' },
  { nyckel: 'plats:1', namn: 'Maskinhallen', slag: 'hall' },
  { nyckel: 'plats:2', namn: 'Martins bil', slag: 'bil' },
  { nyckel: 'plats:3', namn: 'Oskars bil', slag: 'bil' },
  { nyckel: 'plats:4', namn: 'LBC Ryd', slag: 'verkstad' },
];
vi.mock('@/lib/arbetsmiljo/kemikalier', async (orig) => ({
  ...(await orig<typeof import('@/lib/arbetsmiljo/kemikalier')>()),
  hamtaKemikalier: async () => [
    { id: 'a', namn: 'Märkfärg Fluo Röd Spray Professionell', varFinns: null, platser: ['maskin:PONS', 'maskin:R64428', 'lastbil'], sdbSokvag: 'a.pdf', sdbTid: null, hKoder: ['H222', 'H229', 'H315', 'H319', 'H336', 'H360F', 'H411'], gransvarde: true },
    { id: 'b', namn: 'Hydraway HVXA 46', varFinns: null, platser: ['maskin:A030353', 'plats:1'], sdbSokvag: 'b.pdf', sdbTid: null, hKoder: ['H304'], gransvarde: false },
    { id: 'c', namn: 'Bremsenreiniger', varFinns: null, platser: null, sdbSokvag: null, sdbTid: null },
    { id: 'd', namn: 'Kedjeolja Bio', varFinns: null, platser: ['maskin:A030353'], sdbSokvag: 'd.pdf', sdbTid: null, hKoder: [], gransvarde: null },
  ],
  hamtaPlatser: async () => PLATSER,
  bladLank: async () => null,
}));
vi.mock('@/lib/arbetsmiljo/arshjul', async (orig) => ({ ...(await orig<typeof import('@/lib/arbetsmiljo/arshjul')>()), hamtaGjorda: async () => [] }));
vi.mock('@/lib/arbetsmiljo/hittaBlad', () => ({ lasEtikettApi: async () => ({ ok: false }), sokBladApi: async () => ({ status: 'inget' }), lasKoderApi: async () => null }));

import Kemikalier from './Kemikalier';
import { hittaChromium } from '../../lib/testStod/chromium';

const SKARMAR = [{ w: 360, h: 740 }, { w: 390, h: 844 }, { w: 1280, h: 800 }];
const CHROMIUM = hittaChromium();

async function htmlFor(klick: string[] = [], roll: 'admin' | 'forare' = 'admin'): Promise<string> {
  JAG.medarbetare.roll = roll;
  document.body.innerHTML = '';
  const c = document.createElement('div'); document.body.appendChild(c);
  const r = createRoot(c);
  await act(async () => { r.render(<Kemikalier />); });
  for (let i = 0; i < 10; i++) await act(async () => { await Promise.resolve(); });
  for (const s of klick) {
    await act(async () => { (document.querySelector(s) as HTMLElement).dispatchEvent(new MouseEvent('click', { bubbles: true })); });
    for (let i = 0; i < 4; i++) await act(async () => { await Promise.resolve(); });
  }
  let h = document.body.innerHTML;
  act(() => { r.unmount(); });
  // Symbolerna ligger i public/ — gör dem till data-adresser så setContent ritar dem.
  h = h.replace(/src="\/ghs\/(ghs0\d)\.svg"/g, (_m, n) =>
    `src="data:image/svg+xml;base64,${fs.readFileSync(path.join(process.cwd(), 'public/ghs', `${n}.svg`)).toString('base64')}"`);
  return h;
}

const sida = (inner: string) =>
  `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">`
  + `<style>html,body{margin:0;background:${FARG.bg};color:${FARG.text};font-family:${FONT}}`
  + `.material-symbols-outlined{font-size:0 !important;display:inline-block;width:22px;height:22px}`
  + `.sheet-upp,.tona-opacity{animation:none !important;opacity:1 !important;transform:none !important}</style></head>`
  + `<body>${inner}</body></html>`;

describe(`Kemikalier — ${CHROMIUM ? 'mätt i Chromium' : 'HOPPAD ÖVER: ingen Chromium i miljön'}`, () => {
  it.skipIf(!CHROMIUM)('ingen sidscroll, inga träffytor under 44 px, symbolerna ritas', async () => {
    const vyer = [
      { namn: 'lista', html: await htmlFor() },
      { namn: 'produkt', html: await htmlFor(['[data-kem="a"]']) },
      { namn: 'platser', html: await htmlFor(['[data-kem="a"]', '[data-kem-var]']) },
      { namn: 'ny', html: await htmlFor(['[data-kem-ny]']) },
      // Föraren (Wisent): "Finns i Wisent också" och de andra platserna bakom ett tryck. Produkten med Wisent: "✓ Finns i Wisent" + Ta bort.
      { namn: 'forare-lagg', html: await htmlFor(['[data-kem="a"]'], 'forare') },
      { namn: 'forare-andra', html: await htmlFor(['[data-kem="a"]', '[data-kem-min-annan]'], 'forare') },
      { namn: 'forare-har', html: await htmlFor(['[data-kem="b"]'], 'forare') },
    ];
    const b = await CHROMIUM!.launch({});
    const skriv = process.env.KEMIKALIER_SKRIV;
    try {
      for (const v of vyer) for (const s of SKARMAR) {
        const p = await b.newPage({ viewport: { width: s.w, height: s.h }, deviceScaleFactor: 2 });
        await p.setContent(sida(v.html));
        await p.waitForFunction(() => Array.from(document.images).every(i => i.complete));
        const r = await p.evaluate((min: number) => ({
          sidscroll: document.documentElement.scrollWidth > window.innerWidth,
          sma: Array.from(document.querySelectorAll('[data-kem], [data-kem-plats], [data-kem-spara], [data-kem-ny], [data-kem-var], [data-kem-spara-platser], [data-kem-min-lagg], [data-kem-min-bort], [data-kem-min-annan], [data-kem-forslag-rad]'))
            .filter(e => (e as HTMLElement).offsetParent !== null)
            .map(e => ({ t: (e.textContent || '?').trim().slice(0, 24), h: Math.round((e as HTMLElement).getBoundingClientRect().height), w: Math.round((e as HTMLElement).getBoundingClientRect().width) }))
            .filter(x => x.h + 0.5 < min || x.w + 0.5 < min),
          bilder: Array.from(document.images).filter(i => i.alt && i.naturalWidth === 0).map(i => i.alt),
          antalSymboler: document.querySelectorAll('img[src^="data:image/svg"]').length,
        }), TRAFFYTA.min);
        expect(r.sidscroll, `${v.namn} ${s.w}: sidscroll`).toBe(false);
        expect(r.sma, `${v.namn} ${s.w}: små träffytor ${JSON.stringify(r.sma)}`).toEqual([]);
        expect(r.bilder, `${v.namn} ${s.w}: symboler som inte ritades`).toEqual([]);
        if (v.namn === 'forare-lagg') expect(await p.locator('[data-kem-min-lagg]').count(), 'förarknappen finns').toBe(1);
        if (v.namn === 'forare-har') expect(await p.locator('[data-kem-min-bort]').count(), 'Ta bort finns').toBe(1);
        if (v.namn !== 'ny') expect(r.antalSymboler, `${v.namn}: symboler`).toBeGreaterThan(0);
        if (skriv) { fs.mkdirSync(skriv, { recursive: true }); await p.screenshot({ path: path.join(skriv, `${v.namn}-${s.w}.png`), fullPage: v.namn === 'lista' }); }
        await p.close();
      }
    } finally { await b.close(); }
  }, 120_000);
});
