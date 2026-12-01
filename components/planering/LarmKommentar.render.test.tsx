// @vitest-environment jsdom
// Larmkortet visar kommentaren överst (före målbilden), den senaste; "fler kommentarer" trycks fram. Gäller stora kartan och minifönstret (samma komponent).
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { describe, expect, it, afterEach } from 'vitest';
import { LarmKortVy, LarmKortInre, LarmKommentar, forstaMening } from './LarmKort';
import type { LarmKort } from '@/lib/larm/larm';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let rot: Root | null = null;
let ruta: HTMLElement | null = null;
afterEach(() => { act(() => { rot?.unmount(); }); ruta?.remove(); rot = null; ruta = null; });
const montera = (el: React.ReactElement) => { ruta = document.createElement('div'); document.body.appendChild(ruta); rot = createRoot(ruta); act(() => { rot!.render(el); }); };
const q = (id: string) => ruta!.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const qa = (id: string) => Array.from(ruta!.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`));

const kort = (p: Partial<LarmKort> = {}): LarmKort => ({
  id: '1', kalla: 'yta', typ: 'protected', grupp: 'natur', farg: '#30D158', namn: 'Hänsyn 3', text: 'Du är inne i ytan, kör inte här', kommentar: null, kommentarer: [], avstandM: null, bearing: null, pulserar: false, forbjuden: true, okvitterad: true, ...p,
});

describe('LarmKortVy — kommentaren', () => {
  it('en yta med kommentar visar den överst, och "Du är inne i ytan" står kvar', () => {
    montera(<LarmKortVy kort={kort({ kommentar: 'Martin: Kör inte i hänsynsytan', kommentarer: ['Martin: Kör inte i hänsynsytan'] })} riktning={null} top="0px" />);
    expect(q('larm-kommentar')!.textContent).toBe('Martin: Kör inte i hänsynsytan');
    expect(q('larm-kort')!.textContent).toContain('Du är inne i ytan');
  });
  it('kommentaren står FÖRE målbilden', () => {
    montera(<LarmKortVy kort={kort({ kalla: 'symbol', typ: 'culturemonument', grupp: 'kultur', namn: 'Kulturlämning', text: 'Se upp', kommentar: 'Se upp', kommentarer: ['Se upp'], avstandM: 20 })} riktning={null} top="0px" onVisaMalbild={() => {}} />);
    const block = q('larm-kommentar-block')!;
    const bild = q('larm-malbild')!;
    expect(bild).not.toBeNull();
    expect(block.compareDocumentPosition(bild) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
  it('en symbol: kommentaren står inte också som underrad (rutan är kommentaren)', () => {
    montera(<LarmKortVy kort={kort({ kalla: 'symbol', typ: 'warning', grupp: 'fara', namn: 'Varning', text: 'Martin: Brunn', kommentar: 'Martin: Brunn', kommentarer: ['Martin: Brunn'], avstandM: 8 })} riktning="rakt fram" top="0px" />);
    expect(qa('larm-kommentar')).toHaveLength(1);
    expect(q('larm-kort')!.textContent).toContain('rakt fram');
    expect(q('larm-kort')!.textContent!.match(/Brunn/g)).toHaveLength(1);
  });
  it('ingen kommentar: ingen ruta', () => {
    montera(<LarmKortVy kort={kort()} riktning={null} top="0px" />);
    expect(q('larm-kommentar-block')).toBeNull();
  });
  it('flera kommentarer: den senaste visas, "N fler kommentarer" trycker fram resten (och Dölj)', () => {
    montera(<LarmKommentar kommentarer={['Ny', 'Äldre', 'Äldst']} />);
    expect(q('larm-kommentar')!.textContent).toBe('Ny');
    expect(qa('larm-kommentar-aldre')).toHaveLength(0);
    expect(q('larm-fler-kommentarer')!.textContent).toBe('2 fler kommentarer ›');
    act(() => { q('larm-fler-kommentarer')!.click(); });
    expect(qa('larm-kommentar-aldre').map((e) => e.textContent)).toEqual(['Äldre', 'Äldst']);
    expect(q('larm-fler-kommentarer')!.textContent).toBe('Dölj äldre kommentarer');
    act(() => { q('larm-fler-kommentarer')!.click(); });
    expect(qa('larm-kommentar-aldre')).toHaveLength(0);
  });
  it('en äldre kommentar: "1 fler kommentar"; ingen knapp när det bara finns en', () => {
    montera(<LarmKommentar kommentarer={['Ny', 'Äldre']} />);
    expect(q('larm-fler-kommentarer')!.textContent).toBe('1 fler kommentar ›');
    act(() => { rot!.render(<LarmKommentar kommentarer={['Ny']} />); });
    expect(q('larm-fler-kommentarer')).toBeNull();
  });
  it('träffytan för "fler kommentarer" är minst 44 px', () => {
    montera(<LarmKommentar kommentarer={['Ny', 'Äldre']} />);
    expect(q('larm-fler-kommentarer')!.style.minHeight).toBe('44px');
  });
  it('minifönstret (fullKommentar): hela texten direkt, ingen radbegränsning', () => {
    montera(<LarmKortInre kort={kort({ kommentar: 'x'.repeat(300), kommentarer: ['x'.repeat(300)] })} riktning={null} fullKommentar utanPuls />);
    expect(q('larm-kommentar')!.style.overflow).toBe('');
  });
  it('utan fullKommentar är kommentaren begränsad till tre rader (tryck fäller ut)', () => {
    montera(<LarmKortInre kort={kort({ kommentar: 'x'.repeat(300), kommentarer: ['x'.repeat(300)] })} riktning={null} />);
    const e = q('larm-kommentar')!;
    expect(e.style.overflow).toBe('hidden');
    act(() => { e.click(); });
    expect(q('larm-kommentar')!.style.overflow).toBe('');
  });
});

describe('forstaMening', () => {
  it('första meningen, på en rad', () => {
    expect(forstaMening('Martin: Se upp för brunnen! Den ligger dold.')).toBe('Martin: Se upp för brunnen!');
    expect(forstaMening('Kör inte här.\nVidare text')).toBe('Kör inte här.');
  });
  it('ingen punkt: hela texten; lång text kortas med …; tom ger tomt', () => {
    expect(forstaMening('Brant här')).toBe('Brant här');
    expect(forstaMening('a'.repeat(200), 20)).toBe('a'.repeat(19) + '…');
    expect(forstaMening(null)).toBe('');
    expect(forstaMening('  ')).toBe('');
  });
  it('en punkt mitt i ett tal räknas inte som meningsslut (3.5 m)', () => {
    expect(forstaMening('Ligger 3.5 m från vägen. Stopp.')).toBe('Ligger 3.5 m från vägen.');
  });
});
