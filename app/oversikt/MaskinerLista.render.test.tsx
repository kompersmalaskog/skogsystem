// @vitest-environment jsdom
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MaskinerRad, MaskinKort } from './MaskinerLista';
import { maskinKort, maskinRader, sammanfattning, type MaskinIn } from './maskinLage';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const NU = new Date('2026-12-06T10:00:00Z');
const m = (p: Partial<MaskinIn>): MaskinIn => ({ id: 'h8', namn: 'H8E -26', typ: 'skordare', tidpunkt: '2026-12-06T09:40:00Z', harPosition: true, trakt: 'Bondeskog AU 2026', ...p });
const MASKINER = [m({}), m({ id: 'g', namn: 'Giant', trakt: 'Brokamåla 1:5 V-H -26' }), m({ id: '810', namn: '810E', typ: 'skotare', tidpunkt: '2026-11-26T09:00:00Z', trakt: 'Tröjemåla 1:115' })];

let rot: ReturnType<typeof createRoot> | null = null; let el: HTMLDivElement | null = null;
const rita = (n: React.ReactNode) => { el = document.createElement('div'); document.body.appendChild(el); rot = createRoot(el); act(() => rot!.render(n)); return el; };
afterEach(() => { act(() => rot?.unmount()); el?.remove(); rot = null; el = null; });

describe('MaskinerRad', () => {
  const rader = maskinRader(MASKINER, NU); const s = sammanfattning(rader);
  it('hopfälld: en rad, orange del för den som inte hörts av', () => {
    const c = rita(<MaskinerRad rader={rader} text={s.text} orange={s.orange} oppen={false} onOppna={() => {}} onStang={() => {}} onValj={() => {}} trakter={null} utanPlats={0} />);
    const rad = c.querySelector('[data-testid="maskiner-rad"]')!;
    expect(rad.textContent).toContain('Maskiner · 2 kör nu');
    expect(rad.textContent).toContain('1 har inte hörts av');
    expect(c.querySelector('[data-testid="maskiner-lista"]')).toBeNull();
  });
  it('ett tryck öppnar', () => {
    const onOppna = vi.fn();
    const c = rita(<MaskinerRad rader={rader} text={s.text} orange={s.orange} oppen={false} onOppna={onOppna} onStang={() => {}} onValj={() => {}} trakter={null} utanPlats={0} />);
    const rad = c.querySelector('[data-testid="maskiner-rad"]')!;
    act(() => { rad.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientY: 500 } as any)); rad.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientY: 502 } as any)); });
    expect(onOppna).toHaveBeenCalledTimes(1);
  });
  it('öppen: en rad per maskin, Trakter sist, tryck väljer maskinen', () => {
    const onValj = vi.fn(); const onTrakter = vi.fn();
    const c = rita(<MaskinerRad rader={rader} text={s.text} orange={s.orange} oppen onOppna={() => {}} onStang={() => {}} onValj={onValj} trakter={{ antal: 12, onOppna: onTrakter }} utanPlats={0} />);
    const r = Array.from(c.querySelectorAll('[data-testid="maskiner-lista-rad"]'));
    expect(r.map((x) => x.textContent)).toEqual(['GiantBrokamåla 1:5 V-H · nu›', 'H8E -26Bondeskog · nu›', '810EIngen kontakt sedan 26 nov›']);
    act(() => (r[2] as HTMLButtonElement).click());
    expect(onValj).toHaveBeenCalledWith('810');
    expect(c.querySelector('[data-testid="maskiner-lista-trakter"]')!.textContent).toContain('Trakter · 12');
  });
});

describe('MaskinKort', () => {
  it('trakten, maskinen överst, framsteg, nästa, Ring och Kör dit', () => {
    const vy = maskinKort({ maskin: m({}), volym: 1000, skord: { skordat: 380, skotat: 46, egenSkotning: false }, nasta: 'Brokamåla 1:5 V-H -26' }, NU);
    const c = rita(<MaskinKort vy={vy} faror={{ faror: [{ label: 'Kraftledning', kommentar: null }], hansyn: [] }} telefon="070-123 45 67" forarNamn="Oskar"
      korDit={<a data-testid="kordit">Kör dit</a>} onPlanering={() => {}} onKo={() => {}} onStang={() => {}} />);
    const t = c.textContent!;
    expect(t).toContain('Bondeskog AU 2026'); expect(t).toContain('H8E -26 skördar här · nu');
    expect(t).toContain('Skördat 38 % · skotat 12 %'); expect(t).toContain('Nästa: Brokamåla 1:5 V-H');
    expect(c.querySelector('a[href="tel:070-1234567"]')!.textContent).toContain('Ring Oskar');
    expect(c.querySelector('[data-testid="kordit"]')).not.toBeNull();
    expect(c.querySelector('[data-testid="maskin-kort-faror"]')!.textContent).toContain('Kraftledning');
    expect(t).toContain('Öppna i Planering');
  });
  it('810E som inte hörts av: senast här, orange', () => {
    const vy = maskinKort({ maskin: m({ namn: '810E', typ: 'skotare', tidpunkt: '2026-11-26T09:00:00Z' }), volym: null, skord: null, nasta: null }, NU);
    const c = rita(<MaskinKort vy={vy} faror={null} telefon={null} forarNamn={null} korDit={null} onPlanering={null} onKo={null} onStang={() => {}} />);
    expect(c.querySelector('[data-testid="maskin-kort-maskin"]')!.textContent).toBe('810E · senast här 26 nov');
    expect(c.querySelector('a[href^="tel:"]')).toBeNull();
  });
});
