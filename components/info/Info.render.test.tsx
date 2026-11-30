// @vitest-environment jsdom
// Info (/info) renderas på riktigt mot ett API i minnet (CLAUDE.md: "Rendera innan leverans").
//   1. Svaret först: "1 ny från Joacim", hans rad märkt Ny, min egen rad säger att han inte sett den.
//   2. Skriv: Skicka är grå tills det finns text; skickar typ, text, dag och ansvarig.
//   3. Bocka av skickar klar: true.
//   4. Ta bort bara på egna rader, och frågar först.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

import Info from './Info';

const M = 'm', J = 'j';
const RADER = [
  { id: 'r1', typ: 'info', text: 'Stefan slutar 14 idag', dag: '2026-11-30', ansvarig_id: null, skapad_av: J, skapad_at: '2026-11-30T06:12:00Z', klar_av: null, klar_at: null, sett: [] },
  { id: 'r2', typ: 'att_gora', text: 'Beställ slangar', dag: '2026-11-30', ansvarig_id: J, skapad_av: M, skapad_at: '2026-11-30T07:00:00Z', klar_av: null, klar_at: null, sett: [] },
];

let anrop: { url: string; metod: string; body: any }[] = [];
let root: Root; let el: HTMLDivElement;

beforeEach(() => {
  anrop = [];
  (globalThis as any).fetch = vi.fn((url: string, init?: RequestInit) => {
    anrop.push({ url, metod: init?.method ?? 'GET', body: init?.body ? JSON.parse(String(init.body)) : null });
    const data = url === '/api/info' && !init?.method
      ? { ok: true, jagId: M, idag: '2026-11-30', personer: [{ id: J, namn: 'Joacim' }, { id: M, namn: 'Martin' }], rader: RADER, nya: ['r1'] }
      : { ok: true, id: 'ny' };
    return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(data) } as Response);
  });
  el = document.createElement('div'); document.body.appendChild(el); root = createRoot(el);
});
afterEach(() => { act(() => root.unmount()); el.remove(); });

const vanta = () => act(async () => { await new Promise(r => setTimeout(r, 0)); });
const knapp = (t: string) => [...el.querySelectorAll('button')].find(b => b.textContent?.trim() === t) as HTMLButtonElement;

describe('Info', () => {
  it('svaret först, Ny på Joacims rad och sett-status på min', async () => {
    act(() => root.render(<Info />)); await vanta();
    expect(el.querySelector('[data-testid="info-svar"]')?.textContent).toContain('1 ny från Joacim');
    const r1 = el.querySelector('[data-info-rad="r1"]')!;
    expect(r1.textContent).toContain('Från Joacim');
    expect(r1.querySelector('[data-testid="info-ny"]')).not.toBeNull();
    expect(el.querySelector('[data-info-rad="r2"]')!.textContent).toContain('Joacim har inte sett än');
    expect(knapp('Skriv till Joacim') ?? el.querySelector('[data-testid="info-skriv"]')).toBeTruthy();
  });

  it('skriver en att göra till Joacim', async () => {
    act(() => root.render(<Info />)); await vanta();
    act(() => (el.querySelector('[data-testid="info-skriv"]') as HTMLButtonElement).click());
    const skicka = () => document.querySelector('[data-testid="info-skicka"]') as HTMLButtonElement;
    expect(skicka().disabled).toBe(true);
    act(() => knapp('Att göra').click());
    const ta = document.querySelector('[data-testid="info-text"]') as HTMLTextAreaElement;
    act(() => {
      const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
      set.call(ta, 'Ring Vida'); ta.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(skicka().disabled).toBe(false);
    await act(async () => { skicka().click(); });
    await vanta();
    const post = anrop.find(a => a.metod === 'POST')!;
    expect(post.body).toEqual({ typ: 'att_gora', text: 'Ring Vida', dag: '2026-11-30', ansvarig_id: J });
  });

  it('bocka av skickar klar', async () => {
    act(() => root.render(<Info />)); await vanta();
    await act(async () => { (el.querySelector('[data-info-rad="r2"] button') as HTMLButtonElement).click(); });
    expect(anrop.find(a => a.metod === 'PATCH')).toEqual({ url: '/api/info/r2', metod: 'PATCH', body: { klar: true } });
  });

  it('ta bort bara på egna rader, och frågar först', async () => {
    act(() => root.render(<Info />)); await vanta();
    act(() => (el.querySelectorAll('[data-info-rad="r1"] button')[0] as HTMLButtonElement).click());
    expect(document.querySelector('[data-testid="info-ta-bort"]')).toBeNull();
    act(() => knapp('Klar').click());
    act(() => (el.querySelectorAll('[data-info-rad="r2"] button')[1] as HTMLButtonElement).click());
    act(() => (document.querySelector('[data-testid="info-ta-bort"]') as HTMLButtonElement).click());
    expect(anrop.some(a => a.metod === 'DELETE')).toBe(false);
    await act(async () => { (document.querySelector('[data-testid="info-ta-bort-ja"]') as HTMLButtonElement).click(); });
    expect(anrop.find(a => a.metod === 'DELETE')?.url).toBe('/api/info/r2');
  });
});
