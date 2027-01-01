// @vitest-environment jsdom
// Testläge, maskinläge och enhetens roll (steg 4N-2 del 2, flyttat ordagrant ur components/planering/PlannerKarna.tsx):
// maskinläge = serial-GPS ELLER testläge ELLER en vald maskin; testlageAktivRef följer testläget (och kan sättas synkront av sidan);
// rollen kommer ur registret och bara för en vald maskin; enhetRollRef är alltid aktuell.
import { afterEach, describe, expect, it } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { useMaskinLage } from './useMaskinLage';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let roots: Root[] = [];
afterEach(() => { for (const r of roots) { try { act(() => r.unmount()); } catch { /* */ } } roots = []; });

const REGISTER = [
  { maskin_id: 'A130743', maskin_typ: 'Forwarder' },
  { maskin_id: 'R64428', maskin_typ: 'Harvester' },
  { maskin_id: 'X1', maskin_typ: 'Okänd' },
] as any;

type In = { serialGpsAktiv: boolean; enhetMaskinId: string | null; dimMaskiner: any };
function kor(inp: In) {
  const ut: { v: ReturnType<typeof useMaskinLage> | null; renderingar: ReturnType<typeof useMaskinLage>[]; aktivVidForstaRender?: boolean } = { v: null, renderingar: [] };
  let satt: (i: In) => void = () => {};
  function T({ i }: { i: In }) { const v = useMaskinLage(i); ut.v = v; ut.renderingar.push(v); if (ut.aktivVidForstaRender === undefined) ut.aktivVidForstaRender = v.testlageAktivRef.current; return null; }
  const el = document.createElement('div'); const r = createRoot(el); roots.push(r);
  act(() => { r.render(<T i={inp} />); });
  satt = (i) => act(() => { r.render(<T i={i} />); });
  return { ut, satt };
}

describe('useMaskinLage — maskinläge', () => {
  it('ingen serial-GPS, ingen maskin, inget testläge: inte maskinläge', () => {
    const { ut } = kor({ serialGpsAktiv: false, enhetMaskinId: null, dimMaskiner: REGISTER });
    expect(ut.v!.maskinlage).toBe(false);
    expect(ut.v!.testlage).toBeNull();
    expect(ut.v!.testlageAktivRef.current).toBe(false);
    expect(ut.aktivVidForstaRender).toBe(false);   // också i första renderingen, före effekten — DB-skrivningar får inte spärras av en gissning
  });
  it('serial-GPS ger maskinläge även utan maskin', () => {
    expect(kor({ serialGpsAktiv: true, enhetMaskinId: null, dimMaskiner: REGISTER }).ut.v!.maskinlage).toBe(true);
  });
  it('en vald maskin ger maskinläge (också med tappad serial-GPS); en blank maskin gör det inte', () => {
    expect(kor({ serialGpsAktiv: false, enhetMaskinId: 'A130743', dimMaskiner: REGISTER }).ut.v!.maskinlage).toBe(true);
    expect(kor({ serialGpsAktiv: false, enhetMaskinId: '  ', dimMaskiner: REGISTER }).ut.v!.maskinlage).toBe(false);
  });
  it('testläget ger maskinläge och aktiv-flaggan följer det', () => {
    const { ut } = kor({ serialGpsAktiv: false, enhetMaskinId: null, dimMaskiner: REGISTER });
    expect(ut.v!.maskinlage).toBe(false);
    act(() => { ut.v!.setTestlage({ maskinId: 'A130743', etikett: 'A130743' }); });
    expect(ut.v!.testlage).toEqual({ maskinId: 'A130743', etikett: 'A130743' });
    expect(ut.v!.maskinlage).toBe(true);
    expect(ut.v!.testlageAktivRef.current).toBe(true);
    act(() => { ut.v!.setTestlage(null); });
    expect(ut.v!.maskinlage).toBe(false);
    expect(ut.v!.testlageAktivRef.current).toBe(false);
  });
  it('sidan kan sätta aktiv-flaggan synkront före state (startaVisaSomMaskin) — effekten ändrar den inte tillbaka förrän testläget faktiskt finns', () => {
    const { ut } = kor({ serialGpsAktiv: false, enhetMaskinId: null, dimMaskiner: REGISTER });
    ut.v!.testlageAktivRef.current = true;
    expect(ut.v!.testlageAktivRef.current).toBe(true);
    act(() => { ut.v!.setTestlage({ maskinId: 'R64428', etikett: 'R64428' }); });
    expect(ut.v!.testlageAktivRef.current).toBe(true);
  });
});

describe('useMaskinLage — enhetens roll', () => {
  it('rollen kommer ur registret (aldrig en reserv)', () => {
    expect(kor({ serialGpsAktiv: false, enhetMaskinId: 'A130743', dimMaskiner: REGISTER }).ut.v!.enhetRoll).toBe('skotare');
    expect(kor({ serialGpsAktiv: false, enhetMaskinId: 'R64428', dimMaskiner: REGISTER }).ut.v!.enhetRoll).toBe('skordare');
  });
  it('okänd typ, maskin som saknas i registret och ingen maskin ger null', () => {
    expect(kor({ serialGpsAktiv: false, enhetMaskinId: 'X1', dimMaskiner: REGISTER }).ut.v!.enhetRoll).toBeNull();
    expect(kor({ serialGpsAktiv: false, enhetMaskinId: 'ZZ', dimMaskiner: REGISTER }).ut.v!.enhetRoll).toBeNull();
    expect(kor({ serialGpsAktiv: true, enhetMaskinId: null, dimMaskiner: REGISTER }).ut.v!.enhetRoll).toBeNull();
  });
  it('registret som laddas om ger rollen först när maskinen finns i det', () => {
    const { ut, satt } = kor({ serialGpsAktiv: false, enhetMaskinId: 'A130743', dimMaskiner: [] });
    expect(ut.v!.enhetRoll).toBeNull();
    satt({ serialGpsAktiv: false, enhetMaskinId: 'A130743', dimMaskiner: REGISTER });
    expect(ut.v!.enhetRoll).toBe('skotare');
  });
  it('enhetRollRef är alltid aktuell redan i samma rendering', () => {
    const { ut, satt } = kor({ serialGpsAktiv: false, enhetMaskinId: 'A130743', dimMaskiner: REGISTER });
    expect(ut.v!.enhetRollRef.current).toBe('skotare');
    satt({ serialGpsAktiv: false, enhetMaskinId: 'R64428', dimMaskiner: REGISTER });
    expect(ut.v!.enhetRollRef.current).toBe('skordare');
    expect(ut.renderingar[ut.renderingar.length - 1].enhetRollRef.current).toBe('skordare');
  });
  it('refarna och setTestlage är stabila mellan renderingar', () => {
    const { ut, satt } = kor({ serialGpsAktiv: false, enhetMaskinId: 'A130743', dimMaskiner: REGISTER });
    const a = ut.renderingar[0];
    satt({ serialGpsAktiv: false, enhetMaskinId: 'A130743', dimMaskiner: REGISTER });
    const b = ut.renderingar[ut.renderingar.length - 1];
    expect(b.testlageAktivRef).toBe(a.testlageAktivRef);
    expect(b.enhetRollRef).toBe(a.enhetRollRef);
    expect(b.setTestlage).toBe(a.setTestlage);
  });
});
