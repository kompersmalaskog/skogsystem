// @vitest-environment jsdom
// Till förarna renderas på riktigt mot ett API i minnet:
//   1. Admin: "Skicka till förarna" → välj Skotare → antalet står → Skicka skickar text och grupp.
//   2. Admin: raden säger "1 av 2 har sett"; arket listar den som inte sett med Ring och Påminn.
//   3. Föraren: kortet överst; Uppfattat skickar och kortet försvinner.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

import Info from './Info';
import MinaUtskick from './MinaUtskick';

const M = 'm', J = 'j';
let anrop: { url: string; metod: string; body: any }[] = [];
let root: Root; let el: HTMLDivElement;

const UTSKICK = [{
  id: 'u1', text: 'Brandrisk 4 i morgon', grupp: 'alla', skapad_av: M, skapad_at: '2026-11-30T13:05:00Z',
  mottagare: [
    { medarbetare_id: 'st', namn: 'Stefan Karlsson', telefon: '070 123', uppfattat_at: null, paminnd_at: null },
    { medarbetare_id: 'da', namn: 'Daniel Johansson', telefon: null, uppfattat_at: '2026-11-30T13:20:00Z', paminnd_at: null },
  ],
}];

beforeEach(() => {
  anrop = [];
  (globalThis as any).fetch = vi.fn((url: string, init?: RequestInit) => {
    const metod = init?.method ?? 'GET';
    anrop.push({ url, metod, body: init?.body ? JSON.parse(String(init.body)) : null });
    let data: any = { ok: true };
    if (url === '/api/info' && metod === 'GET') data = { ok: true, jagId: M, idag: '2026-11-30', personer: [{ id: J, namn: 'Joacim' }, { id: M, namn: 'Martin' }], rader: [], nya: [] };
    if (url === '/api/info/utskick' && metod === 'GET') data = { ok: true, utskick: UTSKICK, antal: { alla: 6, skordare: 3, skotare: 3 } };
    if (url === '/api/info/mina' && metod === 'GET') data = { ok: true, utskick: [{ id: 'u1', text: 'Brandrisk 4 i morgon', fran: 'Martin', skapad_at: '2026-11-30T13:05:00Z' }] };
    return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(data) } as Response);
  });
  el = document.createElement('div'); document.body.appendChild(el); root = createRoot(el);
});
afterEach(() => { act(() => root.unmount()); el.remove(); });

const vanta = () => act(async () => { await new Promise(r => setTimeout(r, 0)); });
const knapp = (t: string) => [...document.querySelectorAll('button')].find(b => b.textContent?.trim() === t) as HTMLButtonElement;

describe('Till förarna', () => {
  it('admin skickar till skotarna', async () => {
    act(() => root.render(<Info />)); await vanta(); await vanta();
    act(() => { (document.querySelector('[data-testid="utskick-oppna"]') as HTMLButtonElement).click(); });
    const skicka = document.querySelector('[data-testid="utskick-skicka"]') as HTMLButtonElement;
    expect(skicka.disabled).toBe(true);
    act(() => knapp('Skotare').click());
    expect(document.querySelector('[data-testid="utskick-antal"]')!.textContent).toBe('Alla på skotarna · 3 personer får en notis direkt');
    const ta = document.querySelector('[data-testid="utskick-text"]') as HTMLTextAreaElement;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(ta, 'Kör inte väg 27 i morgon');
      ta.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(skicka.disabled).toBe(false);
    await act(async () => { skicka.click(); });
    expect(anrop.find(a => a.url === '/api/info/utskick' && a.metod === 'POST')!.body).toEqual({ text: 'Kör inte väg 27 i morgon', grupp: 'skotare' });
  });

  it('raden visar 1 av 2, arket har Ring och Påminn för den som inte sett', async () => {
    act(() => root.render(<Info />)); await vanta(); await vanta();
    const rad = document.querySelector('[data-utskick-rad="u1"]') as HTMLButtonElement;
    expect(rad.textContent).toContain('Du · 14:05 · 1 av 2 har sett');
    act(() => rad.click());
    const inte = document.querySelector('[data-testid="utskick-inte-sett"]')!;
    expect(inte.textContent).toContain('Stefan');
    expect(inte.querySelector('a[href="tel:070123"]')).not.toBeNull();
    await act(async () => { (document.querySelector('[data-testid="utskick-paminn-st"]') as HTMLButtonElement).click(); });
    expect(anrop.find(a => a.url === '/api/info/utskick/u1/paminn')!.body).toEqual({ medarbetare_id: 'st' });
  });

  it('föraren trycker Uppfattat och kortet försvinner', async () => {
    act(() => root.render(<MinaUtskick />)); await vanta(); await vanta();
    expect(el.querySelector('[data-mitt-utskick="u1"]')!.textContent).toContain('Brandrisk 4 i morgon');
    await act(async () => { (el.querySelector('[data-testid="utskick-uppfattat"]') as HTMLButtonElement).click(); });
    expect(anrop.some(a => a.url === '/api/info/mina/u1' && a.metod === 'POST')).toBe(true);
    expect(el.querySelector('[data-mitt-utskick]')).toBeNull();
  });
});
