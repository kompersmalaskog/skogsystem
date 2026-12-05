// Raderingen går via radera_markering() så att raderingsloggen får veta VEM, vilken MASKIN och vilken VY (Martin 2026-12-05) — och faller tillbaka på en vanlig radering när
// funktionen inte finns (migrationen inte körd). En radering får aldrig stoppas av loggningen.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const sv = vi.hoisted(() => ({ rpc: [] as any[], direkt: [] as any[], rpcSvar: { error: null } as any, finns: true }));
vi.mock('@/lib/supabase', () => {
  const bygg = () => {
    const f: Record<string, any> = {}; const filt: Record<string, any> = {};
    f.select = () => f; f.in = () => f;
    f.eq = (k: string, v: any) => { filt[k] = v; return f; };
    f.delete = () => f;
    f.upsert = async () => ({ data: null, error: null });
    f.then = (res: any, rej: any) => (async () => {
      if ('marker_id' in filt) { sv.direkt.push({ ...filt }); return { data: null, error: null }; }
      return { data: [], error: null };
    })().then(res, rej);
    return f;
  };
  return { supabase: { from: bygg, rpc: async (namn: string, arg: any) => { sv.rpc.push({ namn, arg }); return sv.rpcSvar; } } };
});
vi.mock('@/lib/markeringFotoKo', () => ({ tomFotoForMarkering: vi.fn(async () => {}), korFotoKo: vi.fn(async () => {}) }));

beforeEach(() => { vi.resetModules(); sv.rpc = []; sv.direkt = []; sv.rpcSvar = { error: null }; });

describe('skrivDelete', () => {
  it('med vy och maskin: radera_markering med p_vy och p_maskin — ingen direkt radering', async () => {
    const { laggMarkeringDelete, korMarkeringSynk } = await import('./markeringSynkKo');
    await laggMarkeringDelete('o1', '55', { vy: 'korvy', maskin: 'R64428' });
    await korMarkeringSynk(true);
    expect(sv.rpc).toEqual([{ namn: 'radera_markering', arg: { p_objekt: 'o1', p_marker: '55', p_vy: 'korvy', p_maskin: 'R64428' } }]);
    expect(sv.direkt).toEqual([]);
  });
  it('utan kontext (äldre kö-post): vanlig radering som förut', async () => {
    const { laggMarkeringDelete, korMarkeringSynk } = await import('./markeringSynkKo');
    await laggMarkeringDelete('o1', '56');
    await korMarkeringSynk(true);
    expect(sv.rpc).toEqual([]);
    expect(sv.direkt).toEqual([{ objekt_id: 'o1', marker_id: '56' }]);
  });
  it('funktionen saknas (migrationen inte körd): raderar direkt i stället — symbolen försvinner ändå', async () => {
    sv.rpcSvar = { error: { code: 'PGRST202', message: 'Could not find the function public.radera_markering' } };
    const { laggMarkeringDelete, korMarkeringSynk, vantandeMarkeringar } = await import('./markeringSynkKo');
    await laggMarkeringDelete('o1', '57', { vy: 'planering', maskin: null });
    await korMarkeringSynk(true);
    expect(sv.rpc).toHaveLength(1);
    expect(sv.direkt).toEqual([{ objekt_id: 'o1', marker_id: '57' }]);
    expect(await vantandeMarkeringar('o1')).toEqual([]);   // graven är kvitterad
  });
  it('ett riktigt fel från funktionen (nät, behörighet) raderar INTE direkt — graven ligger kvar och försöker igen', async () => {
    sv.rpcSvar = { error: { code: '57014', message: 'statement timeout' } };
    const { laggMarkeringDelete, korMarkeringSynk, vantandeMarkeringar } = await import('./markeringSynkKo');
    await laggMarkeringDelete('o1', '58', { vy: 'korvy', maskin: null });
    await korMarkeringSynk(true);
    expect(sv.direkt).toEqual([]);
    expect((await vantandeMarkeringar('o1')).map((v) => v.markerId)).toEqual(['58']);
  });
});
