// KRITISKT (2026-12-03): kopplingen mot Supabase tar om en auth-lås-abort DIREKT (lib/supabaseRetry) — en ny symbol ska nå servern i första varvet,
// och hämtningen av markeringar ska säga varför den föll (loggas) i stället för att krascha öppningen.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const ABORT = { name: 'AbortError', message: 'signal is aborted without reason' };
const sv = vi.hoisted(() => ({ rader: [] as any[], upsertAbort: 0, selectAbort: 0, upsertFel: null as any, anrop: { upsert: 0, select: 0 } }));
vi.mock('@/lib/supabase', () => {
  const bygg = () => {
    const f: Record<string, any> = {}; let kols = '';
    f.select = (k: string) => { kols = k; return f; };
    f.eq = () => f; f.in = () => f;
    f.upsert = async (rader: any) => {
      sv.anrop.upsert++;
      if (sv.upsertAbort > 0) { sv.upsertAbort--; return { data: null, error: ABORT }; }
      if (sv.upsertFel) return { data: null, error: sv.upsertFel };
      sv.rader.push(...(Array.isArray(rader) ? rader : [rader])); return { data: null, error: null };
    };
    f.delete = () => f;
    f.then = (res: any, rej: any) => (async () => {
      sv.anrop.select++;
      if (sv.selectAbort > 0) { sv.selectAbort--; return { data: null, error: ABORT }; }
      return { data: kols.includes('->>') ? [] : sv.rader, error: null };
    })().then(res, rej);
    return f;
  };
  return { supabase: { from: bygg } };
});
vi.mock('@/lib/markeringFotoKo', () => ({ tomFotoForMarkering: vi.fn(async () => {}), korFotoKo: vi.fn(async () => {}) }));

beforeEach(() => { vi.resetModules(); sv.rader = []; sv.upsertAbort = 0; sv.selectAbort = 0; sv.upsertFel = null; sv.anrop = { upsert: 0, select: 0 }; });
const logg = async () => (await import('./fart/fartLogg')).taAllt().map((r) => ({ namn: r.namn, d: (r.detalj ?? {}) as Record<string, any>, ms: r.ms }));

describe('kopplingen mot Supabase', () => {
  it('en auth-lås-abort på serverns tider OCH på skrivningen tas om direkt: symbolen är på servern efter ETT varv', async () => {
    const { laggMarkeringUpsert, korMarkeringSynk } = await import('./markeringSynkKo');
    sv.selectAbort = 1; sv.upsertAbort = 1;
    await laggMarkeringUpsert('o1', { id: 7, type: 'highstump' }, 'symbol');
    await korMarkeringSynk(true);
    await new Promise((r) => setTimeout(r, 50));
    expect(sv.rader.map((r) => r.marker_id)).toEqual(['7']);
    const l = await logg();
    const ok = l.find((x) => x.namn === 'hamtning:skicka-markering:ok');
    expect(ok?.d).toMatchObject({ antal: 1, forsok: 0 });                     // gick ut utan ett räknat misslyckat försök
    expect(l.some((x) => x.namn === 'hamtning:skicka-markering:fel')).toBe(false);
  });

  it('ett riktigt skrivfel loggas med felet, och kön försöker igen', async () => {
    const { laggMarkeringUpsert, korMarkeringSynk, vantandeMarkeringar } = await import('./markeringSynkKo');
    sv.upsertFel = { code: '57014', message: 'canceling statement due to statement timeout' };
    await laggMarkeringUpsert('o1', { id: 8, type: 'highstump' }, 'symbol');
    await korMarkeringSynk(true);
    const l = await logg();
    const fel = l.find((x) => x.namn === 'hamtning:skicka-markering:fel');
    expect(fel?.d).toMatchObject({ vad: 'upsert', fel: expect.stringContaining('57014') });
    expect((await vantandeMarkeringar('o1')).map((v) => v.markerId)).toEqual(['8']);   // ligger kvar i kön
  });

  it('hamtaMarkeringarSammanfogade: en hämtning som KASTAR är ett läsfel (farsk=false, felet i svaret), inte en krasch', async () => {
    const { hamtaMarkeringarSammanfogade } = await import('./markeringSynkKo');
    const h = await hamtaMarkeringarSammanfogade('o2', async () => { throw Object.assign(new Error('signal is aborted without reason'), { name: 'AbortError' }); });
    expect(h.farsk).toBe(false);
    expect(h.fel).toContain('AbortError');
    expect(h.markers).toEqual([]);
    const ok = await hamtaMarkeringarSammanfogade('o2', async () => [{ marker_id: '1', data: { id: 1 } }]);
    expect(ok).toMatchObject({ farsk: true, fel: null });
    expect(ok.markers).toHaveLength(1);
  });
});
