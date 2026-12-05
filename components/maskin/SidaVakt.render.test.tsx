// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react-dom/test-utils';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const replace = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace }) }));

import SidaVakt from './SidaVakt';

let container: HTMLDivElement; let root: Root; let monterad = 0;
function Barn() { React.useEffect(() => { monterad += 1; }, []); return <div data-barn>kartan</div>; }
function atExt(search: string, hash = '') {
  window.history.replaceState(null, '', `/x${search}${hash}`);
}
async function rita(sokvag: string) {
  await act(async () => { root.render(<SidaVakt sokvag={sokvag}><Barn /></SidaVakt>); });
}
beforeEach(() => { container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container); replace.mockClear(); monterad = 0; localStorage.clear(); });
afterEach(() => { act(() => root.unmount()); container.remove(); localStorage.clear(); });

describe('SidaVakt', () => {
  it('maskinenhet på /planering: skickas till /maskin med query + hash, och kartan monteras ALDRIG (ingen dubbelstart)', async () => {
    localStorage.setItem('enhet_maskin_id', 'A130743');
    atExt('?objekt=abc&maskinmeny=1', '#h');
    await rita('/planering');
    expect(replace).toHaveBeenCalledWith('/maskin?objekt=abc&maskinmeny=1#h');
    expect(container.querySelector('[data-barn]')).toBeNull();
    expect(monterad).toBe(0);
  });
  it('enhet utan maskin på /planering: kartan visas, ingen omdirigering', async () => {
    atExt('?objekt=abc');
    await rita('/planering');
    expect(replace).not.toHaveBeenCalled();
    expect(container.querySelector('[data-barn]')).not.toBeNull();
    expect(monterad).toBe(1);
  });
  it('maskinenhet på /maskin: kartan visas', async () => {
    localStorage.setItem('enhet_maskin_id', 'R64428');
    atExt('');
    await rita('/maskin');
    expect(replace).not.toHaveBeenCalled();
    expect(container.querySelector('[data-barn]')).not.toBeNull();
  });
  it('/maskin utan maskin och utan ?som=: skickas till /planering med sin query', async () => {
    atExt('?objekt=zz');
    await rita('/maskin');
    expect(replace).toHaveBeenCalledWith('/planering?objekt=zz');
    expect(monterad).toBe(0);
  });
  it('medan beslutet tas visas helsvart, aldrig kartan', async () => {
    localStorage.setItem('enhet_maskin_id', 'A130743');
    atExt('');
    await rita('/planering');
    expect(container.textContent).not.toContain('kartan');
  });
});
