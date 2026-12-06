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
    const container = rendera(<GrotSida lista={lista} idag={IDAG} hoger={() => null} onOppna={onOppna} onPdf={onPdf} onStang={() => {}} />);
    const text = container.textContent ?? '';
    expect(container.querySelector('[data-gs-svar]')!.textContent).toContain('2 trakter · 800 m³ skördat · 1 försenad');
    expect(text).toContain('Markägaren vill ha det bort');
    expect(text).toContain('När det passar · äldst först');
    expect(text).toContain('senast 1 nov · försenad');
    act(() => (container.querySelector('[data-gs-rad="1"]') as HTMLElement).click());
    expect(onOppna).toHaveBeenCalledWith(expect.objectContaining({ id: '1' }));
    act(() => (container.querySelector('[data-gs-pdf]') as HTMLElement).click());
    expect(onPdf).toHaveBeenCalled();
  });
});
