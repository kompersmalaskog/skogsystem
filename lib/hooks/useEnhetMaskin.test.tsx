// @vitest-environment jsdom
// Enhetens maskin och maskinfrågans tillstånd (steg 4N-2 del 1, flyttat ordagrant ur components/planering/PlannerKarna.tsx):
// localStorage läses i en effekt (inte i useState-initializern), "läst"-flaggan sätts sist, sessionens "Till appen" och ?valjmaskin=1 läses,
// och valjEnhetMaskin sparar valet på enheten OCH i state.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { useEnhetMaskin } from './useEnhetMaskin';
import { ENHET_MASKIN_KEY, ENHET_MASKIN_ANDRAD } from '../enhetMaskin';
import { FRAGA_HOPPAD_NYCKEL } from '../appStart';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let roots: Root[] = [];
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); window.history.replaceState(null, '', '/planering'); });
afterEach(() => { for (const r of roots) { try { act(() => r.unmount()); } catch { /* */ } } roots = []; });

function kor() {
  const ut: { v: ReturnType<typeof useEnhetMaskin> | null; renderingar: ReturnType<typeof useEnhetMaskin>[] } = { v: null, renderingar: [] };
  function T() { const v = useEnhetMaskin(); ut.v = v; ut.renderingar.push(v); return null; }
  const el = document.createElement('div'); const r = createRoot(el); roots.push(r);
  act(() => { r.render(<T />); });
  return ut;
}

describe('useEnhetMaskin', () => {
  it('första renderingen: ingen maskin och inte läst (frågan får inte blinka till), därefter läst', () => {
    localStorage.setItem(ENHET_MASKIN_KEY, 'A130743');
    const ut = kor();
    expect(ut.renderingar[0].enhetMaskinId).toBeNull();
    expect(ut.renderingar[0].enhetMaskinLast).toBe(false);
    expect(ut.v!.enhetMaskinId).toBe('A130743');
    expect(ut.v!.enhetMaskinLast).toBe(true);
  });
  it('enhet utan maskin: null men läst', () => {
    const ut = kor();
    expect(ut.v!.enhetMaskinId).toBeNull();
    expect(ut.v!.enhetMaskinLast).toBe(true);
  });
  it('"Till appen" tidigare i sessionen läses ur sessionStorage', () => {
    sessionStorage.setItem(FRAGA_HOPPAD_NYCKEL, '1');
    expect(kor().v!.maskinFragaHoppad).toBe(true);
  });
  it('en annan sessionsflagga än "1" räknas inte', () => {
    sessionStorage.setItem(FRAGA_HOPPAD_NYCKEL, '0');
    expect(kor().v!.maskinFragaHoppad).toBe(false);
    expect(kor().v!.valjMaskinBegard).toBe(false);
  });
  it('?valjmaskin=1 begär frågan även utan serial-GPS', () => {
    window.history.replaceState(null, '', '/planering?valjmaskin=1');
    expect(kor().v!.valjMaskinBegard).toBe(true);
  });
  it('valjEnhetMaskin sparar på enheten, anmäler det och uppdaterar state', () => {
    const ut = kor();
    let anmalt = 0; const lyss = () => { anmalt++; };
    window.addEventListener(ENHET_MASKIN_ANDRAD, lyss);
    act(() => { ut.v!.valjEnhetMaskin('R64428'); });
    window.removeEventListener(ENHET_MASKIN_ANDRAD, lyss);
    expect(localStorage.getItem(ENHET_MASKIN_KEY)).toBe('R64428');
    expect(ut.v!.enhetMaskinId).toBe('R64428');
    expect(anmalt).toBe(1);
  });
  it('valjEnhetMaskin(null) rensar enhetens maskin', () => {
    localStorage.setItem(ENHET_MASKIN_KEY, 'A130743');
    const ut = kor();
    act(() => { ut.v!.valjEnhetMaskin(null); });
    expect(localStorage.getItem(ENHET_MASKIN_KEY)).toBeNull();
    expect(ut.v!.enhetMaskinId).toBeNull();
  });
  it('setEnhetMaskinIdState sätter bara state — localStorage rörs inte (testläget)', () => {
    const ut = kor();
    act(() => { ut.v!.setEnhetMaskinIdState('PONS20SDJAA270231'); });
    expect(ut.v!.enhetMaskinId).toBe('PONS20SDJAA270231');
    expect(localStorage.getItem(ENHET_MASKIN_KEY)).toBeNull();
  });
  it('setValjMaskinBegard(false) stänger begäran', () => {
    window.history.replaceState(null, '', '/planering?valjmaskin=1');
    const ut = kor();
    act(() => { ut.v!.setValjMaskinBegard(false); });
    expect(ut.v!.valjMaskinBegard).toBe(false);
  });
  it('valjEnhetMaskin är stabil mellan renderingar, också när maskinen byts', () => {
    const ut = kor();
    const a = ut.v!.valjEnhetMaskin;
    act(() => { ut.v!.setValjMaskinBegard(true); });
    expect(ut.v!.valjEnhetMaskin).toBe(a);
    act(() => { ut.v!.valjEnhetMaskin('R64428'); });
    expect(ut.v!.valjEnhetMaskin).toBe(a);
  });
});
