// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';

const lasKorning = vi.fn();
vi.mock('@/lib/egenkontrollKorningLas', () => ({ lasKorning: (...a: unknown[]) => lasKorning(...a) }));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));

import Forutsattningar from './Forutsattningar';
import type { VaderSnapshot } from '@/lib/egenkontrollvader';

const vader: VaderSnapshot = {
  status: 'ok', fel: null, kalla: 'test', hamtad: '2026-12-08',
  skord_start: '2026-12-01', skord_slut: '2026-12-02', skot_start: '2026-12-02', skot_slut: '2026-12-02',
  skord_kalla: 'maskindata', skot_kalla: 'maskindata',
  dygn: [{ datum: '2026-12-01', nederbord_mm: 11.2, min_temp: -3.4 }],
  mm_fore: 11, mm_under: 0, min_temp: -3, frostnatter: 1, tjale: null,
};

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | null = null;
let host: HTMLDivElement | null = null;
beforeEach(() => { lasKorning.mockReset(); localStorage.clear(); });
afterEach(() => { act(() => root?.unmount()); host?.remove(); root = null; host = null; });

function render(props: Parameters<typeof Forutsattningar>[0]) {
  if (!host) { host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); }
  act(() => root!.render(createElement(Forutsattningar, props)));
}
const id = (t: string) => document.querySelector<HTMLElement>(`[data-testid="${t}"]`);
const alla = (t: string) => [...document.querySelectorAll<HTMLElement>(`[data-testid="${t}"]`)];
const knapp = (text: string) => [...document.querySelectorAll('button')].find((b) => b.textContent === text)!;
const klick = (el: HTMLElement) => act(() => { el.click(); });
async function vanta(villkor: () => boolean) {
  for (let i = 0; i < 50 && !villkor(); i++) await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
  expect(villkor()).toBe(true);
}

describe('Så kördes trakten', () => {
  it('raden finns i rundvyn och öppnar arket med rutor, dagar och väder', async () => {
    lasKorning.mockResolvedValue({
      skordat: [{ datum: '2026-12-01', maskin_id: 'G', volym: 190.6 }, { datum: '2026-12-02', maskin_id: 'G', volym: 0.4 }],
      skotat: [{ datum: '2026-12-02', maskin_id: 'E', volym: 64 }],
      namn: new Map([['G', 'Giant'], ['E', 'Elefant 26']]),
    });
    render({ vader, maskiner: null, rundaId: 'r1', objektId: 'o1' });
    klick(id('sa-kordes-trakten')!);
    expect(document.body.textContent).toContain('Läser maskinernas dagar …');
    await vanta(() => !!id('korning-ruta-skordare')?.textContent?.includes('191 m³'));
    expect(lasKorning).toHaveBeenCalledWith(expect.anything(), 'o1');
    expect(id('korning-ruta-skordare')!.textContent).toContain('Giant');
    expect(id('korning-ruta-skordare')!.textContent).toContain('1 dag');
    expect(id('korning-ruta-skotare')!.textContent).toContain('64 m³');
    const dagar = alla('korning-dag');
    expect(dagar).toHaveLength(2);
    expect(dagar[0].textContent).toContain('Regn 11 mm');
    expect(dagar[0].textContent).toContain('lägst −3°');
    expect(dagar[1].textContent).toContain('–');
    // Ingen slutsats om väder och maskin.
    expect(document.body.textContent).not.toMatch(/körde i regn/i);
    klick(knapp('Klar'));
    expect(id('korning-ruta-skordare')).toBeNull();
  });

  it('ett läsfel sägs, med Försök igen', async () => {
    lasKorning.mockRejectedValueOnce(new Error('nät')).mockResolvedValueOnce({ skordat: [], skotat: [], namn: new Map() });
    render({ vader, maskiner: null, rundaId: 'r1', objektId: 'o1' });
    klick(id('sa-kordes-trakten')!);
    await vanta(() => !!document.body.textContent?.includes('Kunde inte läsa maskinernas dagar.'));
    klick(knapp('Försök igen'));
    await vanta(() => !!document.body.textContent?.includes('Ingen maskin har skickat'));
  });

  it('dokumentet (kompakt) och utan objektId har ingen rad', () => {
    render({ vader, maskiner: null, rundaId: 'r1', kompakt: true, objektId: 'o1' });
    expect(id('sa-kordes-trakten')).toBeNull();
    render({ vader, maskiner: null, rundaId: 'r1' });
    expect(id('sa-kordes-trakten')).toBeNull();
  });
});
