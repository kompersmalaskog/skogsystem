// @vitest-environment jsdom
// Rita på fotot direkt (2026-12-04): pil, ring och text på bilden INNAN den sparas. Arket och fotoytan renderade på riktigt; kön är en
// låtsas som bara skriver upp det som läggs i den.
//
// Det som får gå sönder tyst:
//  - det man ritat följer inte med när man trycker Spara (eller hamnar på ett annat foto-id än fotot),
//  - noteringen läggs i kön FÖRE fotot (då kan den aldrig skickas: fotots rad finns inte),
//  - ett utkast skrivs till databasen direkt (fotot finns inte där än),
//  - "Klar" i fotoytan kastar det man ritat.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const koade: any[] = [];
vi.mock('@/lib/egenkontrollKoKopplad', () => ({ laggIEgenkontrollKo: async (p: any) => { koade.push(p); } }));
const skapaNotering = vi.fn();
const andraNotering = vi.fn();
vi.mock('@/lib/egenkontroll', async (orig) => {
  const verklig = await orig<typeof import('@/lib/egenkontroll')>();
  return { ...verklig, hamtaOrsakKontext: async () => null, skapaNotering: (i: any) => skapaNotering(i), andraNotering: (id: string, n: any) => andraNotering(id, n) };
});

import FotoObservationSheet from './FotoObservationSheet';

let root: Root | null = null;
let host: HTMLDivElement | null = null;
const onSparad = vi.fn();

const KROPP = { w: 390, h: 560 };
const BILD = { x: 0, y: 20, b: 390, h: 520 };
const origRekt = Element.prototype.getBoundingClientRect;
const rektFor = (el: Element) => {
  const t = el.getAttribute('data-testid');
  const r = t === 'foto-kropp' ? { left: 0, top: 0, width: KROPP.w, height: KROPP.h }
    : t === 'foto-rita-yta' ? { left: BILD.x, top: BILD.y, width: BILD.b, height: BILD.h }
      : { left: 0, top: 0, width: 0, height: 0 };
  return { ...r, right: r.left + r.width, bottom: r.top + r.height, x: r.left, y: r.top, toJSON: () => ({}) } as DOMRect;
};

const knappar = () => Array.from(document.querySelectorAll('button')) as HTMLButtonElement[];
const knapp = (t: string | RegExp) => {
  const k = knappar().filter((b) => (typeof t === 'string' ? b.textContent?.trim() === t || b.getAttribute('aria-label') === t : t.test(b.textContent ?? ''))).pop();
  if (!k) throw new Error(`Ingen knapp "${t}". Knappar: ${knappar().map((b) => b.textContent || b.getAttribute('aria-label')).join(' | ')}`);
  return k;
};
const klick = async (el: Element) => { await act(async () => { (el as HTMLElement).click(); }); };
const id = (t: string) => document.querySelector(`[data-testid="${t}"]`) as HTMLElement;
const tryckBild = async (x: number, y: number) => {
  await act(async () => { id('foto-rita-yta').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: x, clientY: y })); });
};
async function laddaBild() {
  const img = document.querySelector('[data-testid=foto-kropp] img') as HTMLImageElement;
  Object.defineProperty(img, 'naturalWidth', { configurable: true, value: 1200 });
  Object.defineProperty(img, 'naturalHeight', { configurable: true, value: 1600 });
  await act(async () => { img.dispatchEvent(new Event('load')); });
}

async function montera() {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(createElement(FotoObservationSheet, {
      bild: new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' }), egenkontrollId: 'e1',
      position: { lat: 56.05, lng: 14.05 }, onStang: () => {}, onSparad,
    }));
  });
}

/** Öppna fotoytan, rita en punkt mitt på bilden och skriv texten. */
async function ritaPunkt(text: string) {
  await klick(id('fobs-skriv'));
  await laddaBild();
  await klick(knapp('Skriv på bilden'));
  await klick(knapp('Punkt'));
  await tryckBild(195, 280);
  const ta = document.querySelector('textarea') as HTMLTextAreaElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(ta, text);
    ta.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await klick(knapp('Klar'));      // arkets Klar (sist i DOM)
}

beforeEach(() => {
  koade.length = 0;
  (URL as any).createObjectURL = vi.fn(() => 'blob:test');
  (URL as any).revokeObjectURL = vi.fn();
  Element.prototype.getBoundingClientRect = function () { return rektFor(this as Element); };
});
afterEach(async () => {
  Element.prototype.getBoundingClientRect = origRekt;
  if (root) await act(async () => { root!.unmount(); });
  host?.remove(); root = null; host = null; vi.clearAllMocks();
});

describe('Rita på fotot innan det sparas', () => {
  it('knappen under bilden öppnar fotoytan, och det man ritar står som en notering på bilden — inget skrivs till databasen', async () => {
    await montera();
    expect(id('fobs-skriv').textContent).toContain('Skriv på bilden');
    await ritaPunkt('Körskada här');
    expect(document.querySelectorAll('[data-testid=foto-etikett]')).toHaveLength(1);
    expect(skapaNotering).not.toHaveBeenCalled();
    expect(koade).toHaveLength(0);
  });

  it('Klar i fotoytan tar tillbaka arket med det man ritat kvar', async () => {
    await montera();
    await ritaPunkt('Körskada här');
    await klick(knapp('Klar'));      // fotoytans Klar uppe till vänster
    expect(document.body.textContent).toContain('Vad gäller det?');
    expect(id('fobs-skriv').textContent).toContain('1 notering');
  });

  it('Spara lägger fotot först och noteringen efter, med fotots id', async () => {
    await montera();
    await ritaPunkt('Körskada här');
    await klick(knapp('Klar'));
    await klick(knapp('Dåligt'));
    await klick(knapp('Körspår'));
    await klick(knapp(/^Spara/));
    expect(koade.map((p) => p.typ)).toEqual(['observation', 'foto', 'notering', 'orsak']);
    const [, foto, not] = koade;
    expect(not.fotoId).toBe(foto.fotoId);
    expect(not).toMatchObject({ ntyp: 'punkt', pil: false, etikett: 'Körskada här', avsikt: 'blev', koordinater: [[0.5, 0.5]] });
    expect(Number.isFinite(not.dx) && Number.isFinite(not.dy)).toBe(true);
    expect(koade[3]).toMatchObject({ punktId: koade[0].punktId, orsaker: ['skotare'], foreslaget: ['skotare'], atgard: null });
    expect(onSparad).toHaveBeenCalledWith('avvikelse', 'korspar');
  });

  it('utan något ritat sparas bara observationen och fotot', async () => {
    await montera();
    await klick(knapp('Bra'));
    await klick(knapp('Upplägg'));
    await klick(knapp(/^Spara/));
    expect(koade.map((p) => p.typ)).toEqual(['observation', 'foto']);
  });
});
