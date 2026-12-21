// @vitest-environment jsdom
// Notiser (/notiser) renderas mot ett API i minnet.
//   1. Ett besked till förarna som redan är Uppfattat ligger kvar och går att läsa igen (Martins fall: ledigheten).
//   2. Ett tryck på en notis med sida: läst-markering + navigering. Utan sida: hela texten i ett ark.
//   3. Ett oläst besked har Uppfattat i arket, som kvitterar via /api/info/mina/<id>.
//   4. Importlarmet är en rad. Katalogen syns bara för admin.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('next/link', () => ({ default: ({ href, children, ...r }: any) => <a href={href} {...r}>{children}</a> }));

import Notiser from './Notiser';

const nu = Date.now();
const sedan = (min: number) => new Date(nu - min * 60_000).toISOString();
const NOTISER = [
  { id: 'utskick:u1', typ: 'info_utskick', titel: 'Från Martin', text: 'Vi är lediga 22–24 dec. God jul!', url: null, grupp: null, skapad_at: sedan(60 * 30), oppnad_at: sedan(60 * 29) },
  { id: 'utskick:u2', typ: 'info_utskick', titel: 'Från Joacim', text: 'Stefan kör Giant i morgon', url: null, grupp: null, skapad_at: sedan(5), oppnad_at: null },
  { id: 'inkorg:11111111-1111-1111-1111-111111111111', typ: 'lon_granska', titel: 'Granska din november', text: 'Lönen skickas när du godkänt', url: '/arbetsrapport?steg=lon', grupp: null, skapad_at: sedan(10), oppnad_at: null },
  { id: 'inkorg:22222222-2222-2222-2222-222222222222', typ: 'import_ok', titel: 'Importen fungerar igen', text: '', url: '/datahalsa', grupp: 'import', skapad_at: sedan(20), oppnad_at: null },
  { id: 'inkorg:33333333-3333-3333-3333-333333333333', typ: 'import_larm', titel: 'Importen fungerar inte', text: '', url: '/datahalsa', grupp: 'import', skapad_at: sedan(40), oppnad_at: null },
];

let anrop: { url: string; metod: string }[] = [];
let root: Root; let el: HTMLDivElement;

beforeEach(() => {
  anrop = []; push.mockReset();
  (globalThis as any).fetch = vi.fn((url: string, init?: RequestInit) => {
    anrop.push({ url, metod: init?.method ?? 'GET' });
    const data = url === '/api/notiser' ? { ok: true, notiser: NOTISER } : { ok: true };
    return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(data) } as Response);
  });
  el = document.createElement('div'); document.body.appendChild(el); root = createRoot(el);
});
afterEach(() => { act(() => root.unmount()); el.remove(); });

const vanta = () => act(async () => { await new Promise(r => setTimeout(r, 0)); });
const rad = (id: string) => el.querySelector(`[data-notis="${id}"]`) as HTMLButtonElement;
const klicka = (b: Element) => act(() => { (b as HTMLElement).click(); });

describe('Notiser', () => {
  it('ett besked som redan är Uppfattat ligger kvar och går att läsa igen', async () => {
    act(() => root.render(<Notiser arAdmin={false} />)); await vanta();
    const r = rad('utskick:u1');
    expect(r).toBeTruthy();
    expect(r.dataset.olast).toBe('0');
    await klicka(r);
    expect(document.querySelector('[data-testid="notis-text"]')?.textContent).toBe('Vi är lediga 22–24 dec. God jul!');
    expect(document.querySelector('[data-testid="notis-uppfattat"]')).toBeNull();
    expect(anrop.filter(a => a.metod === 'POST')).toEqual([]);
  });

  it('rubriken räknar olästa, och importlarmet är EN rad', async () => {
    act(() => root.render(<Notiser arAdmin={false} />)); await vanta();
    expect(el.querySelector('[data-testid="notiser-rubrik"]')?.textContent).toBe('3 nya');
    expect(rad('inkorg:22222222-2222-2222-2222-222222222222')).toBeTruthy();
    expect(rad('inkorg:33333333-3333-3333-3333-333333333333')).toBeNull();
  });

  it('en notis med sida: markeras läst och öppnar sidan', async () => {
    act(() => root.render(<Notiser arAdmin={false} />)); await vanta();
    await klicka(rad('inkorg:11111111-1111-1111-1111-111111111111'));
    expect(anrop).toContainEqual({ url: '/api/notiser/11111111-1111-1111-1111-111111111111', metod: 'POST' });
    expect(push).toHaveBeenCalledWith('/arbetsrapport?steg=lon');
    expect(el.querySelector('[data-testid="notiser-rubrik"]')?.textContent).toBe('2 nya');
  });

  it('ett oläst besked kvitteras med Uppfattat i arket', async () => {
    act(() => root.render(<Notiser arAdmin={false} />)); await vanta();
    await klicka(rad('utskick:u2'));
    const k = document.querySelector('[data-testid="notis-uppfattat"]') as HTMLButtonElement;
    expect(k).toBeTruthy();
    await act(async () => { k.click(); await new Promise(r => setTimeout(r, 0)); });
    expect(anrop).toContainEqual({ url: '/api/info/mina/u2', metod: 'POST' });
    expect(rad('utskick:u2').dataset.olast).toBe('0');
  });

  it('katalogen bara för admin', async () => {
    act(() => root.render(<Notiser arAdmin={false} />)); await vanta();
    expect(el.querySelector('[data-testid="notiser-katalog-lank"]')).toBeNull();
    act(() => root.render(<Notiser arAdmin />)); await vanta();
    expect(el.querySelector('[data-testid="notiser-katalog-lank"]')?.getAttribute('href')).toBe('/notiser/katalog');
  });
});
