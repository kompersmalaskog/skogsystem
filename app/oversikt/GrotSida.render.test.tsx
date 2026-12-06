// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import React from 'react';
import { GrotSida } from './GrotSida';
import { byggGrotLista, type GrotDim } from '@/lib/grotvy/lista';

const IDAG = '2026-12-06';
const dim = (id: string, over: Partial<GrotDim> = {}): GrotDim => ({
  objekt_id: id, object_name: `Trakt ${id}`, vo_nummer: id, areal_ha: 4, latitude: 56.5, longitude: 14.7, huvudtyp: 'Slutavverkning',
  atgard: 'Slutavverkning', grot_anpassad: true, grot_hamtad: null, grot_senast: null, exkludera: false, risskotning: false,
  skordning_avslutad: '2026-10-01', skotning_avslutad: null, ...over,
});
const lista = byggGrotLista({
  dim: [dim('1', { grot_senast: '2026-11-01' }), dim('2')], risjobb: [], kopplingar: [], objekt: [],
  prod: [{ objekt_id: '1', volym_m3sub: 500, sista_datum: '2026-10-01' }, { objekt_id: '2', volym_m3sub: 300, sista_datum: '2026-09-01' }],
}, { idag: IDAG });

let root: Root | null = null; let el: HTMLDivElement | null = null;
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = null; el = null; });
function rendera(node: React.ReactElement) { el = document.createElement('div'); document.body.appendChild(el); root = createRoot(el); act(() => root!.render(node)); return el; }

describe('GROT som digitalt A4', () => {
  it('samma svar, grupper och rader som papperet; tryck öppnar trakten, knappen ger PDF', () => {
    const onOppna = vi.fn(), onPdf = vi.fn();
    const container = rendera(<GrotSida lista={lista} idag={IDAG} onOppna={onOppna} onPdf={onPdf} onStang={() => {}} />);
    const text = container.textContent ?? '';
    expect(container.querySelector('[data-gs-tal]')!.textContent).toBe('ca 290 m³');
    expect(container.querySelector('[data-gs-svar]')!.textContent).toContain('Ris kvar att skota');
    expect(container.querySelector('[data-gs-svar]')!.textContent).toContain('2 trakter · 1 försenad');
    expect(text).not.toContain('skördat');
    expect(text).not.toContain('Volymen är');
    expect(text).toContain('Markägaren vill ha det bort');
    expect(text).toContain('När det passar · äldst först');
    expect(text).toContain('senast 1 nov · försenad');
    expect(text).toContain('ca 180 m³');
    // EN rad under namnet per trakt.
    expect(container.querySelectorAll('[data-gs-rad="1"] [data-gs-under]').length).toBe(1);
    expect(container.querySelector('[data-gs-rad="2"] [data-gs-under]')!.textContent).toBe('avverkat 1 sep');
    act(() => (container.querySelector('[data-gs-rad="1"]') as HTMLElement).click());
    expect(onOppna).toHaveBeenCalledWith(expect.objectContaining({ id: '1' }));
    act(() => (container.querySelector('[data-gs-pdf]') as HTMLElement).click());
    expect(onPdf).toHaveBeenCalled();
  });
});

describe('tom lista', () => {
  it('säger att inget ris ligger kvar och har ingen PDF-knapp', () => {
    const tom = byggGrotLista({ dim: [], risjobb: [], kopplingar: [], objekt: [], prod: [] }, { idag: IDAG });
    const c = rendera(<GrotSida lista={tom} idag={IDAG} onOppna={() => {}} onPdf={() => {}} onStang={() => {}} />);
    expect(c.textContent).toContain('Inget ris ligger kvar');
    expect(c.querySelector('[data-gs-pdf]')).toBeNull();
  });
});
