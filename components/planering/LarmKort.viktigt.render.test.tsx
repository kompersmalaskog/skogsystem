// @vitest-environment jsdom
// VIKTIGT I LARMET (2026-12-04) — samma sak överallt: i stora kartans kort, i raden "+ Namn", i minifönstrets rad och i dess uppfällda kort.
// Viktigt-raden står ÖVERST och tydligt, sedan den vanliga kommentaren; knappen heter "Uppfattat" överallt.
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { describe, expect, it, afterEach } from 'vitest';
import { LarmKortVy, SettRad } from './LarmKort';
import { SettKnapp } from './InstruktionKort';
import { MiniLarm } from '../minikarta/MiniDelar';
import type { LarmKort, LarmNasta } from '@/lib/larm/larm';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let rot: Root | null = null;
let ruta: HTMLElement | null = null;
afterEach(() => { act(() => { rot?.unmount(); }); ruta?.remove(); rot = null; ruta = null; });
const montera = async (el: React.ReactElement) => { ruta = document.createElement('div'); document.body.appendChild(ruta); rot = createRoot(ruta); await act(async () => { rot!.render(el); }); };
const q = (id: string) => ruta!.querySelector<HTMLElement>(`[data-testid="${id}"]`);

const VIKTIGT = 'Kör inte in i hänsynsområdet';
const kort = (p: Partial<LarmKort> = {}): LarmKort => ({
  id: 'h', kalla: 'yta', typ: 'protected', grupp: 'natur', farg: '#30D158', namn: 'Hänsyn 7', text: null, kommentar: 'Daniel: Blött i kanten', kommentarer: ['Daniel: Blött i kanten'],
  viktigt: VIKTIGT, avstandM: null, bearing: null, pulserar: false, forbjuden: true, okvitterad: true, ...p,
} as unknown as LarmKort);

describe('Viktigt i stora kartans larmkort', () => {
  it('Viktigt-raden står ÖVERST i kortet, före namnet och före den vanliga kommentaren, med varningsikon', async () => {
    await montera(<LarmKortVy kort={kort()} riktning={null} top="0px" />);
    const v = q('larm-viktigt')!;
    expect(v.textContent).toContain(VIKTIGT);
    expect(v.querySelector('[data-testid="viktigt-ikon"]')).not.toBeNull();
    const k = q('larm-kort')!;
    expect(k.firstElementChild).toBe(v);                                             // allra först
    expect(k.textContent!.indexOf(VIKTIGT)).toBeLessThan(k.textContent!.indexOf('Blött i kanten'));
    expect(k.textContent).toContain('Hänsyn 7');
  });
  it('utan Viktigt: ingen Viktigt-ruta (kortet är som förut)', async () => {
    await montera(<LarmKortVy kort={kort({ viktigt: null })} riktning={null} top="0px" />);
    expect(q('larm-viktigt')).toBeNull();
  });
  it('raden "+ Namn" bär Viktigt-texten i stället för kommentaren när den finns', async () => {
    const nasta = { id: 'n', namn: 'Varning', grupp: 'fara', farg: '#FF453A', avstandM: 18, text: 'Hängande trädtopp', viktigt: 'Stäng grinden' } as unknown as LarmNasta;
    await montera(<LarmKortVy kort={kort({ viktigt: null })} riktning={null} top="0px" fler={[nasta]} />);
    expect(q('larm-fler-viktigt')!.textContent).toContain('Stäng grinden');
    expect(q('larm-fler-namn')!.textContent).not.toContain('Hängande trädtopp');
  });
});

describe('Viktigt i minifönstrets larm', () => {
  const rita = (k: LarmKort) => montera(<MiniLarm kort={k} fler={[]} riktning="rakt fram" roll="skordare" kanSett onSett={() => {}} onVisaMalbild={() => {}} />);
  it('raden visar Viktigt-texten (orange, fet) i stället för kommentarens första mening', async () => {
    await rita(kort());
    expect(q('mini-larm-viktigt')!.textContent).toBe(VIKTIGT);
    expect(q('mini-larm-kommentar')).toBeNull();
  });
  it('utan Viktigt: kommentaren som förut', async () => {
    await rita(kort({ viktigt: null }));
    expect(q('mini-larm-viktigt')).toBeNull(); expect(q('mini-larm-kommentar')!.textContent).toContain('Blött i kanten');
  });
  it('det uppfällda kortet är SAMMA kort som i stora kartan: Viktigt överst, sedan kommentaren', async () => {
    await rita(kort());
    await act(async () => { q('mini-larm-rad')!.click(); });
    const v = q('larm-viktigt')!;
    expect(v.textContent).toContain(VIKTIGT);
    expect(q('larm-kort')!.firstElementChild).toBe(v);
    expect(q('larm-kommentar')!.textContent).toContain('Blött i kanten');
  });
});

describe('Samma Viktigt-rad i båda kartorna', () => {
  it('stora kartan och minikartans kort visar exakt samma Viktigt-text', async () => {
    await montera(<LarmKortVy kort={kort()} riktning={null} top="0px" />);
    const stor = q('larm-viktigt')!.textContent;
    act(() => { rot!.unmount(); }); ruta!.remove();
    await montera(<MiniLarm kort={kort()} fler={[]} riktning={null} roll={null} kanSett onSett={() => {}} onVisaMalbild={() => {}} />);
    await act(async () => { q('mini-larm-rad')!.click(); });
    expect(q('larm-viktigt')!.textContent).toBe(stor);
  });
});

describe('Uppfattat (förut Sett)', () => {
  it('stora kartans knapp: "Uppfattat", minst 56 px hög och 168 px bred, aria-label följer med', async () => {
    await montera(<SettRad namn="Hänsyn 7" farg="#30D158" smal onSett={() => {}} />);
    const k = q('larm-sett')!;
    expect(k.textContent).toContain('Uppfattat'); expect(k.textContent).not.toMatch(/\bSett\b/);
    expect(parseInt(k.style.minHeight, 10)).toBeGreaterThanOrEqual(56); expect(parseInt(k.style.minWidth, 10)).toBeGreaterThanOrEqual(168);
    expect(k.getAttribute('aria-label')).toBe('Uppfattat Hänsyn 7');
  });
  it('minifönstrets knapp heter också "Uppfattat"', async () => {
    await montera(<MiniLarm kort={kort()} fler={[]} riktning={null} roll={null} kanSett onSett={() => {}} onVisaMalbild={() => {}} />);
    expect(q('mini-larm-sett')!.textContent).toContain('Uppfattat');
    expect(q('mini-larm-sett')!.getAttribute('aria-label')).toBe('Uppfattat Hänsyn 7');
  });
  it('instruktionskortets och listans knapp (SettKnapp) heter "Uppfattat" och har larmets knappstil: samma höjd, form, färg, typsnitt och ikon', async () => {
    await montera(<><SettRad namn="Hänsyn 7" farg="#30D158" smal onSett={() => {}} /><SettKnapp onSett={() => {}} /></>);
    const larm = q('larm-sett')!; const inst = q('instruktion-sett')!;
    expect(inst.textContent).toContain('Uppfattat'); expect(inst.textContent).not.toMatch(/\bSett\b/);
    for (const k of ['minHeight', 'borderRadius', 'background', 'color', 'fontSize', 'fontWeight', 'gap', 'padding'] as const) expect(inst.style[k], k).toBe(larm.style[k]);
    expect(inst.querySelector('.material-symbols-outlined')!.getAttribute('style')).toBe(larm.querySelector('.material-symbols-outlined')!.getAttribute('style'));
  });
});
