// @vitest-environment jsdom
// Info: kalendern överst. Veckoraden med prickar; tryck på en dag = bara den dagen; tryck på månaden = hela månaden
// med veckonummer; pilarna byter månad.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

import Info from './Info';

const M = 'm', J = 'j';
const bas = { ansvarig_id: null, skapad_av: J, skapad_at: '2026-12-01T06:00:00Z', klar_av: null, klar_at: null, sett: [] };
const RADER = [
  { ...bas, id: 'idag', typ: 'info', text: 'Oljan kommer efter lunch', dag: '2026-12-01' },
  { ...bas, id: 'fre', typ: 'info', text: 'Stefan slutar 14', dag: '2026-12-04' },
  { ...bas, id: 'jan', typ: 'info', text: 'Vida kommer kl 10', dag: '2027-01-15' },
];

let root: Root; let el: HTMLDivElement;
beforeEach(() => {
  (globalThis as any).fetch = vi.fn((url: string) => {
    const data = url === '/api/info'
      ? { ok: true, jagId: M, idag: '2026-12-01', personer: [{ id: J, namn: 'Joacim' }, { id: M, namn: 'Martin' }], rader: RADER, nya: [] }
      : { ok: true, utskick: [], antal: { alla: 0, skordare: 0, skotare: 0 } };
    return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(data) } as Response);
  });
  el = document.createElement('div'); document.body.appendChild(el); root = createRoot(el);
});
afterEach(() => { act(() => root.unmount()); el.remove(); });

const vanta = () => act(async () => { await new Promise(r => setTimeout(r, 0)); });
const dag = (d: string) => el.querySelector(`[data-kal-dag="${d}"]`) as HTMLButtonElement;
const rader = () => [...el.querySelectorAll('[data-info-rad]')].map(r => r.getAttribute('data-info-rad'));

describe('Info › kalendern', () => {
  it('veckoraden: idag markerad, prick på fredag, passerad dag går inte att trycka', async () => {
    act(() => root.render(<Info />)); await vanta();
    expect(el.querySelector('[data-testid="kal-manad"]')!.textContent).toContain('December 2026 · vecka 49');
    expect(dag('2026-12-01').getAttribute('data-idag')).not.toBeNull();
    expect(dag('2026-12-04').querySelector('[data-prick]')).not.toBeNull();
    expect(dag('2026-12-03').querySelector('[data-prick]')).toBeNull();
    expect(dag('2026-11-30').disabled).toBe(true);
    expect(rader()).toEqual(['idag', 'fre', 'jan']);
    expect(el.querySelector('[data-info-rad="jan"] [data-info-datum]')?.textContent).toBe('fre 15 jan');
  });

  it('tryck på en dag visar bara den dagen, tryck igen eller Visa allt visar allt', async () => {
    act(() => root.render(<Info />)); await vanta();
    act(() => dag('2026-12-04').click());
    expect(rader()).toEqual(['fre']);
    act(() => dag('2026-12-04').click());
    expect(rader()).toEqual(['idag', 'fre', 'jan']);
    act(() => dag('2026-12-03').click());
    expect(el.querySelector('[data-testid="info-tom-dag"]')).not.toBeNull();
    act(() => (el.querySelector('[data-testid="info-visa-allt"]') as HTMLButtonElement).click());
    expect(rader()).toEqual(['idag', 'fre', 'jan']);
  });

  it('månaden fälls ut med veckonummer och pilarna går till januari', async () => {
    act(() => root.render(<Info />)); await vanta();
    act(() => (el.querySelector('[data-testid="kal-manad"]') as HTMLButtonElement).click());
    expect([...el.querySelectorAll('[data-kal-vecka]')].map(v => v.getAttribute('data-kal-vecka'))).toEqual(['49', '50', '51', '52', '53']);
    act(() => (el.querySelector('[data-testid="kal-efter"]') as HTMLButtonElement).click());
    expect(el.querySelector('[data-testid="kal-manad"]')!.textContent).toContain('Januari 2027');
    expect(dag('2027-01-15').querySelector('[data-prick]')).not.toBeNull();
    act(() => dag('2027-01-15').click());
    expect(rader()).toEqual(['jan']);
    act(() => (el.querySelector('[data-testid="kal-manad"]') as HTMLButtonElement).click());
    expect(el.querySelector('[data-testid="kal-manad"]')!.textContent).toContain('vecka 2');
  });
});

describe('Info › skriv på vald dag', () => {
  it('väljer man fredag börjar arket på fredag', async () => {
    act(() => root.render(<Info />)); await vanta();
    act(() => dag('2026-12-04').click());
    act(() => (el.querySelector('[data-testid="info-skriv"]') as HTMLButtonElement).click());
    const falt = document.querySelector('input[name="dag"]') as HTMLInputElement;
    expect(falt?.value).toBe('2026-12-04');
  });
});
