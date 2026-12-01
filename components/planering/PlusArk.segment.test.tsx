// @vitest-environment jsdom
// Lager-radens val av få (typ 'segment'): Tunn · Mellan · Bred och Följ riktning · Norr uppåt (maskinläget, 2026-12-01). Ett tryck = ett val, ingen sparknapp,
// den valda är markerad, att trycka på den redan valda gör inget, alla knappar ≥ 44 px (TRAFFYTA.min), och övriga lagerrader är oförändrade.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { PlusArk, type LagerGrupp } from './PlusArk';
import { sattBredd } from './PlusRad.testhjalp';
import { TRAFFYTA } from '@/lib/design/tokens';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

function Prov({ logg }: { logg: string[] }) {
  const [skordare, setSkordare] = useState('mellan');
  const [lage, setLage] = useState('folj');
  const lager: LagerGrupp[] = [
    { id: 'produktionsdata', rubrik: 'Produktionsdata', rader: [
      { id: 'mittSpar', namn: 'Mitt spår', typ: 'vaxel', pa: true, onTryck: () => logg.push('mittSpar') },
      { id: 'spar-tjocklek-skordare', namn: 'Skördarens spår: tjocklek', typ: 'segment', onTryck: () => {},
        segment: { varde: skordare, alternativ: [{ id: 'tunn', namn: 'Tunn' }, { id: 'mellan', namn: 'Mellan' }, { id: 'bred', namn: 'Bred' }], onVal: (id) => { logg.push(`tj:${id}`); setSkordare(id); } } },
    ] },
    { id: 'kartan-riktning', rubrik: 'Kartan', rader: [
      { id: 'kartan-riktning', namn: 'Riktning', typ: 'segment', onTryck: () => {},
        segment: { varde: lage, alternativ: [{ id: 'folj', namn: 'Följ riktning' }, { id: 'norr', namn: 'Norr uppåt' }], onVal: (id) => { logg.push(`lage:${id}`); setLage(id); } } },
    ] },
  ];
  return <PlusArk data={{ symboler: [], rita: [], lager }} flik="lager" onFlik={() => {}} bred={false} lage="ark" oppen dockNu={[]} onPost={() => {}} onSparaDocka={() => {}} onAterstall={() => {}} onStang={() => {}} />;
}

let rot: ReturnType<typeof createRoot> | null = null; let div: HTMLElement | null = null;
afterEach(() => { if (rot) act(() => rot!.unmount()); div?.remove(); rot = null; div = null; vi.useRealTimers(); });
function montera(logg: string[]) { sattBredd(390); div = document.createElement('div'); document.body.appendChild(div); rot = createRoot(div); act(() => { rot!.render(<Prov logg={logg} />); }); return div; }
const q = (id: string) => div!.querySelector<HTMLElement>(`[data-testid="${id}"]`);

describe('Lager: val av få på raden', () => {
  it('visar alla alternativ, den valda markerad, och ett tryck byter val utan sparknapp', () => {
    const logg: string[] = []; montera(logg);
    const tunn = q('plus-segment-produktionsdata-spar-tjocklek-skordare-tunn')!, mellan = q('plus-segment-produktionsdata-spar-tjocklek-skordare-mellan')!, bred = q('plus-segment-produktionsdata-spar-tjocklek-skordare-bred')!;
    expect([tunn, mellan, bred].every(Boolean)).toBe(true);
    expect(mellan.getAttribute('aria-checked')).toBe('true');
    expect(tunn.getAttribute('aria-checked')).toBe('false');
    act(() => { bred.click(); });
    expect(logg).toEqual(['tj:bred']);
    expect(q('plus-segment-produktionsdata-spar-tjocklek-skordare-bred')!.getAttribute('aria-checked')).toBe('true');
    expect(q('plus-segment-produktionsdata-spar-tjocklek-skordare-mellan')!.getAttribute('aria-checked')).toBe('false');
    expect(div!.textContent).not.toMatch(/Spara/);
  });
  it('att trycka på den redan valda gör ingenting', () => {
    const logg: string[] = []; montera(logg);
    act(() => { q('plus-segment-produktionsdata-spar-tjocklek-skordare-mellan')!.click(); });
    expect(logg).toEqual([]);
  });
  it('kartans riktning: två val, Följ riktning förvalt', () => {
    const logg: string[] = []; montera(logg);
    expect(q('plus-segment-kartan-riktning-kartan-riktning-folj')!.getAttribute('aria-checked')).toBe('true');
    act(() => { q('plus-segment-kartan-riktning-kartan-riktning-norr')!.click(); });
    expect(logg).toEqual(['lage:norr']);
    expect(q('plus-segment-kartan-riktning-kartan-riktning-norr')!.getAttribute('aria-checked')).toBe('true');
  });
  it('alla knappar är minst 44 px höga (träffytan) och övriga rader funkar som förut', () => {
    const logg: string[] = []; montera(logg);
    for (const b of Array.from(div!.querySelectorAll<HTMLElement>('[role="radio"]'))) expect(parseInt(b.style.minHeight, 10)).toBeGreaterThanOrEqual(TRAFFYTA.min);
    act(() => { q('plus-lager-produktionsdata-mittSpar')!.click(); });
    expect(logg).toEqual(['mittSpar']);
  });
});
