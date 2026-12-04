// @vitest-environment jsdom
// Valen på ett Dåligt foto: fem rader, förslagen märkta, ett tryck slår av och på, låst = inga ändringar.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import OrsakVal from './OrsakVal';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | null = null;
let host: HTMLDivElement | null = null;
afterEach(() => { act(() => root?.unmount()); host?.remove(); root = null; host = null; });

function montera(props: Partial<Parameters<typeof OrsakVal>[0]> = {}) {
  const onValda = vi.fn();
  const onAtgard = vi.fn();
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root!.render(createElement(OrsakVal, { valda: ['skotare'], foreslaget: ['skotare'], atgard: '', onValda, onAtgard, ...props })));
  return { onValda, onAtgard };
}
const rad = (o: string) => host!.querySelector<HTMLButtonElement>(`[data-orsak="${o}"]`)!;

describe('OrsakVal', () => {
  it('fem val i ordning; förslaget märkt och förvalt', () => {
    montera();
    expect([...host!.querySelectorAll('[data-orsak]')].map((b) => b.getAttribute('data-orsak'))).toEqual(['planering', 'inkop', 'skordare', 'skotare', 'vader_annat']);
    expect(rad('skotare').getAttribute('aria-pressed')).toBe('true');
    expect(rad('skotare').querySelector('[data-foreslaget]')).not.toBeNull();
    expect(rad('planering').querySelector('[data-foreslaget]')).toBeNull();
  });
  it('ett tryck lägger till eller tar bort', () => {
    const { onValda } = montera();
    act(() => rad('planering').click());
    expect(onValda).toHaveBeenLastCalledWith(['planering', 'skotare']);
    act(() => rad('skotare').click());
    expect(onValda).toHaveBeenLastCalledWith([]);
  });
  it('låst: inga ändringar', () => {
    const { onValda } = montera({ last: true });
    act(() => rad('planering').click());
    expect(onValda).not.toHaveBeenCalled();
    expect(host!.querySelector('textarea')!.disabled).toBe(true);
  });
});
