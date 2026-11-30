// @vitest-environment jsdom
/**
 * Minikarta-testsidan (jsdom, riktig komponent, riktig motor): sidan monteras, listar trakterna, visar tydligt när webbläsaren saknar fönster-API:t (jsdom har det inte),
 * och loggen från förra körningen ligger kvar överst. Layout och det riktiga fönstret mäts INTE här (jsdom har ingen layout, och headless Chromium har inget
 * riktigt Picture-in-Picture) — motorn mot ett riktigt andra dokument provas i lib/minikarta/motor.hytt.test.ts, själva fönstret görs i hytten.
 */
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ geo: vi.fn(async () => ({ data: null, error: null })) }));

vi.mock('@/lib/supabase', () => ({
  supabase: { from: () => ({ select: () => ({ neq: () => ({ order: async () => ({ data: [{ id: 'o1', namn: 'Brokamåla', lat: 56.4, lng: 15.2 }, { id: 'o2', namn: 'Santhe', lat: null, lng: null }], error: null }) }) }) }) },
}));
vi.mock('@/lib/geometriCache', () => ({ lasGeometriMedCache: h.geo }));
vi.mock('@/lib/gpsKalla', () => ({ startaGpsKalla: () => ({ stop() {}, typ: 'geolocation' }) }));
vi.mock('@/lib/fart/fartLogg', () => ({ laggTill: vi.fn() }));

import MinikartaTest from './MinikartaTest';
import { LOGG_NYCKEL } from '@/lib/minikarta/logg';

let rot: ReturnType<typeof createRoot>; let el: HTMLDivElement;
beforeEach(() => { (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true; localStorage.clear(); el = document.createElement('div'); document.body.appendChild(el); rot = createRoot(el); });
afterEach(() => { act(() => rot.unmount()); el.remove(); });
const vanta = async () => { await act(async () => { await new Promise((r) => setTimeout(r, 20)); }); };

describe('Minikarta-testsidan', () => {
  it('monteras, listar trakterna, och säger att fönster-API:t saknas när webbläsaren inte har det', async () => {
    await act(async () => { rot.render(<MinikartaTest />); }); await vanta();
    expect(el.textContent).toContain('Minikarta – test');
    expect(el.textContent).toContain('SAKNAS i den här webbläsaren');
    const val = Array.from(el.querySelectorAll('option')).map((o) => o.textContent);
    expect(val).toEqual(expect.arrayContaining(['Brokamåla', 'Santhe']));
    const oppna = Array.from(el.querySelectorAll('button')).find((b) => b.textContent === 'Öppna minikartan') as HTMLButtonElement;
    expect(oppna.disabled).toBe(true);
    expect(h.geo).toHaveBeenCalledWith(expect.anything(), 'o1');   // första trakten läses direkt
  });

  it('de fyra stegen står överst och loggen från förra körningen ligger kvar', async () => {
    localStorage.setItem(LOGG_NYCKEL, JSON.stringify([{ t: 1_700_000_000_000, text: 'Fönstret STÄNGT efter 3 min 2 s: sidan laddades om' }]));
    await act(async () => { rot.render(<MinikartaTest />); }); await vanta();
    const steg = el.querySelectorAll('ol li');
    expect(steg.length).toBe(4);
    expect(el.querySelector('pre')!.textContent).toContain('sidan laddades om');
    expect(el.querySelector('pre')!.textContent).toContain('ny körning');
  });

  it('knapparna finns: stäng, kör, flygfoto, CPU-jämförelse, storleksprov, kopiera logg', async () => {
    await act(async () => { rot.render(<MinikartaTest />); }); await vanta();
    const t = Array.from(el.querySelectorAll('button')).map((b) => b.textContent);
    for (const x of ['Stäng fönstret', 'Jämför CPU (2 min)', 'Utan tryck (efter 8 s)', 'Med tryck här', 'Kopiera logg', 'Rensa', 'Notera']) expect(t, x).toContain(x);
    expect(t.some((x) => /Flygfoto (på|av)/.test(x ?? ''))).toBe(true);
    expect(t.some((x) => /Simulera: (kör|står still)/.test(x ?? ''))).toBe(true);
  });
});
