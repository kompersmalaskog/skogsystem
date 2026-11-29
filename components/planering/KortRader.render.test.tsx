// @vitest-environment jsdom
// Trakt-kortets textrader (RAÄ-lämningen på Brokamåla 1:5): beskrivningen kort med "Visa mer", resten av fälten, och länken till RAÄ:s sida. Tryckytor 44 px.
import { describe, it, expect, beforeEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import KortRader from './KortRader';
import fixtur from '../../lib/__fixtures__/brokamala_raa_2026-11-29.json';
import { byggTraktKort } from '../../lib/traktGeometri';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const t = (id: string) => document.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
const klick = (el: Element | null) => act(() => { (el as HTMLElement).click(); });
const kvarn = byggTraktKort((fixtur as any).features.find((f: any) => f.geometry.type === 'LineString').properties);
function visa(onLank: (u: string) => void = () => {}) {
  const cont = document.createElement('div'); document.body.appendChild(cont);
  act(() => { createRoot(cont).render(<KortRader rader={kvarn.rader} lank={kvarn.lank} onLank={onLank} />); });
}
beforeEach(() => { document.body.innerHTML = ''; });

describe('RAÄ-kortets rader ur kvarnrännan', () => {
  it('fem rader i ordning med sina etiketter, och beskrivningen visas kort med "…" och "Visa mer"', () => {
    visa();
    const rader = Array.from(document.querySelectorAll('[data-testid="kort-rad"]'));
    expect(rader.map((r) => r.firstElementChild!.textContent)).toEqual(['Beskrivning', 'Orientering', 'Terräng', 'Skadestatus', 'Antikvarisk bedömning']);
    expect(rader[3].textContent).toContain('Åverkan');
    expect(rader[0].textContent).toMatch(/…/);
    expect(rader[0].textContent).not.toContain('Kvarnränna, 40 m l');   // resten ligger bakom Visa mer
    expect(t('kort-visa-mer')!.textContent).toBe('Visa mer');
  });
  it('Visa mer fäller ut hela beskrivningen, Visa mindre fäller in igen', () => {
    visa();
    klick(t('kort-visa-mer'));
    const bes = document.querySelector('[data-testid="kort-rad"]')!;
    expect(bes.textContent).toContain('Kvarnränna, 40 m l');
    expect(bes.textContent).not.toContain('…');
    expect(t('kort-visa-mer')!.textContent).toBe('Visa mindre');
    klick(t('kort-visa-mer'));
    expect(document.querySelector('[data-testid="kort-rad"]')!.textContent).not.toContain('Kvarnränna, 40 m l');
  });
  it('länken till RAÄ öppnas via onLank (aldrig som en vanlig navigering) och har 44 px träffyta; Visa mer likaså', () => {
    const oppnade: string[] = [];
    visa((u) => oppnade.push(u));
    const lank = t('kort-lank') as HTMLAnchorElement;
    expect(lank.textContent).toContain('Öppna hos RAÄ');
    expect(lank.href).toBe('https://pub.raa.se/visa/objekt/lamning/75a382f6-8278-48b3-9550-20ab0017a243');
    expect(lank.getAttribute('rel')).toContain('noopener');
    klick(lank);
    expect(oppnade).toEqual(['https://pub.raa.se/visa/objekt/lamning/75a382f6-8278-48b3-9550-20ab0017a243']);
    expect(lank.style.minHeight).toBe('44px');
    expect(t('kort-visa-mer')!.style.minHeight).toBe('44px');
  });
  it('utan rader och utan länk ritas ingenting', () => {
    const cont = document.createElement('div'); document.body.appendChild(cont);
    act(() => { createRoot(cont).render(<KortRader rader={[]} lank={null} onLank={() => {}} />); });
    expect(cont.innerHTML).toBe('');
  });
});
