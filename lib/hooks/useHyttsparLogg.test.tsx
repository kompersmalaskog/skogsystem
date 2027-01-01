// @vitest-environment jsdom
// Hyttspårets loggning (steg 3E-4, flyttad ordagrant ur components/planering/PlannerKarna.tsx): livscykel (resume/ny rad), första punkten, ackumulering, glapp + hopp, dagsbyte och avslut
// mot en fake-databas och en riktig GPS-butik. Det golden i Chromium inte når — varje villkor för vad som SKRIVS mot servern — provas här.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act, useRef, useState } from 'react';
import { useHyttsparLogg, useHyttsparAckumulering } from './useHyttsparLogg';
import { skapaGpsLive, type GpsLive } from '../gpsLive';
import type { HyttsparRefs } from '../hyttsparSpara';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const db = vi.hoisted(() => ({ anrop: [] as any[], befintlig: null as any, nyttId: 'rad-ny', gateSelect: null as null | Promise<void>, gateRecording: null as null | Promise<void> }));
vi.mock('@/lib/supabase', () => {
  const bygg = (tabell: string) => {
    const st: { op: string; body: any } = { op: 'select', body: null };
    const q: any = {
      select: () => q,
      insert: (b: any) => { st.op = 'insert'; st.body = b; db.anrop.push({ typ: 'insert', tabell, body: b }); return q; },
      update: (b: any) => { st.op = 'update'; st.body = b; return q; },
      eq: (k: string, v: any) => { if (st.op === 'update') (st as any).eq = [k, v]; return q; },
      is: () => q, in: () => q, order: () => q,
      maybeSingle: async () => { if (db.gateSelect) await db.gateSelect; return { data: db.befintlig, error: null }; },
      single: async () => ({ data: { id: db.nyttId }, error: null }),
      then: (res: any, rej: any) => { const hall = st.op === 'update' && st.body?.status === 'recording' && db.gateRecording ? db.gateRecording : Promise.resolve(); return hall.then(() => { if (st.op === 'update') db.anrop.push({ typ: 'update', tabell, body: st.body, eq: (st as any).eq }); return { data: null, error: null }; }).then(res, rej); },
    };
    return q;
  };
  return { supabase: { from: bygg, rpc: async (namn: string, arg: any) => { db.anrop.push({ typ: 'rpc', namn, arg }); return { error: null }; } } };
});

let roots: Root[] = [];
const gor = async (f: () => void) => { await act(async () => { f(); await Promise.resolve(); await Promise.resolve(); }); };
const vanta = async () => { await act(async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); }); };

interface P { korvyActive: boolean; valtObjekt: any; hyttRoll: 'skordare' | 'skotare' | null; testlage: boolean }
function montera(p0: P, gps: GpsLive) {
  const el = document.createElement('div'); const root = createRoot(el); roots.push(root);
  const h: { p: P; refs?: HyttsparRefs; lager: number; sealing?: { current: boolean }; bas: number } = { p: p0, lager: 0, bas: 0 };
  function Harness() {
    const rowId = useRef<string | null>(null), points = useRef<any[]>([]), lastFix = useRef<any>(null), datum = useRef<string | null>(null), ctx = useRef<any>(null), initKlar = useRef(false), synced = useRef(0), dirty = useRef(false);
    const refs = useRef<HyttsparRefs>({ rowId, points, lastFix, datum, ctx, initKlar, synced, dirty } as any).current;
    const saveTimer = useRef<any>(null), sealing = useRef(false), skapar = useRef(false), testlageAktivRef = useRef(false);
    testlageAktivRef.current = h.p.testlage;
    const [, setBas] = useState(0);
    h.refs = refs; h.sealing = sealing;
    const uppdateraHyttsparLager = () => { h.lager++; };
    const setHyttsparBasVersion = (f: (v: number) => number) => { h.bas++; setBas(f); };
    const logg = useHyttsparLogg({ refs, saveTimer, sealing, skapar, korvyActive: h.p.korvyActive, valtObjekt: h.p.valtObjekt, hyttRoll: h.p.hyttRoll, utanObjektLogg: null, testlageAktivRef, uppdateraHyttsparLager, setHyttsparBasVersion });
    useHyttsparAckumulering({ refs, saveTimer, sealing, skapar, gps, ...logg, uppdateraHyttsparLager });
    return null;
  }
  const rita = () => act(() => { root.render(<Harness />); });
  rita();
  return { h, rita, ändra: (p: Partial<P>) => { h.p = { ...h.p, ...p }; rita(); }, avmontera: () => act(() => { root.unmount(); }) };
}
const OBJ = { id: 'obj-1', maskin_id: 'R64428' };
const NU = Date.parse('2026-12-10T10:00:00Z');
const fix = (gps: GpsLive, lat: number, lon: number) => gps.satt({ pos: { lat, lon }, noggrannhet: 5, fixAt: Date.now() });
const append = () => db.anrop.filter((a) => a.typ === 'rpc' && a.namn === 'hyttspar_append');
const inserts = () => db.anrop.filter((a) => a.typ === 'insert' && a.tabell === 'hyttspar');
const updates = () => db.anrop.filter((a) => a.typ === 'update' && a.tabell === 'hyttspar');

beforeEach(() => { db.anrop = []; db.befintlig = null; db.nyttId = 'rad-ny'; db.gateSelect = null; db.gateRecording = null; vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(NU); localStorage.setItem('enhet_maskin_id', 'R64428'); });
afterEach(() => { for (const r of roots) { try { act(() => r.unmount()); } catch { /* */ } } roots = []; vi.useRealTimers(); localStorage.clear(); });

describe('useHyttsparLogg — livscykel och första punkten', () => {
  it('öppnar körvyn utan dagens rad: ingen rad skapas vid öppning, första GPS-punkten skapar den (insert med punkten)', async () => {
    const gps = skapaGpsLive();
    const m = montera({ korvyActive: true, valtObjekt: OBJ, hyttRoll: 'skordare', testlage: false }, gps);
    await vanta();
    expect(inserts().length).toBe(0);
    expect(m.h.refs!.ctx.current).toEqual({ objektId: 'obj-1', roll: 'skordare', maskinId: 'R64428' });
    expect(m.h.refs!.initKlar.current).toBe(true);
    await gor(() => fix(gps, 56.3, 14.4)); await vanta();
    expect(inserts().length).toBe(1);
    const rad = inserts()[0].body;
    expect(rad).toMatchObject({ objekt_id: 'obj-1', roll: 'skordare', maskin_id: 'R64428', status: 'recording', datum: '2026-12-10' });
    expect(rad.points).toHaveLength(1);
    expect(rad.points[0]).toMatchObject({ lat: 56.3, lng: 14.4 });
    expect(m.h.refs!.rowId.current).toBe('rad-ny');
    expect(m.h.refs!.synced.current).toBe(1);   // punkten lagrad via insert → append skickar bara resten
  });

  it('resume: dagens rad finns → dess punkter är basen, status sätts till recording, ingen insert, bara NYA punkter appendas', async () => {
    db.befintlig = { id: 'rad-1', points: [{ lat: 56.2, lng: 14.3, tid: '2026-12-10T09:00:00.000Z' }, { lat: 56.2005, lng: 14.3, tid: '2026-12-10T09:01:00.000Z' }] };
    const gps = skapaGpsLive();
    const m = montera({ korvyActive: true, valtObjekt: OBJ, hyttRoll: 'skordare', testlage: false }, gps);
    await vanta();
    expect(m.h.refs!.rowId.current).toBe('rad-1');
    expect(m.h.refs!.points.current).toHaveLength(2);
    expect(m.h.refs!.synced.current).toBe(2);
    expect(m.h.bas).toBeGreaterThan(0);   // basen ritas när kartlagret är redo
    expect(updates().some((u) => u.body.status === 'recording' && u.eq?.[1] === 'rad-1')).toBe(true);
    expect(inserts().length).toBe(0);
    await gor(() => fix(gps, 56.2002, 14.3001));
    await gor(() => m.h.refs!.points.current.length && window.dispatchEvent(new Event('pagehide'))); await vanta();
    const a = append(); expect(a.length).toBe(1);
    expect(a[0].arg.p_id).toBe('rad-1'); expect(a[0].arg.p_punkter).toHaveLength(1);
    expect(m.h.refs!.synced.current).toBe(3);
  });

  it('TESTLÄGE: ingen rad skapas, ingen punkt loggas, ingenting skrivs', async () => {
    const gps = skapaGpsLive();
    const m = montera({ korvyActive: true, valtObjekt: OBJ, hyttRoll: 'skordare', testlage: true }, gps);
    await vanta(); await gor(() => fix(gps, 56.3, 14.4)); await vanta();
    expect(db.anrop).toEqual([]);
    expect(m.h.refs!.ctx.current).toBeNull();
  });

  it('körvyn stängd eller roll saknas: ingen loggning', async () => {
    const gps = skapaGpsLive();
    const m = montera({ korvyActive: false, valtObjekt: OBJ, hyttRoll: 'skordare', testlage: false }, gps);
    await vanta(); await gor(() => fix(gps, 56.3, 14.4)); await vanta();
    expect(db.anrop).toEqual([]);
    m.ändra({ korvyActive: true, hyttRoll: null }); await vanta(); await gor(() => fix(gps, 56.3001, 14.4)); await vanta();
    expect(db.anrop).toEqual([]);
  });

  it('avslut (körvyn stängs): status completed på raden, loggningen nollställs', async () => {
    const gps = skapaGpsLive();
    const m = montera({ korvyActive: true, valtObjekt: OBJ, hyttRoll: 'skordare', testlage: false }, gps);
    await vanta(); await gor(() => fix(gps, 56.3, 14.4)); await vanta();
    m.ändra({ korvyActive: false }); await vanta();
    expect(updates().some((u) => u.body.status === 'completed' && u.eq?.[1] === 'rad-ny')).toBe(true);
    expect(m.h.refs!.ctx.current).toBeNull(); expect(m.h.refs!.rowId.current).toBeNull();
  });
});

describe('useHyttsparAckumulering — vakten, glapp och dagsbyte', () => {
  async function medRad() {
    const gps = skapaGpsLive();
    const m = montera({ korvyActive: true, valtObjekt: OBJ, hyttRoll: 'skordare', testlage: false }, gps);
    await vanta(); await gor(() => fix(gps, 56.3, 14.4)); await vanta();
    return { gps, m };
  }

  it('samma fix igen (bara noggrannheten ändras) ger ingen dubbelpunkt', async () => {
    const { gps, m } = await medRad();
    const n0 = m.h.refs!.points.current.length;
    await gor(() => gps.satt({ noggrannhet: 6 }));
    expect(m.h.refs!.points.current.length).toBe(n0);
  });

  it('en fix med dålig noggrannhet släpps inte in av GPS-vakten', async () => {
    const { gps, m } = await medRad();
    const n0 = m.h.refs!.points.current.length;
    vi.setSystemTime(NU + 5000);
    await gor(() => gps.satt({ pos: { lat: 56.3003, lon: 14.4 }, noggrannhet: 80, fixAt: Date.now() }));
    expect(m.h.refs!.points.current.length).toBe(n0);
  });

  it('en ny giltig fix läggs till (tid = verklig tid) och spåret ritas om', async () => {
    const { gps, m } = await medRad();
    const l0 = m.h.lager;
    vi.setSystemTime(NU + 30000);
    await gor(() => fix(gps, 56.3004, 14.4));
    const p = m.h.refs!.points.current;
    expect(p).toHaveLength(2);
    expect(p[1]).toMatchObject({ lat: 56.3004, lng: 14.4, tid: new Date(NU + 30000).toISOString() });
    expect(m.h.lager).toBeGreaterThan(l0);
  });

  it('långt glapp + långt hopp: spåret förseglas vid sista giltiga punkten och hopp-punkten kastas', async () => {
    const { gps, m } = await medRad();
    vi.setSystemTime(NU + 25 * 60 * 1000);
    await gor(() => fix(gps, 56.33, 14.4)); await vanta();
    expect(m.h.refs!.points.current.length).toBe(0);   // förseglat (nollställt av avslutet)
    expect(updates().some((u) => u.body.status === 'completed' && u.body.uppdaterad_at)).toBe(true);
    expect(inserts().length).toBe(1);   // ingen ny rad för hopp-punkten
    expect(m.h.sealing!.current).toBe(false);   // låset släpper efteråt
  });

  it('dagsbyte: osynkade punkter appendas, gamla raden förseglas vid SISTA giltiga punktens tid, ny rad för nya datumet börjar med den nya punkten', async () => {
    const { gps, m } = await medRad();
    vi.setSystemTime(NU + 60 * 1000); await gor(() => fix(gps, 56.3005, 14.4));
    vi.setSystemTime(NU + 120 * 1000); await gor(() => fix(gps, 56.301, 14.4));
    const sistaGiltiga = new Date(NU + 120 * 1000).toISOString();
    db.anrop = []; db.nyttId = 'rad-dag2';
    vi.setSystemTime(Date.parse('2026-12-10T23:30:00Z') + 60 * 1000);   // 00:31 lokal tid nästa dag (CET)
    await gor(() => fix(gps, 56.3011, 14.4)); await vanta();
    const a = append(); expect(a.length).toBe(1); expect(a[0].arg.p_id).toBe('rad-ny');
    const fors = updates().find((u) => u.body.status === 'completed');
    expect(fors?.body.avslutad_at).toBe(sistaGiltiga);
    expect(inserts()).toHaveLength(1);
    expect(inserts()[0].body.datum).toBe('2026-12-11');
    expect(inserts()[0].body.points).toHaveLength(1);
    expect(m.h.refs!.rowId.current).toBe('rad-dag2');
    expect(m.h.refs!.datum.current).toBe('2026-12-11');
    expect(m.h.sealing!.current).toBe(false);
  });

  it('medan spåret förseglas (async-fönstret) tas inga nya punkter emot', async () => {
    const { gps, m } = await medRad();
    m.h.sealing!.current = true;
    vi.setSystemTime(NU + 5000);
    const n0 = m.h.refs!.points.current.length;
    await gor(() => fix(gps, 56.3004, 14.4));
    expect(m.h.refs!.points.current.length).toBe(n0);
  });
});


describe('useHyttsparLogg — det som annars bara syns i skogen', () => {
  const fix30 = (gps: GpsLive, lat: number, lon: number, offsetMs: number) => { vi.setSystemTime(NU + offsetMs); fix(gps, lat, lon); };

  it('20 s-intervallet sparar osynkade punkter (inte bara pagehide)', async () => {
    vi.useRealTimers(); vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] }); vi.setSystemTime(NU);
    const gps = skapaGpsLive();
    const m = montera({ korvyActive: true, valtObjekt: OBJ, hyttRoll: 'skordare', testlage: false }, gps);
    await vanta(); await gor(() => fix(gps, 56.3, 14.4)); await vanta();
    await gor(() => fix30(gps, 56.3004, 14.4, 30000)); await gor(() => fix30(gps, 56.3010, 14.4, 60000));
    expect(append().length).toBe(0);
    await act(async () => { vi.advanceTimersByTime(20000); await Promise.resolve(); await Promise.resolve(); });
    expect(append().length).toBe(1);
    expect(m.h.refs!.synced.current).toBe(3);
  });

  it('en start som avbryts medan den återupptog raden lämnar den INTE som "recording"', async () => {
    db.befintlig = { id: 'rad-1', points: [{ lat: 56.2, lng: 14.3, tid: '2026-12-10T09:00:00.000Z' }] };
    let slapp!: () => void; db.gateRecording = new Promise<void>((r) => { slapp = r; });
    const gps = skapaGpsLive();
    const m = montera({ korvyActive: true, valtObjekt: OBJ, hyttRoll: 'skordare', testlage: false }, gps);
    await vanta();                                  // stoppad i update(recording)
    m.ändra({ korvyActive: false }); await vanta(); // körvyn stängs medan raden återupptas
    slapp(); await vanta(); await vanta();
    const u = updates().filter((x) => x.eq?.[1] === 'rad-1').map((x) => x.body.status);
    expect(u[u.length - 1]).toBe('completed');
  });

  it('byte av objekt: det gamla spåret avslutas och nästa loggas på det nya objektet', async () => {
    const gps = skapaGpsLive();
    const m = montera({ korvyActive: true, valtObjekt: OBJ, hyttRoll: 'skordare', testlage: false }, gps);
    await vanta(); await gor(() => fix(gps, 56.3, 14.4)); await vanta();
    m.ändra({ valtObjekt: { id: 'obj-2', maskin_id: 'R64428' } }); await vanta();
    expect(updates().some((u) => u.body.status === 'completed' && u.eq?.[1] === 'rad-ny')).toBe(true);
    expect(m.h.refs!.ctx.current?.objektId).toBe('obj-2');
  });

  it('spåret märks med ENHETENS maskin (inte objektets) — maskindatorns val är auktoritativt', async () => {
    const gps = skapaGpsLive();
    const m = montera({ korvyActive: true, valtObjekt: { id: 'obj-1', maskin_id: 'PONS-ANNAN' }, hyttRoll: 'skordare', testlage: false }, gps);
    await vanta(); await gor(() => fix(gps, 56.3, 14.4)); await vanta();
    expect(m.h.refs!.ctx.current.maskinId).toBe('R64428');
    expect(inserts()[0].body.maskin_id).toBe('R64428');
  });

  it('ackumuleringen väntar tills resume-kollen är klar (ingen race: ingen insert innan dagens rad är läst)', async () => {
    let slapp!: () => void; db.gateSelect = new Promise<void>((r) => { slapp = r; });
    const gps = skapaGpsLive();
    const m = montera({ korvyActive: true, valtObjekt: OBJ, hyttRoll: 'skordare', testlage: false }, gps);
    await vanta();
    expect(m.h.refs!.initKlar.current).toBe(false);
    await gor(() => fix(gps, 56.3, 14.4)); await vanta();
    expect(inserts().length).toBe(0); expect(m.h.refs!.points.current.length).toBe(0);
    slapp(); await vanta();
    expect(m.h.refs!.initKlar.current).toBe(true);
  });

  it('medan spåret förseglas tas inga punkter emot — även en giltig fix (tillräckligt långsam för GPS-vakten)', async () => {
    const gps = skapaGpsLive();
    const m = montera({ korvyActive: true, valtObjekt: OBJ, hyttRoll: 'skordare', testlage: false }, gps);
    await vanta(); await gor(() => fix(gps, 56.3, 14.4)); await vanta();
    m.h.sealing!.current = true;
    const n0 = m.h.refs!.points.current.length;
    await gor(() => fix30(gps, 56.3004, 14.4, 30000));
    expect(m.h.refs!.points.current.length).toBe(n0);
    m.h.sealing!.current = false;
    await gor(() => fix30(gps, 56.3008, 14.4, 60000));
    expect(m.h.refs!.points.current.length).toBe(n0 + 1);
  });

  it('samma fix igen efter en stund (bara noggrannheten ändras) ger ingen dubbelpunkt', async () => {
    const gps = skapaGpsLive();
    const m = montera({ korvyActive: true, valtObjekt: OBJ, hyttRoll: 'skordare', testlage: false }, gps);
    await vanta(); await gor(() => fix(gps, 56.3, 14.4)); await vanta();
    const n0 = m.h.refs!.points.current.length;
    vi.setSystemTime(NU + 30000);
    await gor(() => gps.satt({ noggrannhet: 6 }));
    expect(m.h.refs!.points.current.length).toBe(n0);
  });

  it('tiden på punkten är VERKLIG tid (datorns klocka + uppmätt avvikelse mot servern), inte datorns klocka', async () => {
    const { sattKlockaForTest, aterstallKlocka } = await import('../serverKlocka');
    sattKlockaForTest(4 * 60 * 1000);   // datorn går 4 min FÖRE (Giant 2026-10-08) → verklig tid = datorns + offset
    try {
      const gps = skapaGpsLive();
      const m = montera({ korvyActive: true, valtObjekt: OBJ, hyttRoll: 'skordare', testlage: false }, gps);
      await vanta(); await gor(() => fix(gps, 56.3, 14.4)); await vanta();
      expect(inserts()[0].body.points[0].tid).toBe(new Date(NU + 4 * 60 * 1000).toISOString());
      expect(m.h.refs!.points.current[0].tid).toBe(new Date(NU + 4 * 60 * 1000).toISOString());
    } finally { aterstallKlocka(); }
  });
});
