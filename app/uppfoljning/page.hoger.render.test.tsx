// @vitest-environment jsdom
// Uppföljningens högra halva: på stor skärm "Ligger i skogen" (utan "‹ Uppföljning"), på smal
// skärm ingenting alls — så listan och vädret inte hämtas för något som inte syns.
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
const lista = vi.fn(() => ({ objekt: [], loading: false, error: null, forsokIgen: () => {} }));
vi.mock('./hooks/useUppfoljningList', async () => {
  const faktisk = await vi.importActual<typeof import('./hooks/useUppfoljningList')>('./hooks/useUppfoljningList');
  return { ...faktisk, useUppfoljningList: () => lista() };
});
vi.mock('./i-skogen/useForstaDag', () => ({ useForstaDag: () => new Map() }));
vi.mock('@/app/helikopter/_components/PdfForhandsvisning', () => ({ default: () => null }));

import UppfoljningPage from './page';
import ISkogenSida from './i-skogen/page';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let bred = false;
let rot: Root | null = null;
let be: HTMLElement | null = null;
beforeEach(() => {
  lista.mockClear();
  globalThis.fetch = vi.fn(() => new Promise(() => {})) as never;
  window.matchMedia = ((q: string) => ({
    matches: q.includes('min-width: 1100px') ? bred : false, media: q,
    addEventListener: () => {}, removeEventListener: () => {},
  })) as never;
});
afterEach(() => { act(() => { rot?.unmount(); }); be?.remove(); rot = null; be = null; });

async function montera(el: React.ReactElement) {
  be = document.createElement('div'); document.body.appendChild(be);
  rot = createRoot(be);
  await act(async () => { rot!.render(el); });
}

describe('Uppföljning — högra halvan', () => {
  it('stor skärm: Ligger i skogen, utan tillbaka-knapp och utan "Välj ett objekt"', async () => {
    bred = true;
    await montera(<UppfoljningPage />);
    expect(be!.querySelector('[data-i-skogen]')).not.toBeNull();
    expect(be!.textContent).toContain('Ligger i skogen');
    expect(be!.textContent).not.toContain('‹ Uppföljning');
    expect(be!.textContent).not.toContain('Välj ett objekt');
  });

  it('smal skärm: ingenting renderas och listan hämtas inte', async () => {
    bred = false;
    await montera(<UppfoljningPage />);
    expect(be!.innerHTML).toBe('');
    expect(lista).not.toHaveBeenCalled();
  });

  it('egna sidan har kvar "‹ Uppföljning"', async () => {
    await montera(<ISkogenSida />);
    expect(be!.textContent).toContain('‹ Uppföljning');
  });
});
