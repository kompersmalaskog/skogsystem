// @vitest-environment jsdom
// SPARAT (skiss tavla 9, 2026-12-06): efter Spara ligger arket kvar och visar vem som körde här, vädret då och "Skicka till Daniel".
// Kön och servern är låtsas; arket renderas på riktigt.
//
// Det som får gå sönder tyst:
//  - arket stängs vid Spara (då ser man aldrig vem som körde),
//  - bilden kan skickas utan en rad text eller av någon som inte är arbetsledning,
//  - klienten väljer själv mottagaren (den skickar bara maskinen — servern avgör föraren),
//  - fel från servern visas inte.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const koade: any[] = [];
const korKo = vi.fn(async () => {});
vi.mock('@/lib/egenkontrollKoKopplad', () => ({ laggIEgenkontrollKo: async (p: any) => { koade.push(p); }, korEgenkontrollKo: () => korKo() }));
let kontext: any = null;
vi.mock('@/lib/egenkontroll', async (orig) => {
  const verklig = await orig<typeof import('@/lib/egenkontroll')>();
  return { ...verklig, hamtaOrsakKontext: async () => kontext };
});

import FotoObservationSheet from './FotoObservationSheet';

let root: Root | null = null;
let host: HTMLDivElement | null = null;
const onStang = vi.fn();
const fetchMock = vi.fn();

const knappar = () => Array.from(document.querySelectorAll('button')) as HTMLButtonElement[];
const knapp = (t: string | RegExp) => {
  const k = knappar().filter((b) => (typeof t === 'string' ? b.textContent?.trim() === t : t.test(b.textContent ?? ''))).pop();
  if (!k) throw new Error(`Ingen knapp "${t}". Knappar: ${knappar().map((b) => b.textContent).join(' | ')}`);
  return k;
};
const klick = async (el: Element) => { await act(async () => { (el as HTMLElement).click(); }); };
const id = (t: string) => document.querySelector(`[data-testid="${t}"]`) as HTMLElement | null;
const skriv = async (el: HTMLInputElement, v: string) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
};

async function montera(kanSkicka = true) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(createElement(FotoObservationSheet, {
      bild: new Blob([new Uint8Array([1])], { type: 'image/jpeg' }), egenkontrollId: 'e1',
      position: { lat: 56.05, lng: 14.05 }, onStang, onSparad: () => {}, kanSkicka,
    }));
  });
}

async function sparaDaligt(rad: string) {
  await klick(knapp('Dåligt'));
  await klick(knapp('Körspår'));
  await skriv(document.querySelector('input[aria-label="En rad om bilden"]') as HTMLInputElement, rad);
  await klick(knapp(/^Spara/));
}

beforeEach(() => {
  koade.length = 0;
  kontext = {
    maskiner: [
      { roll: 'skordare', maskin_id: 'PONS', namn: 'Giant', forare: 'Stefan', datum: '2026-11-03' },
      { roll: 'skotare', maskin_id: 'A130743', namn: 'Elefant 26', forare: 'Daniel', datum: '2026-11-06' },
    ],
    regn: { datum: '2026-11-05', mm: 18 },
  };
  (URL as any).createObjectURL = vi.fn(() => 'blob:test');
  (URL as any).revokeObjectURL = vi.fn();
  (globalThis as any).fetch = fetchMock;
  fetchMock.mockReset();
});
afterEach(async () => {
  if (root) await act(async () => { root!.unmount(); });
  host?.remove(); root = null; host = null; vi.clearAllMocks();
});

describe('Sparat — vem körde här och skicka till föraren', () => {
  it('arket ligger kvar efter Spara och visar skotaren (körspår), vädret och blöt mark', async () => {
    await montera();
    await sparaDaligt('Djupt spår, 40 cm');
    expect(onStang).not.toHaveBeenCalled();
    expect(id('fobs-sparat')).toBeTruthy();
    expect(id('fobs-vem')!.textContent).toContain('Elefant 26 · Daniel · fre 6 nov');
    expect(id('fobs-vader')!.textContent).toContain('Regn 18 mm dagen innan');
    expect(id('fobs-vader')!.textContent).toContain('Blöt mark');
    expect(knapp('Skicka till Daniel')).toBeTruthy();
  });

  it('Skicka: tömmer kön först, skickar bara punkt, maskin och rad — och säger Skickat', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ ok: true, forare: 'Daniel' }) });
    await montera();
    await sparaDaligt('Djupt spår, 40 cm');
    await klick(knapp('Skicka till Daniel'));
    expect(korKo).toHaveBeenCalled();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/egenkontroll/skicka-forare');
    expect(JSON.parse(init.body)).toEqual({ punktId: koade[0].punktId, maskinId: 'A130743', text: 'Djupt spår, 40 cm' });
    expect(id('fobs-skickat')!.textContent).toContain('Skickat till Daniel');
    expect(id('fobs-skicka')).toBeNull();
  });

  it('ingen rad text → knappen är grå och säger varför', async () => {
    await montera();
    await sparaDaligt('');
    expect(knapp('Skicka till Daniel').disabled).toBe(true);
    expect(id('fobs-skicka-varfor')!.textContent).toContain('Skriv en rad');
  });

  it('serverns fel står i arket', async () => {
    fetchMock.mockResolvedValue({ ok: false, json: async () => ({ ok: false, error: 'Fotot har inte kommit fram än. Försök igen när du har täckning.' }) });
    await montera();
    await sparaDaligt('Djupt spår');
    await klick(knapp('Skicka till Daniel'));
    expect(document.querySelector('[role=alert]')!.textContent).toContain('inte kommit fram');
  });

  it('inte arbetsledning → ingen Skicka, bara vem som körde och Till kartan', async () => {
    await montera(false);
    await sparaDaligt('Djupt spår');
    expect(id('fobs-skicka')).toBeNull();
    expect(id('fobs-vem')!.textContent).toContain('Daniel');
    await klick(knapp('Till kartan'));
    expect(onStang).toHaveBeenCalled();
  });

  it('ingen maskin körde här → det står, ingen Skicka', async () => {
    kontext = { maskiner: [], regn: null };
    await montera();
    await sparaDaligt('Djupt spår');
    expect(id('fobs-vem')!.textContent).toContain('Ingen av våra maskiner');
    expect(id('fobs-skicka')).toBeNull();
    expect(id('fobs-vader')).toBeNull();
  });
});
