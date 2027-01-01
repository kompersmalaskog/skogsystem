// @vitest-environment jsdom
// Avverkad areal (steg 3E-4, flyttad ordagrant ur components/planering/PlannerKarna.tsx): skördarens spår ur databasen (rådata, inkrementellt) + egna live-punkter när maskinen ÄR skördaren.
// Provar vad som publiceras (avverkat, framsteg), att räkningen inte startar utanför körvyn och att roll/trakt styr vad som räknas.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { useAvverkadAreal } from './useAvverkadAreal';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const db = vi.hoisted(() => ({ rader: [] as any[], fragor: [] as any[], fel: null as any, eq: [] as any[] }));
vi.mock('@/lib/supabase', () => ({
  supabase: { from: (tabell: string) => { const q: any = { select: (k: string) => { db.fragor.push({ tabell, k }); return q; }, eq: (k: string, v: any) => { db.eq.push([k, v]); return q; }, then: (res: any, rej: any) => Promise.resolve({ data: db.fel ? null : db.rader, error: db.fel }).then(res, rej) }; return q; } },
}));

// En 100 × 100 m-ruta kring (56.3, 14.4) och ett skördarspår som går tvärs över den.
const M_LAT = 1 / 111320, M_LON = 1 / (111320 * Math.cos((56.3 * Math.PI) / 180));
const RING: [number, number][] = [[14.4, 56.3], [14.4 + 100 * M_LON, 56.3], [14.4 + 100 * M_LON, 56.3 + 100 * M_LAT], [14.4, 56.3 + 100 * M_LAT], [14.4, 56.3]];
const spar = (n: number) => Array.from({ length: n }, (_, i) => ({ lat: 56.3 + 50 * M_LAT, lng: 14.4 + (5 + (90 * i) / (n - 1)) * M_LON, tid: '2026-12-10T08:00:00.000Z' }));

let roots: Root[] = [];
const vanta = async (f: () => boolean) => { for (let i = 0; i < 200; i++) { if (f()) return; await act(async () => { await new Promise((r) => setTimeout(r, 10)); }); } };

interface P { korvyActive: boolean; hyttRoll: 'skordare' | 'skotare' | null; objekt: any; ringar: [number, number][][]; live: any[]; infoAreal?: any; traktOversiktOpen?: boolean; omraden?: any[] }
function montera(p0: P) {
  const el = document.createElement('div'); const root = createRoot(el); roots.push(root);
  const h: { p: P; ut?: ReturnType<typeof useAvverkadAreal>; renders: number; livePts: { current: any[] } } = { p: p0, renders: 0, livePts: { current: p0.live } };
  function Harness() {
    h.renders++;
    h.ut = useAvverkadAreal({ korvyActive: h.p.korvyActive, valtObjekt: h.p.objekt, infoAreal: h.p.infoAreal ?? null, traktRingar: h.p.ringar, hyttRoll: h.p.hyttRoll, traktOversiktOpen: !!h.p.traktOversiktOpen, hyttsparPointsRef: h.livePts });
    if (h.p.omraden) h.ut.framstegIndataRef.current = { omraden: h.p.omraden, markeringar: [], certifierat: false };
    return null;
  }
  const rita = () => act(() => { root.render(<Harness />); });
  rita();
  return { h, ändra: (p: Partial<P>) => { h.p = { ...h.p, ...p }; rita(); } };
}
const BAS: P = { korvyActive: true, hyttRoll: 'skordare', objekt: { id: 'obj-1', areal: 1 }, ringar: [RING], live: [] };

beforeEach(() => { db.rader = [{ datum: '2026-12-09', maskin_id: 'R64428', points: spar(20) }]; db.fragor = []; db.fel = null; db.eq = []; });
afterEach(() => { for (const r of roots) { try { act(() => r.unmount()); } catch { /* */ } } roots = []; });

describe('useAvverkadAreal', () => {
  it('körvy öppen på ett objekt: skördarens spår läses (rådata) och arealen publiceras', async () => {
    const m = montera(BAS);
    await vanta(() => !!m.h.ut!.avverkat);
    expect(db.fragor.some((f) => f.tabell === 'hyttspar' && f.k === 'points, datum, maskin_id')).toBe(true);
    const a = m.h.ut!.avverkat!;
    expect(a.harSpar).toBe(true);
    // 90 m långt spår × 20 m brett band (10 m buffert åt varje håll), klippt mot en 100 × 100 m-ruta: ca 0,18 ha (hela bandet ligger inom rutan)
    expect(a.m2).toBeGreaterThan(1500); expect(a.m2).toBeLessThan(2200);
    expect(a.ha).toBeGreaterThan(0.15); expect(a.ha).toBeLessThan(0.22);
  });

  it('körvyn stängd: ingen läsning och inget publicerat värde', async () => {
    const m = montera({ ...BAS, korvyActive: false });
    await act(async () => { await new Promise((r) => setTimeout(r, 80)); });
    expect(db.fragor).toEqual([]);
    expect(m.h.ut!.avverkat).toBeNull(); expect(m.h.ut!.framsteg).toBeNull();
  });

  it('läsfel på spåren: ingen yta räknas och "inget skördarspår" gäller (harSpar false), aldrig ett påhittat tal', async () => {
    db.fel = { message: 'nätfel' };
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const m = montera(BAS);
    await act(async () => { await new Promise((r) => setTimeout(r, 120)); });
    expect(m.h.ut!.avverkat?.harSpar ?? false).toBe(false);
    expect(m.h.ut!.avverkat?.andel ?? null).toBeNull();
    spy.mockRestore();
  });

  it('egna live-punkter räknas bara när maskinen ÄR skördaren', async () => {
    db.rader = [];
    const live = spar(20);
    const skordare = montera({ ...BAS, live });
    await vanta(() => !!skordare.h.ut!.avverkat);
    expect(skordare.h.ut!.avverkat!.harSpar).toBe(true);
    expect(skordare.h.ut!.avverkat!.m2).toBeGreaterThan(1500);
    const skotare = montera({ ...BAS, hyttRoll: 'skotare', live });
    await act(async () => { await new Promise((r) => setTimeout(r, 120)); });
    expect(skotare.h.ut!.avverkat?.m2 ?? 0).toBe(0);
  });

  it('byte av objekt nollställer det som visades', async () => {
    const m = montera(BAS);
    await vanta(() => !!m.h.ut!.avverkat);
    db.rader = [];
    m.ändra({ objekt: { id: 'obj-2', areal: 1 } });
    await act(async () => { await new Promise((r) => setTimeout(r, 60)); });
    expect(m.h.ut!.avverkat?.m2 ?? 0).toBe(0);
  });

  it('läser skördarens spår (roll skordare) för objektet — inte skotarens', async () => {
    const m = montera(BAS);
    await vanta(() => !!m.h.ut!.avverkat);
    expect(db.eq).toContainEqual(['objekt_id', 'obj-1']); expect(db.eq).toContainEqual(['roll', 'skordare']);
    expect(db.eq).not.toContainEqual(['roll', 'skotare']);
  });

  it('spåren läses om var 3:e minut och arealen räknas om var 30:e sekund (ur de egna live-punkterna)', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    try {
      db.rader = [];
      const m = montera({ ...BAS, live: spar(3) });
      await vanta(() => !!m.h.ut!.avverkat);
      const l0 = db.fragor.length; const a0 = m.h.ut!.avverkat!.m2;
      m.h.livePts.current = [...spar(3), ...Array.from({ length: 12 }, (_, i) => ({ lat: 56.3 + (50 + (i + 1) * 3) * M_LAT, lng: 14.4 + 95 * M_LON, tid: '2026-12-10T08:00:00.000Z' }))];   // maskinen har svängt norrut (ytterligare 36 m) sedan sist — samma spår, fler punkter, utan att sidan renderats om
      await act(async () => { vi.advanceTimersByTime(30 * 1000); });
      await vanta(() => (m.h.ut!.avverkat?.m2 ?? 0) > a0 + 100);
      expect(m.h.ut!.avverkat!.m2).toBeGreaterThan(a0 + 100);   // 30 s-räkningen
      await act(async () => { vi.advanceTimersByTime(3 * 60 * 1000); });
      expect(db.fragor.length).toBeGreaterThan(l0);              // 3 min-omläsningen
    } finally { vi.useRealTimers(); }
  });

  it('framsteg per område räknas bara för skördaren', async () => {
    const omraden = [{ id: 'o1', namn: 'Trakten', ring: RING }];
    const skordare = montera({ ...BAS, omraden });
    await vanta(() => !!skordare.h.ut!.avverkat);
    skordare.ändra({ infoAreal: '1' });   // ny indata → räknas om med områdena på plats
    await vanta(() => !!skordare.h.ut!.framsteg);
    expect(skordare.h.ut!.framsteg).not.toBeNull();
    expect(skordare.h.ut!.framsteg!.omraden.length).toBe(1);
    const skotare = montera({ ...BAS, hyttRoll: 'skotare', omraden });
    await act(async () => { await new Promise((r) => setTimeout(r, 150)); });
    expect(skotare.h.ut!.framsteg).toBeNull();
  });

  it('ändrad indata (areal) räknar om utan ny läsning', async () => {
    const m = montera({ ...BAS, infoAreal: '1' });
    await vanta(() => !!m.h.ut!.avverkat);
    const a0 = m.h.ut!.avverkat!.andel!;
    const lasningar = db.fragor.length;
    m.ändra({ infoAreal: '0.5' });
    await vanta(() => m.h.ut!.avverkat!.andel !== a0);
    expect(m.h.ut!.avverkat!.andel).toBeGreaterThan(a0);   // samma yta på en halverad areal
    expect(db.fragor.length).toBe(lasningar);
  });

  it('objektinfon öppnas: spåren läses om (färska siffror)', async () => {
    const m = montera(BAS);
    await vanta(() => !!m.h.ut!.avverkat);
    const l0 = db.fragor.length;
    m.ändra({ traktOversiktOpen: true });
    await vanta(() => db.fragor.length > l0);
    expect(db.fragor.length).toBeGreaterThan(l0);
  });

  it('sidan renderas inte om när inget ändrats (publicering bara vid ändring)', async () => {
    const m = montera(BAS);
    await vanta(() => !!m.h.ut!.avverkat);
    await act(async () => { await new Promise((r) => setTimeout(r, 80)); });
    const r0 = m.h.renders;
    for (let i = 0; i < 5; i++) await act(async () => { m.h.ut!.raknaAvverkat('test'); await new Promise((r) => setTimeout(r, 30)); });
    expect(m.h.renders).toBe(r0);
  });
});
