// @vitest-environment jsdom
// MÄTT I RIKTIG CHROMIUM: rundvyns knapprad på kartan har fyra knappar sedan Foto kom (Notera här, Foto, Rita, Lager). jsdom räknar ingen
// layout — att raden går ut över kanten, att knapparna överlappar eller att en träffyta krymper under 44 px syns bara här.
// Raden är kopierad ur app/egenkontroll/[objektId]/page.tsx (kolumnStil + de fyra KartKnapp) med de RIKTIGA komponenterna.
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
import { AVSTAND, FARG, FONT, KOLUMN, TRAFFYTA } from '@/lib/design/tokens';
import KartKnapp from '@/components/design/KartKnapp';
import { hittaChromium } from '../../lib/testStod/chromium';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const CHROMIUM = hittaChromium();
const SKARMAR = [360, 375, 390, 430, 480, 834];

function Rad() {
  return (
    <div style={{ position: 'fixed', left: 0, right: 0, bottom: 200, marginLeft: 'auto', marginRight: 'auto', maxWidth: KOLUMN.ark, boxSizing: 'border-box', padding: `0 ${AVSTAND.l}px`, display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', columnGap: AVSTAND.s }}>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: AVSTAND.s }}>
        <KartKnapp ikon="add_location_alt" etikett="Notera här" onClick={() => {}} stor smalt />
        <KartKnapp ikon="photo_camera" etikett="Foto" onClick={() => {}} ordSmalt />
        <KartKnapp ikon="edit" etikett="Rita" onClick={() => {}} ordSmalt />
      </div>
      <div><KartKnapp ikon="layers" etikett="Lager" ariaLabel="Kartlager" onClick={() => {}} ordSmalt /></div>
    </div>
  );
}

describe(`Kartans knapprad med Foto — ${CHROMIUM ? 'mätt i Chromium' : 'HOPPAD ÖVER: ingen Chromium i miljön'}`, () => {
  it.skipIf(!CHROMIUM)('ingen knapp utanför skärmen, ingen överlappning, träffytor minst 44 px', async () => {
    const c = document.createElement('div'); document.body.appendChild(c);
    const r = createRoot(c); await act(async () => { r.render(<Rad />); });
    const inre = document.body.innerHTML; act(() => { r.unmount(); });
    const b = await CHROMIUM!.launch({});
    const ut: string[] = [];
    try {
      for (const w of SKARMAR) {
        const p = await b.newPage({ viewport: { width: w, height: 760 }, deviceScaleFactor: 2, hasTouch: true, isMobile: w < 800 });
        await p.setContent(`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;background:${FARG.bg};color:${FARG.text};font-family:${FONT}}.material-symbols-outlined{font-size:0 !important;display:inline-block;width:20px;height:20px}</style></head><body>${inre}</body></html>`);
        const m = await p.evaluate(() => Array.from(document.querySelectorAll('button')).map((k) => { const r = k.getBoundingClientRect(); return { t: k.textContent, l: r.left, r: r.right, h: r.height, w: r.width }; }));
        ut.push(`${w}: ${m.map((k: { l: number; r: number }) => `${Math.round(k.l)}–${Math.round(k.r)}`).join(' ')}`);
        for (const k of m) {
          expect(k.l, `${w}: ${k.t} vänster`).toBeGreaterThanOrEqual(0);
          expect(k.r, `${w}: ${k.t} höger`).toBeLessThanOrEqual(w);
          expect(k.h, `${w}: ${k.t} höjd`).toBeGreaterThanOrEqual(TRAFFYTA.min);
          expect(k.w, `${w}: ${k.t} bredd`).toBeGreaterThanOrEqual(TRAFFYTA.min);
        }
        for (let i = 1; i < m.length; i++) expect(m[i].l, `${w}: överlapp ${m[i - 1].t}/${m[i].t}`).toBeGreaterThanOrEqual(m[i - 1].r);
        await p.close();
      }
    } finally { await b.close(); }
    console.log(ut.join('\n'));
  }, 120000);
});
