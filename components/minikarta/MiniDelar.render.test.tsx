// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { MiniRad, MiniVarning, MiniViktigt, MiniStorVy, MiniIngenPosition } from './MiniDelar';
import { VARN_FARG } from '@/lib/minikarta/varning';

let rot: ReturnType<typeof createRoot> | null = null;
let el: HTMLDivElement | null = null;
beforeEach(() => { (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true; el = document.createElement('div'); document.body.appendChild(el); });
afterEach(() => { act(() => { rot?.unmount(); }); el?.remove(); rot = null; el = null; });
const montera = async (n: React.ReactNode) => { rot = createRoot(el!); await act(async () => { rot!.render(<>{n}</>); }); };
const q = (id: string) => document.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;

const vy = (antal: number, krav: number | null, status: any = 'ok', nu?: number) => ({ antal, krav, status, nu });

describe('MiniRad — det enda som inte är karta', () => {
  it('visar bara de två räknarna (3/8 · 8/26), inget objektnamn och inget annat', async () => {
    await montera(<MiniRad hogstubbar={vy(3, 8)} evighetstrad={vy(8, 26)} ikonHogstubbe={<i />} ikonEvighetstrad={<i />} onHogstubbe={() => {}} onEvighetstrad={() => {}} angra={null} />);
    expect(q('mini-hogstubbe')!.textContent).toContain('3/8');
    expect(q('mini-evighetstrad')!.textContent).toContain('8/26');
    expect(q('mini-rad')!.querySelectorAll('button')).toHaveLength(2);
  });
  it('tryck på ikonen sätter ut en (rätt callback), och träffytorna är minst 44 px', async () => {
    const rader: string[] = [];
    await montera(<MiniRad hogstubbar={vy(0, null)} evighetstrad={vy(0, null)} ikonHogstubbe={<i />} ikonEvighetstrad={<i />} onHogstubbe={() => rader.push('h')} onEvighetstrad={() => rader.push('e')} angra={null} />);
    await act(async () => { q('mini-hogstubbe')!.click(); q('mini-evighetstrad')!.click(); });
    expect(rader).toEqual(['h', 'e']);
    expect(q('mini-hogstubbe')!.style.height).toBe('48px');
  });
  it('orange när något borde stå fler ("· 2 nu"), grön ✓ när det är uppfyllt', async () => {
    await montera(<MiniRad hogstubbar={vy(1, 8, 'efter', 2)} evighetstrad={vy(26, 26, 'uppfyllt')} ikonHogstubbe={<i />} ikonEvighetstrad={<i />} onHogstubbe={() => {}} onEvighetstrad={() => {}} angra={null} />);
    expect(q('mini-hogstubbe')!.textContent).toContain('2 nu');
    expect(q('mini-evighetstrad')!.textContent).toContain('✓');
  });
  it('kvittot visar texten och Ångra (bara när det går att ångra)', async () => {
    const rader: string[] = [];
    await montera(<MiniRad hogstubbar={vy(1, 8)} evighetstrad={vy(0, 26)} ikonHogstubbe={<i />} ikonEvighetstrad={<i />} onHogstubbe={() => {}} onEvighetstrad={() => {}} angra={{ text: 'Högstubbe satt', ton: 'ok', onAngra: () => rader.push('angra') }} />);
    expect(q('mini-kvitto')!.textContent).toContain('Högstubbe satt');
    await act(async () => { q('mini-angra')!.click(); });
    expect(rader).toEqual(['angra']);
    act(() => { rot?.unmount(); }); rot = null;
    await montera(<MiniRad hogstubbar={vy(0, 8)} evighetstrad={vy(0, 26)} ikonHogstubbe={<i />} ikonEvighetstrad={<i />} onHogstubbe={() => {}} onEvighetstrad={() => {}} angra={{ text: 'Ingen position än', ton: 'fel' }} />);
    expect(q('mini-angra')).toBeNull();
  });
});

describe('MiniVarning — kanten, inget ljud, ingen ruta', () => {
  it('ritar inget utan händelse', async () => {
    await montera(<MiniVarning handelse={null} nyckel={0} onSlut={() => {}} />);
    expect(document.querySelector('[data-mini-varning]')).toBeNull();
  });
  it('färgen följer vad det är; tydligare nivå har tjockare kant; täcker aldrig kartan för tryck', async () => {
    await montera(<MiniVarning handelse={{ id: 'a', typ: 'fara', niva: 2, farg: VARN_FARG.fara, text: null }} nyckel={1} onSlut={() => {}} />);
    const e = document.querySelector('[data-mini-varning]') as HTMLElement;
    expect(e.getAttribute('data-niva')).toBe('2');
    expect(e.style.pointerEvents).toBe('none');
    expect(e.getAttribute('aria-hidden')).toBe('true');
    expect(parseInt(e.style.border)).toBeGreaterThan(5);
    act(() => { rot?.unmount(); }); rot = null;
    await montera(<MiniVarning handelse={{ id: 'a', typ: 'grans', niva: 1, farg: VARN_FARG.grans, text: null }} nyckel={2} onSlut={() => {}} />);
    expect(parseInt((document.querySelector('[data-mini-varning]') as HTMLElement).style.border)).toBeLessThan(5);
  });
  it('tar bort sig själv när animationen är klar (ingen timer)', async () => {
    const slut = vi.fn();
    await montera(<MiniVarning handelse={{ id: 'a', typ: 'kultur', niva: 1, farg: VARN_FARG.kultur, text: null }} nyckel={3} onSlut={slut} />);
    const e = document.querySelector('[data-mini-varning]') as HTMLElement;
    await act(async () => { for (const n of ['animationend', 'webkitAnimationEnd']) e.dispatchEvent(new Event(n, { bubbles: true })); });
    expect(slut).toHaveBeenCalled();
  });
});

describe('MiniViktigt', () => {
  it('orange rad med texten, utan knappar; inget utan text', async () => {
    await montera(<MiniViktigt text="Rotvälta – kör inte här" nyckel={1} />);
    expect(q('mini-viktigt')!.textContent).toBe('Rotvälta – kör inte här');
    expect(q('mini-viktigt')!.querySelectorAll('button')).toHaveLength(0);
    act(() => { rot?.unmount(); }); rot = null;
    await montera(<MiniViktigt text={null} nyckel={2} />);
    expect(q('mini-viktigt')).toBeNull();
  });
});

describe('MiniStorVy — stora vyn medan kartan ligger i minifönstret', () => {
  it('lugnt besked och EN knapp som tar tillbaka kartan; träffytan minst 44 px', async () => {
    let n = 0;
    await montera(<MiniStorVy onTillbaka={() => { n++; }} />);
    expect(q('mini-stor-vy')!.textContent).toContain('Kartan visas i minifönstret');
    const knapp = q('mini-ta-tillbaka')!;
    expect(knapp.textContent).toBe('Ta tillbaka kartan');
    expect(q('mini-stor-vy')!.querySelectorAll('button')).toHaveLength(1);
    expect(parseInt(knapp.style.minHeight, 10)).toBeGreaterThanOrEqual(44);
    await act(async () => { knapp.click(); });
    expect(n).toBe(1);
  });
});

describe('MiniIngenPosition', () => {
  it('diskret rad, ingen knapp, tar inga tryck', async () => {
    await montera(<MiniIngenPosition />);
    expect(q('mini-ingen-position')!.textContent).toBe('Ingen position');
    expect(q('mini-ingen-position')!.style.pointerEvents).toBe('none');
    expect(q('mini-ingen-position')!.querySelectorAll('button')).toHaveLength(0);
  });
});
