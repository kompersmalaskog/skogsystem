// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { OverblickSida } from './OverblickSida';
import { byggOverblick } from '@/lib/overblick/vy';

const vy = byggOverblick({
  objekt: [
    { id: 'a', namn: 'Brokamåla', typ: 'slutavverkning', status: 'pagaende', ar: 2026, manad: 11, volym: 4314 },
    { id: 'b', namn: 'Hönshylte', typ: 'slutavverkning', status: 'oplanerad', ar: 2026, manad: 12, volym: 600 },
    { id: 'c', namn: 'Santhe', typ: 'gallring', status: 'pagaende', ar: 2026, manad: 11, volym: 1620 },
  ],
  ko: [{ maskin_id: 'g', objekt_id: 'a', ordning: 1 }, { maskin_id: 'g', objekt_id: 'b', ordning: 2 }],
  maskiner: [{ id: 'g', namn: 'Giant', roll: 'skordare' }, { id: 'e', namn: 'Elefant 26', roll: 'skotare' }],
  nu: new Map([['g', 'a']]),
  framsteg: new Map([['a', { skordat: 1654, skotat: 54 }]]),
  krav: [], idag: '2026-12-05',
});

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let rot: Root | null = null; let el: HTMLDivElement;
const render = async (n: React.ReactNode) => { el = document.createElement('div'); document.body.appendChild(el); rot = createRoot(el); await act(async () => { rot!.render(n); }); };
afterEach(() => { act(() => rot?.unmount()); el?.remove(); rot = null; document.body.innerHTML = ''; });
const text = () => document.body.textContent ?? '';
const klick = async (e: Element) => { await act(async () => { (e as HTMLElement).click(); }); };

describe('Överblick', () => {
  it('per månad: kategorier, grupper och hur långt de kommit', async () => {
    await render(<OverblickSida vy={vy} onOppnaTrakt={() => {}} onStang={() => {}} />);
    for (const t of ['Slutavverkning', 'Gallring', 'Kvar att köra', 'Skördat 38 %', 'skotat 1 %', 'Oplanerad', 'Pågår nu', 'December']) expect(text()).toContain(t);
  });
  it('per maskin: kön i ordning, och ett tryck öppnar trakten', async () => {
    const oppna = vi.fn();
    await render(<OverblickSida vy={vy} onOppnaTrakt={oppna} onStang={() => {}} />);
    await klick([...document.querySelectorAll('[role=tab]')].find((t) => t.textContent === 'Per maskin')!);
    const rader = document.querySelectorAll('[data-ob-rad]');
    expect([...rader].map((r) => r.getAttribute('data-ob-rad'))).toEqual(['a', 'b']);
    await klick(rader[1]);
    expect(oppna).toHaveBeenCalledWith('b');
    // Elefanten har inget i kön men står ändå med
    expect(text()).toContain('Elefant 26');
    expect(document.querySelectorAll('[data-ob-tom-ko]').length).toBe(1);
    expect(document.querySelector('[data-ob-tom-ko]')!.textContent).toBe('Inget i kön');
  });
  it('medan den läser står det, aldrig en tom sida', async () => {
    await render(<OverblickSida vy={null} onOppnaTrakt={() => {}} onStang={() => {}} />);
    expect(text()).toContain('Läser trakterna …');
  });
});
