// @vitest-environment jsdom
// "Öppna som maskin" (/maskin?som=…, steg 4N-2 del 1, flyttat ordagrant ur components/planering/PlannerKarna.tsx): beslutet byggs av sidans roll och maskinregister,
// och väntar max VANTA_MAX_MS innan det blir ett ärligt fel i stället för en evig logga.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { useMaskinSom } from './useMaskinSom';
import { MaskinSomContext } from '../maskinSomContext';
import { VANTA_MAX_MS } from '../maskinSom';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let roots: Root[] = [];
afterEach(() => { vi.useRealTimers(); for (const r of roots) { try { act(() => r.unmount()); } catch { /* */ } } roots = []; });

type In = { medarbetareLaddar: boolean; roll: string | null; dimMaskiner: { maskin_id: string }[] };
function kor(som: string | null, i: In) {
  const ut: { v: ReturnType<typeof useMaskinSom> | null } = { v: null };
  function T(p: In) { ut.v = useMaskinSom(p); return null; }
  const el = document.createElement('div'); const r = createRoot(el); roots.push(r);
  const rita = (p: In) => act(() => { r.render(<MaskinSomContext.Provider value={som}><T {...p} /></MaskinSomContext.Provider>); });
  rita(i);
  return { ut, rita };
}
const REG = [{ maskin_id: 'A130743' }, { maskin_id: 'PONS20SDJAA270231' }];

describe('useMaskinSom', () => {
  it('utan ?som= → ingen (vanliga appen)', () => {
    const { ut } = kor(null, { medarbetareLaddar: false, roll: 'admin', dimMaskiner: REG });
    expect(ut.v!.maskinSomParam).toBeNull();
    expect(ut.v!.maskinSomBeslut.typ).toBe('ingen');
  });
  it('admin + känd maskin → tillåt', () => {
    const { ut } = kor('A130743', { medarbetareLaddar: false, roll: 'admin', dimMaskiner: REG });
    expect(ut.v!.maskinSomBeslut).toEqual({ typ: 'tillat', maskinId: 'A130743' });
  });
  it('förare → avvisa direkt, utan att vänta på maskinregistret', () => {
    const { ut } = kor('A130743', { medarbetareLaddar: false, roll: 'forare', dimMaskiner: [] });
    expect(ut.v!.maskinSomBeslut).toEqual({ typ: 'avvisa', skal: 'ejAdmin' });
  });
  it('okänd maskin → avvisa', () => {
    const { ut } = kor('FINNS-EJ', { medarbetareLaddar: false, roll: 'admin', dimMaskiner: REG });
    expect(ut.v!.maskinSomBeslut).toEqual({ typ: 'avvisa', skal: 'okandMaskin' });
  });
  it('tomt maskinregister (ej laddat) → vänta', () => {
    const { ut } = kor('A130743', { medarbetareLaddar: false, roll: 'admin', dimMaskiner: [] });
    expect(ut.v!.maskinSomBeslut.typ).toBe('vanta');
  });
  it('roll laddas → vänta; efter VANTA_MAX_MS ärligt fel i stället för evig logga', () => {
    vi.useFakeTimers();
    const { ut } = kor('A130743', { medarbetareLaddar: true, roll: null, dimMaskiner: [] });
    expect(ut.v!.maskinSomBeslut.typ).toBe('vanta');
    act(() => { vi.advanceTimersByTime(VANTA_MAX_MS - 1); });
    expect(ut.v!.maskinSomBeslut.typ).toBe('vanta');
    act(() => { vi.advanceTimersByTime(1); });
    expect(ut.v!.maskinSomBeslut).toEqual({ typ: 'avvisa', skal: 'laddningMisslyckades' });
  });
  it('ingen väntetimer utan ?som=', () => {
    vi.useFakeTimers();
    const { ut } = kor(null, { medarbetareLaddar: true, roll: null, dimMaskiner: [] });
    expect(vi.getTimerCount()).toBe(0);
    act(() => { vi.advanceTimersByTime(VANTA_MAX_MS * 3); });
    expect(ut.v!.maskinSomBeslut.typ).toBe('ingen');
    expect(vi.getTimerCount()).toBe(0);
  });
  it('registret kommer före tidsgränsen → tillåt (väntan blir aldrig ett fel)', () => {
    vi.useFakeTimers();
    const { ut, rita } = kor('A130743', { medarbetareLaddar: false, roll: 'admin', dimMaskiner: [] });
    act(() => { vi.advanceTimersByTime(VANTA_MAX_MS / 2); });
    rita({ medarbetareLaddar: false, roll: 'admin', dimMaskiner: REG });
    expect(ut.v!.maskinSomBeslut).toEqual({ typ: 'tillat', maskinId: 'A130743' });
  });
  it('timern städas när ?som= försvinner/avmonteras', () => {
    vi.useFakeTimers();
    const { ut } = kor('A130743', { medarbetareLaddar: true, roll: null, dimMaskiner: [] });
    expect(vi.getTimerCount()).toBe(1);
    act(() => { roots[0].unmount(); }); roots = [];
    expect(vi.getTimerCount()).toBe(0);
    void ut;
  });
});
