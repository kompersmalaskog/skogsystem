// @vitest-environment jsdom
// Kommentarer flyttas från en raderad symbols nyckel till en ny via databasfunktionen kartkommentar_flytta (Martin 2026-12-05): hooken anropar den med rätt argument
// och läser om; ett fel ger null och tappar aldrig något.
import { describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { useKartkommentarer, type KartkommentarerUt } from './useKartkommentarer';
import type { KoDb } from '../kartkommentarKo';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

function montera(db: any) {
  let ut!: KartkommentarerUt;
  const cont = document.createElement('div');
  const root = createRoot(cont);
  function App() { ut = useKartkommentarer({ objektId: 'obj-1', minId: 'm1', minNamn: 'Martin', db: db as KoDb }); return null; }
  act(() => { root.render(<App />); });
  return () => ut;
}
const tom = () => { const q: any = { select: () => q, in: () => q, order: () => q, then: (r: any) => r({ data: [], error: null }) }; return q; };

describe('useKartkommentarer.flytta', () => {
  it('anropar kartkommentar_flytta med objekt, från och till — och läser om efteråt', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: 2, error: null });
    const from = vi.fn(() => tom());
    const ut = montera({ from, rpc });
    await act(async () => { await Promise.resolve(); });
    const fore = from.mock.calls.length;
    let n: number | null = -1;
    await act(async () => { n = await ut().flytta('marker:1', 'marker:2'); });
    expect(rpc).toHaveBeenCalledWith('kartkommentar_flytta', { p_objekt: 'obj-1', p_fran: 'marker:1', p_till: 'marker:2' });
    expect(n).toBe(2);
    expect(from.mock.calls.length).toBeGreaterThan(fore);   // läser om
  });
  it('ett fel från databasen ger null (kommentaren ligger kvar där den låg)', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { code: '42501', message: 'nej' } });
    const ut = montera({ from: () => tom(), rpc });
    await act(async () => { await Promise.resolve(); });
    let n: number | null = -1;
    await act(async () => { n = await ut().flytta('marker:1', 'marker:2'); });
    expect(n).toBeNull();
  });
  it('en databas utan funktionen (migrationen inte körd) ger null, aldrig ett kast', async () => {
    const rpc = vi.fn().mockRejectedValue(new Error('PGRST202'));
    const ut = montera({ from: () => tom(), rpc });
    await act(async () => { await Promise.resolve(); });
    let n: number | null = -1;
    await act(async () => { n = await ut().flytta('marker:1', 'marker:2'); });
    expect(n).toBeNull();
  });
});
