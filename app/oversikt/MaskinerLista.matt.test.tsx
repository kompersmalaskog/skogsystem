// @vitest-environment jsdom
// MÄTT I RIKTIG CHROMIUM (jsdom räknar ingen layout): den hopfällda raden, listan och kortet över en ljus "karta".
// Ingen sidscroll, inga träffytor under 44 px, raden krockar aldrig med menyknappen nere till höger.
// Hoppas över utan Chromium. OVERSIKT_SKRIV=<mapp> sparar bilderna.
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { FARG, FONT, TRAFFYTA } from '@/lib/design/tokens';
import { hittaChromium } from '../../lib/testStod/chromium';
import { MaskinerRad, MaskinKort } from './MaskinerLista';
import { KartMenyKnapp } from './TrakterPanel';
import { maskinKort, maskinRader, sammanfattning, type MaskinIn } from './maskinLage';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const CHROMIUM = hittaChromium();
const SKARMAR = [{ w: 360, h: 740 }, { w: 390, h: 844 }, { w: 834, h: 1112 }, { w: 1440, h: 900 }];
const NU = new Date('2026-12-06T10:00:00Z');
const m = (p: Partial<MaskinIn>): MaskinIn => ({ id: 'h8', namn: 'H8E -26', typ: 'skordare', tidpunkt: '2026-12-06T09:40:00Z', harPosition: true, trakt: 'Bondeskog AU 2026', ...p });
const MASKINER = [m({}), m({ id: 'g', namn: 'Giant', trakt: 'Brokamåla 1:5 V-H -26' }), m({ id: 'e', namn: 'Elefant 26', typ: 'skotare', trakt: 'Bondeskog AU 2026' }), m({ id: '810', namn: '810E', typ: 'skotare', tidpunkt: '2026-11-26T09:00:00Z', trakt: 'Tröjemåla 1:115' })];

function html(n: React.ReactNode): string {
  document.body.innerHTML = '';
  const c = document.createElement('div'); document.body.appendChild(c);
  const r = createRoot(c); act(() => r.render(n));
  const h = c.innerHTML; act(() => r.unmount()); return h;
}
const sida = (inner: string) => `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">`
  + `<style>html,body{margin:0;height:100%;background:${FARG.bg};color:${FARG.text};font-family:${FONT}}</style></head>`
  + `<body><div style="position:relative;height:100vh;overflow:hidden;background:#d6d8d0">${inner}</div></body></html>`;

describe(`Översiktens maskiner — ${CHROMIUM ? 'mätt i Chromium' : 'HOPPAD ÖVER: ingen Chromium i miljön'}`, () => {
  it.skipIf(!CHROMIUM)('rad, lista och kort: ingen sidscroll, träffytor ≥ 44 px, raden ligger inte under menyknappen', async () => {
    const rader = maskinRader(MASKINER, NU); const s = sammanfattning(rader);
    const vy = maskinKort({ maskin: MASKINER[0], volym: 1000, skord: { skordat: 380, skotat: 46, egenSkotning: false }, nasta: 'Brokamåla 1:5 V-H -26' }, NU);
    const vyer = [
      { namn: 'rad', html: html(<>{<MaskinerRad rader={rader} text={s.text} orange={s.orange} oppen={false} onOppna={() => {}} onStang={() => {}} onValj={() => {}} trakter={null} utanPlats={0} />}<KartMenyKnapp onClick={() => {}} prick={false} /></>) },
      { namn: 'lista', html: html(<MaskinerRad rader={rader} text={s.text} orange={s.orange} oppen onOppna={() => {}} onStang={() => {}} onValj={() => {}} trakter={{ antal: 14, onOppna: () => {} }} utanPlats={2} />) },
      { namn: 'kort', html: html(<MaskinKort vy={vy} faror={{ faror: [{ label: 'Kraftledning', kommentar: 'Fäll inte mot ledningen' }], hansyn: [] }} telefon="0701234567" forarNamn="Oskar"
        korDit={<a style={{ display: 'flex', flexGrow: 1, minHeight: 50, alignItems: 'center', justifyContent: 'center', background: '#fff', color: '#000', borderRadius: 12 }}>Kör dit · 12 km</a>}
        onPlanering={() => {}} onKo={() => {}} onStang={() => {}} />) },
    ];
    const b = await CHROMIUM!.launch({});
    try {
      for (const v of vyer) for (const sk of SKARMAR) {
        const p = await b.newPage({ viewport: { width: sk.w, height: sk.h }, deviceScaleFactor: 2 });
        await p.setContent(sida(v.html));
        const r = await p.evaluate((min: number) => {
          const rad = document.querySelector('[data-testid="maskiner-rad"]')?.getBoundingClientRect();
          const meny = document.querySelector('[data-testid="kartmeny"]')?.getBoundingClientRect();
          return {
            sidscroll: document.documentElement.scrollWidth > window.innerWidth,
            sma: Array.from(document.querySelectorAll('button:not([aria-label="Stäng"]), a')).map((e) => ({ t: (e.textContent || '').trim().slice(0, 24), h: Math.round(e.getBoundingClientRect().height) })).filter((x) => x.h + 0.5 < min),
            krock: !!(rad && meny && rad.right > meny.left - 4),
          };
        }, TRAFFYTA.min);
        expect(r.sidscroll, `${v.namn} ${sk.w}: sidscroll`).toBe(false);
        expect(r.sma, `${v.namn} ${sk.w}: små ${JSON.stringify(r.sma)}`).toEqual([]);
        expect(r.krock, `${v.namn} ${sk.w}: raden under menyknappen`).toBe(false);
        if (process.env.OVERSIKT_SKRIV) {
          fs.mkdirSync(process.env.OVERSIKT_SKRIV, { recursive: true });
          await p.screenshot({ path: path.join(process.env.OVERSIKT_SKRIV, `${v.namn}-${sk.w}.png`) });
        }
        await p.close();
      }
    } finally { await b.close(); }
  }, 120_000);
});
