// @vitest-environment jsdom
// FÖRAREN FÅR DET (tavla 10): sidan notisen öppnar. Bilden, raden från den som skickade, trakten, var och när — och "sett" en gång.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let rad: any = null;
const rpc = vi.fn(async () => ({ data: null, error: null }));
vi.mock('next/navigation', () => ({ useParams: () => ({ id: 's1' }) }));
vi.mock('@/lib/supabase', () => {
  const q = (namn: string): any => {
    const o: any = { select: () => o, eq: () => o, order: () => o, limit: () => o,
      maybeSingle: async () => namn === 'egenkontroll_foto_skickad' ? { data: rad, error: null } : { data: { sokvag: 'e1/p1.jpg' }, error: null } };
    return o;
  };
  return { supabase: { from: q, rpc: (...a: any[]) => (rpc as any)(...a) } };
});
vi.mock('@/lib/egenkontrollfoto', () => ({ signeraFoto: async () => 'https://bild' }));
vi.mock('@/lib/medarbetarNamn', () => ({ hamtaVisningsnamn: async () => new Map([['m', 'Martin']]) }));

import Sida from './page';

let root: Root | null = null;
afterEach(async () => { if (root) await act(async () => { root!.unmount(); }); root = null; document.body.innerHTML = ''; rpc.mockClear(); });

async function montera() {
  const host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => { root!.render(createElement(Sida)); });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}

describe('förarens sida', () => {
  it('raden, bilden, trakten och dagen — och sett markeras', async () => {
    rad = { id: 's1', punkt_id: 'p1', maskin_namn: 'Elefant 26', korde_datum: '2026-11-06', regn_mm: 18, objekt_namn: 'Brokamåla 1:5', omdome: 'avvikelse', text: 'Djupt spår, 40 cm', skickad_av: 'm', skickad_at: '', sett_at: null };
    await montera();
    const t = document.body.textContent ?? '';
    expect(t).toContain('Martin: Djupt spår, 40 cm');
    expect(t).toContain('Brokamåla 1:5 · Dåligt');
    expect(t).toContain('Elefant 26 · du körde här fre 6 nov');
    expect(t).toContain('18 mm regn dagen innan');
    expect((document.querySelector('img') as HTMLImageElement).src).toBe('https://bild/');
    expect(rpc).toHaveBeenCalledWith('egenkontroll_foto_sett', { p_id: 's1' });
  });
  it('inte skickad till mig → säger det', async () => {
    rad = null;
    await montera();
    expect(document.body.textContent).toContain('inte skickad till dig');
  });
});
