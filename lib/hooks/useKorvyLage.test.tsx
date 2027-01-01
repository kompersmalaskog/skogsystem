// @vitest-environment jsdom
// Körvyns läge och roll (steg 4N-2 del 3, flyttat ordagrant ur components/planering/PlannerKarna.tsx): körvyn startas bara via startaKorvy och bara i en maskin (4N-0b),
// rollen är admins val före tilldelningen, målbildsrollen börjar med enhetens maskin, och återgången efter auto-omladdning väntar tills maskinläget är känt.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { useKorvyLage, type KorvyLageIn } from './useKorvyLage';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let roots: Root[] = [];
afterEach(() => { for (const r of roots) { try { act(() => r.unmount()); } catch { /* */ } } roots = []; });

type Ut = ReturnType<typeof useKorvyLage>;
const grund = (over: Partial<KorvyLageIn> = {}): KorvyLageIn => ({ maskinlage: true, maskinSomParam: null, minRoll: null, enhetRoll: null, setValtObjekt: () => {}, ...over });

function kor(inp: KorvyLageIn) {
  const ut: { v: Ut | null; antal: number } = { v: null, antal: 0 };
  function T({ i }: { i: KorvyLageIn }) { ut.v = useKorvyLage(i); ut.antal++; return null; }
  const el = document.createElement('div'); const r = createRoot(el); roots.push(r);
  act(() => { r.render(<T i={inp} />); });
  return { ut, satt: (i: KorvyLageIn) => act(() => { r.render(<T i={i} />); }) };
}

describe('useKorvyLage — körvyn startas bara i en maskin', () => {
  it('startaKorvy utan maskinläge och utan ?som= startar inget och svarar false', () => {
    const { ut } = kor(grund({ maskinlage: false }));
    let svar = true; act(() => { svar = ut.v!.startaKorvy(); });
    expect(svar).toBe(false);
    expect(ut.v!.korvyActive).toBe(false);
  });
  it('startaKorvy i maskinläge startar körvyn och svarar true', () => {
    const { ut } = kor(grund());
    let svar = false; act(() => { svar = ut.v!.startaKorvy(); });
    expect(svar).toBe(true);
    expect(ut.v!.korvyActive).toBe(true);
  });
  it('?som= räcker (testläget) även utan maskinläge', () => {
    const { ut } = kor(grund({ maskinlage: false, maskinSomParam: 'A130743' }));
    act(() => { ut.v!.startaKorvy(); });
    expect(ut.v!.korvyActive).toBe(true);
  });
  it('en tom ?som= räknas inte', () => {
    const { ut } = kor(grund({ maskinlage: false, maskinSomParam: '  ' }));
    act(() => { ut.v!.startaKorvy(); });
    expect(ut.v!.korvyActive).toBe(false);
  });
  it('refen följer maskinläget i renderingen (aktuell samma bildruta som maskinläget slås på)', () => {
    const { ut, satt } = kor(grund({ maskinlage: false }));
    expect(ut.v!.korvyFarStartaRef.current).toBe(false);
    satt(grund({ maskinlage: true }));
    expect(ut.v!.korvyFarStartaRef.current).toBe(true);
  });
});

describe('useKorvyLage — oppnaKorvyPa', () => {
  it('sätter objektet, admins roll och startar körvyn', () => {
    const setValtObjekt = vi.fn();
    const { ut } = kor(grund({ setValtObjekt }));
    const obj = { id: 'o1' };
    act(() => { ut.v!.oppnaKorvyPa(obj, 'skotare'); });
    expect(setValtObjekt).toHaveBeenCalledWith(obj);
    expect(ut.v!.korvyForceRoll).toBe('skotare');
    expect(ut.v!.korvyActive).toBe(true);
  });
  it('ändrar inget utan maskinläge', () => {
    const setValtObjekt = vi.fn();
    const { ut } = kor(grund({ maskinlage: false, setValtObjekt }));
    act(() => { ut.v!.oppnaKorvyPa({ id: 'o1' }, 'skordare'); });
    expect(setValtObjekt).not.toHaveBeenCalled();
    expect(ut.v!.korvyForceRoll).toBeNull();
    expect(ut.v!.korvyActive).toBe(false);
  });
  it('ändrar inget utan objekt', () => {
    const setValtObjekt = vi.fn();
    const { ut } = kor(grund({ setValtObjekt }));
    act(() => { ut.v!.oppnaKorvyPa(null, 'skordare'); });
    expect(setValtObjekt).not.toHaveBeenCalled();
    expect(ut.v!.korvyActive).toBe(false);
  });
});

describe('useKorvyLage — rollerna', () => {
  it('skotarKorvy: bara när körvyn är igång; admins roll går före tilldelningen', () => {
    const a = kor(grund({ minRoll: 'skotare' }));
    expect(a.ut.v!.skotarKorvy).toBe(false);   // körvyn av
    act(() => { a.ut.v!.startaKorvy(); });
    expect(a.ut.v!.skotarKorvy).toBe(true);    // tilldelad skotare
    act(() => { a.ut.v!.setKorvyForceRoll('skordare'); });
    expect(a.ut.v!.skotarKorvy).toBe(false);   // admin visar som skördare
    const b = kor(grund({ minRoll: 'skordare' }));
    act(() => { b.ut.v!.startaKorvy(); b.ut.v!.setKorvyForceRoll('skotare'); });
    expect(b.ut.v!.skotarKorvy).toBe(true);    // admin visar som skotare trots skördartilldelning
  });
  it('skotarKorvy utan tilldelning och utan val är false', () => {
    const { ut } = kor(grund());
    act(() => { ut.v!.startaKorvy(); });
    expect(ut.v!.skotarKorvy).toBe(false);
  });
  it('hyttRoll: admins val före tilldelningen, annars tilldelningen, annars null', () => {
    const { ut } = kor(grund({ minRoll: 'skotare' }));
    expect(ut.v!.hyttRoll).toBe('skotare');
    act(() => { ut.v!.setKorvyForceRoll('skordare'); });
    expect(ut.v!.hyttRoll).toBe('skordare');
    expect(kor(grund()).ut.v!.hyttRoll).toBeNull();
  });
  it('malbildRoll: enhetens maskin först, sedan admins val, sedan tilldelningen, annars null', () => {
    const { ut, satt } = kor(grund({ enhetRoll: 'skotare', minRoll: 'skordare' }));
    expect(ut.v!.malbildRoll).toBe('skotare');
    act(() => { ut.v!.setKorvyForceRoll('skordare'); });
    expect(ut.v!.malbildRoll).toBe('skotare');   // enhetens maskin trumfar admins val
    satt(grund({ enhetRoll: null, minRoll: 'skotare' }));
    expect(ut.v!.malbildRoll).toBe('skordare');  // admins val före tilldelningen
    const c = kor(grund({ minRoll: 'skotare' }));
    expect(c.ut.v!.malbildRoll).toBe('skotare');
    expect(kor(grund()).ut.v!.malbildRoll).toBeNull();
  });
});

describe('useKorvyLage — återgång efter auto-omladdning', () => {
  it('väntar tills maskinläget är känt: utan maskinläge händer ingenting, sedan startar körvyn med den sparade rollen', () => {
    const { ut, satt } = kor(grund({ maskinlage: false }));
    act(() => { ut.v!.setKorvyAterstall({ roll: 'skotare' }); });
    expect(ut.v!.korvyActive).toBe(false);
    expect(ut.v!.korvyForceRoll).toBeNull();
    satt(grund({ maskinlage: true }));
    expect(ut.v!.korvyActive).toBe(true);
    expect(ut.v!.korvyForceRoll).toBe('skotare');
  });
  it('utan sparad roll startas körvyn men rollen rörs inte, och återställningen tas bort efteråt (ingen omstart när körvyn stängts)', () => {
    const { ut } = kor(grund());
    act(() => { ut.v!.setKorvyAterstall({ roll: null }); });
    expect(ut.v!.korvyActive).toBe(true);
    expect(ut.v!.korvyForceRoll).toBeNull();
    act(() => { ut.v!.setKorvyActive(false); });
    expect(ut.v!.korvyActive).toBe(false);   // effekten körde en gång, den ligger inte kvar och startar om
  });
  it('utan maskinläge och utan ?som= startas aldrig körvyn av en återställning', () => {
    const { ut } = kor(grund({ maskinlage: false, maskinSomParam: null }));
    act(() => { ut.v!.setKorvyAterstall({ roll: 'skordare' }); });
    expect(ut.v!.korvyActive).toBe(false);
  });
});
