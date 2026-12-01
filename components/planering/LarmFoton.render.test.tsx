// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { LarmFoton, LarmKortInre, type LarmFoto } from './LarmKort';
import { MiniLarm } from '@/components/minikarta/MiniDelar';
import type { LarmKort } from '@/lib/larm/larm';

let rot: ReturnType<typeof createRoot> | null = null;
let el: HTMLDivElement | null = null;
beforeEach(() => { (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true; el = document.createElement('div'); document.body.appendChild(el); });
afterEach(() => { act(() => { rot?.unmount(); }); el?.remove(); rot = null; el = null; document.body.innerHTML = ''; });
const montera = async (n: React.ReactNode) => { rot = createRoot(el!); await act(async () => { rot!.render(<>{n}</>); }); };
const q = (id: string) => document.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;

const foto = (id: string): LarmFoto => ({ id, visa: (stil, onOpen) => <img data-testid={`bild-${id}`} src={`/${id}.jpg`} alt="Foto" onClick={() => onOpen(`/${id}.jpg`)} style={stil} /> });
const kort = (p: Partial<LarmKort> = {}): LarmKort => ({
  id: 'a', kalla: 'symbol', typ: 'culturemonument', grupp: 'kultur', farg: '#B5651D', namn: 'Fornlämning (RAÄ)', text: null,
  kommentar: 'Martin: Se upp.', kommentarer: ['Martin: Se upp.'], avstandM: 23, bearing: 0, pulserar: false, forbjuden: false, okvitterad: true, ...p,
});

describe('LarmFoton — samma foton som kartkortet, liten bild under kommentaren', () => {
  it('ett foto: en liten bild, ingen "+N bilder"; tryck öppnar bilden stort i dokumentets body; ett tryck stänger', async () => {
    await montera(<LarmFoton foton={[foto('f1')]} />);
    expect(q('larm-foto-liten')!.querySelectorAll('img')).toHaveLength(1);
    expect(q('larm-foto-fler')).toBeNull();
    expect(q('larm-foto-stor')).toBeNull();
    await act(async () => { q('bild-f1')!.click(); });
    const stor = q('larm-foto-stor')!;
    expect(stor.parentElement).toBe(document.body);            // ligger i dokumentets body, inte inne i kortet
    expect(stor.querySelectorAll('img')).toHaveLength(1);
    await act(async () => { stor.click(); });
    expect(q('larm-foto-stor')).toBeNull();
  });
  it('flera foton: EN liten bild + "+N bilder"; tryck på texten öppnar ALLA stort, Stäng-knappen stänger', async () => {
    await montera(<LarmFoton foton={[foto('f1'), foto('f2'), foto('f3')]} />);
    expect(q('larm-foto-liten')!.querySelectorAll('img')).toHaveLength(1);
    expect(q('larm-foto-fler')!.textContent).toBe('+2 bilder');
    await act(async () => { q('larm-foto-fler')!.click(); });
    expect(q('larm-foto-stor')!.querySelectorAll('img')).toHaveLength(3);
    await act(async () => { q('larm-foto-stang')!.click(); });
    expect(q('larm-foto-stor')).toBeNull();
  });
  it('den stora vyn återanvänder miniatyrens adress (ingen ny hämtning): första fotot är en vanlig bild med samma src, de andra ritas av sin egen komponent', async () => {
    await montera(<LarmFoton foton={[foto('f1'), foto('f2')]} />);
    await act(async () => { q('bild-f1')!.click(); });
    const bilder = Array.from(q('larm-foto-stor')!.querySelectorAll('img')) as HTMLImageElement[];
    expect(bilder).toHaveLength(2);
    expect(bilder[0].getAttribute('src')).toBe('/f1.jpg'); expect(bilder[0].dataset.testid).toBeUndefined();   // den återanvända
    expect(bilder[1].dataset.testid).toBe('bild-f2');                                                         // ritas av fotokomponenten
  });
  it('"+1 bild" i singular; inga foton: ingenting ritas', async () => {
    await montera(<LarmFoton foton={[foto('f1'), foto('f2')]} />);
    expect(q('larm-foto-fler')!.textContent).toBe('+1 bild');
    act(() => { rot?.unmount(); }); rot = null;
    await montera(<LarmFoton foton={[]} />);
    expect(q('larm-foton')).toBeNull();
  });
  it('träffytorna är minst 44 px (bild 72 px hög, knappar ≥ 44)', async () => {
    await montera(<LarmFoton foton={[foto('f1'), foto('f2')]} />);
    expect((q('bild-f1') as HTMLElement).style.height).toBe('72px');
    expect(q('larm-foto-fler')!.style.minHeight).toBe('44px');
  });
  it('i larmkortet ligger fotot UNDER kommentaren och FÖRE målbilden; utan foton finns ingen fotorad', async () => {
    await montera(<LarmKortInre kort={kort()} riktning={null} foton={[foto('f1')]} onVisaMalbild={() => {}} />);
    const alla = Array.from(document.querySelectorAll('[data-testid]')).map((n) => n.getAttribute('data-testid'));
    expect(alla.indexOf('larm-kommentar-block')).toBeLessThan(alla.indexOf('larm-foton'));
    const malbild = alla.findIndex((t) => t && /malbild/i.test(t));
    if (malbild >= 0) expect(alla.indexOf('larm-foton')).toBeLessThan(malbild);
    act(() => { rot?.unmount(); }); rot = null;
    await montera(<LarmKortInre kort={kort()} riktning={null} />);
    expect(q('larm-foton')).toBeNull();
  });
});

describe('MiniLarm — raden är smal: bara en liten kamera, bilden finns i kortet', () => {
  const rita = (foton?: LarmFoto[]) => montera(<MiniLarm kort={kort()} fler={[]} riktning={null} roll={null} kanSett onSett={() => {}} onVisaMalbild={() => {}} foton={foton} />);
  it('foto finns: kameraikon på raden, INGEN bild på raden', async () => {
    await rita([foto('f1'), foto('f2')]);
    expect(q('mini-larm-foto-ikon')).not.toBeNull();
    expect(q('mini-larm-rad')!.querySelectorAll('img')).toHaveLength(0);
    expect(q('mini-larm-rad')!.querySelector('[data-testid="larm-foton"]')).toBeNull();
  });
  it('inga foton: ingen kamera', async () => {
    await rita([]);
    expect(q('mini-larm-foto-ikon')).toBeNull();
  });
  it('tryck på raden = kortet med bilden (och "+N bilder"); bilden stort i samma dokument', async () => {
    await rita([foto('f1'), foto('f2')]);
    await act(async () => { q('mini-larm-rad')!.click(); });
    expect(q('mini-larm-oppen')!.querySelector('[data-testid="larm-foto-liten"] img')).not.toBeNull();
    expect(q('larm-foto-fler')!.textContent).toBe('+1 bild');
    await act(async () => { q('bild-f1')!.click(); });
    expect(q('larm-foto-stor')).not.toBeNull();
    // ett tryck i den stora bilden stänger den men INTE det uppfällda kortet
    await act(async () => { q('larm-foto-stor')!.click(); });
    expect(q('larm-foto-stor')).toBeNull();
    expect(q('mini-larm-oppen')).not.toBeNull();
  });
});
