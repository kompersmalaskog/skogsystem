// @vitest-environment jsdom
// Raden under pillen när serverns markeringar inte lästs efter 10 s ("Symbolerna laddas inte – kontrollera täckningen"): samma komponent som
// "Vidas lager saknas", med egen text och eget test-id. Texten är en tydlig rad, aldrig en tom karta utan förklaring.
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { VidaSaknasRad } from './VidaSaknasRad';
import { markeringarSaknasText } from '@/lib/hamtning';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let rot: Root | null = null; let ruta: HTMLElement | null = null;
afterEach(() => { act(() => { rot?.unmount(); }); ruta?.remove(); rot = null; ruta = null; });
const montera = async (el: React.ReactElement) => { ruta = document.createElement('div'); document.body.appendChild(ruta); rot = createRoot(ruta); await act(async () => { rot!.render(el); }); };

describe('raden "Symbolerna laddas inte"', () => {
  it('utan sparade symboler: tydlig text, eget test-id, och Vidas rad är orörd', async () => {
    await montera(<><VidaSaknasRad top="0px" /><VidaSaknasRad top="60px" text={markeringarSaknasText(false)} testid="markeringar-saknas-rad" /></>);
    expect(ruta!.querySelector('[data-testid="markeringar-saknas-rad"]')?.textContent).toBe('Symbolerna laddas inte – kontrollera täckningen');
    expect(ruta!.querySelector('[data-testid="vida-saknas-rad"]')?.textContent).toContain('Vidas lager saknas');
  });
  it('med sparade symboler säger raden att de kan vara inaktuella', async () => {
    await montera(<VidaSaknasRad top="0px" text={markeringarSaknasText(true)} testid="markeringar-saknas-rad" />);
    expect(ruta!.querySelector('[data-testid="markeringar-saknas-rad"]')?.textContent).toContain('inaktuella');
  });
});
