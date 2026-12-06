// @vitest-environment jsdom
// Egenkontrollen har inget toppfält: listan är en karta med listan i ett ark (som planeringens objektlista) och går ut via hem-glasknappen
// på kartan (app/egenkontroll/ListKarta, 44 px — mätt i Chromium); rundvyn går ut via pilen i KartHuvud till listan.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { TRAFFYTA } from '@/lib/design/tokens';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({ sokvag: '/egenkontroll' }));
vi.mock('next/navigation', () => ({ usePathname: () => h.sokvag }));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: any) => <a href={href} {...rest}>{children}</a>,
}));

import TopBar from './TopBar';

let container: HTMLDivElement | null = null;
let root: Root | null = null;

async function montera(sokvag: string) {
  h.sokvag = sokvag;
  container = document.createElement('div');
  document.body.appendChild(container);
  await act(async () => { root = createRoot(container!); root.render(<TopBar />); });
}
afterEach(async () => {
  if (root) await act(async () => { root!.unmount(); });
  container?.remove();
  root = null; container = null; document.body.removeAttribute('data-hide-home');
});
const hemlank = () => Array.from(container!.querySelectorAll('a')).find((a) => a.getAttribute('href') === '/') as HTMLAnchorElement | undefined;

describe('TopBar i egenkontrollen', () => {
  it('listan (/egenkontroll) har inget toppfält — den är en karta med listan i ett ark, hem är en glasknapp på kartan (app/egenkontroll/ListKarta)', async () => {
    await montera('/egenkontroll');
    expect(container!.querySelector('header')).toBeNull();
    expect(hemlank()).toBeUndefined();
  });

  it('rundvyn (/egenkontroll/<objekt>) har inget toppfält — KartHuvud är dess enda huvud', async () => {
    await montera('/egenkontroll/abc-123');
    expect(container!.querySelector('header')).toBeNull();
    expect(hemlank()).toBeUndefined();
  });

  it('en vy som döljer hemknappen (body[data-hide-home]) fungerar som förut', async () => {
    document.body.setAttribute('data-hide-home', '');
    await montera('/egenkontroll');
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(hemlank()).toBeUndefined();
  });
});
