// @vitest-environment jsdom
// Minikartans koppling mot sidan (steg 3E-3, flyttad ordagrant ur components/planering/PlannerKarna.tsx): vilken maskin minikartan gäller, vad som är tillåtet, vilka gränser varningarna ritas mot,
// vad "Stora kartan" och "maskinen börjar köra" gör, och att kort ritas i det fönster föraren tittar på. useMinikarta själv har egna tester (useMinikarta.test.ts).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';

const anrop: any[] = [];
let minivarde: any = { kartaIMini: false, handtag: null, mojlig: true };
vi.mock('@/lib/hooks/useMinikarta', () => ({ useMinikarta: (p: any) => { anrop.push(p); return minivarde; } }));
import { useMinikartaKoppling } from './useMinikartaKoppling';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let roots: Root[] = [];
afterEach(() => { for (const r of roots) { try { act(() => r.unmount()); } catch { /* */ } } roots = []; anrop.length = 0; minivarde = { kartaIMini: false, handtag: null, mojlig: true }; });

function bas(d: any = {}) {
  return {
    testlage: null, enhetMaskinId: 'R64428', maskinSomParam: null, maskinlage: true, mapInstanceRef: { current: { id: 'karta' } }, mapLibreReady: true, korvyActive: true, valtObjekt: { id: 'o1' },
    gps: {} as any, larm: { larmNu: () => [] } as any, traktdelDelar: [{ ringLatLon: [{ lat: 1, lon: 2 }] }], markers: [] as any[], svgToLatLon: (x: number, y: number) => ({ lat: y, lon: x }),
    aterFoljKarta: vi.fn(), setMaskinMenyOppen: vi.fn(), stangTraktKort: vi.fn(), setMarkerMenuOpen: vi.fn(), miniOppenRef: { current: false }, miniFonsterOppetRef: { current: false }, korspTjEff: { skordare: 'mellan', skotare: 'mellan' },
    ...d,
  };
}
function kor(p: any) {
  const el = document.createElement('div'); const root = createRoot(el); roots.push(root);
  let ut: any;
  function H() { ut = useMinikartaKoppling(p); return null; }
  act(() => root.render(<H />));
  return () => ut;
}
const sista = () => anrop[anrop.length - 1];

describe('vad minikartan får', () => {
  it('tillåts i maskinläget och i testläget via ?som=, annars inte; körvyn gäller bara med ett valt objekt', () => {
    kor(bas()); expect(sista().tillatet).toBe(true);
    kor(bas({ maskinlage: false, maskinSomParam: 'A130743' })); expect(sista().tillatet).toBe(true);
    kor(bas({ maskinlage: false, maskinSomParam: null })); expect(sista().tillatet).toBe(false);
    kor(bas({ valtObjekt: null })); expect(sista().korvyActive).toBe(false);
    kor(bas({ korvyActive: false })); expect(sista().korvyActive).toBe(false);
    kor(bas()); expect(sista().korvyActive).toBe(true);
  });
  it('maskinen är testlägets (admin som maskin) före enhetens, och testläget flaggas', () => {
    kor(bas({ testlage: { maskinId: 'PONS20SDJAA270231' } })); expect(sista().maskinId).toBe('PONS20SDJAA270231'); expect(sista().testlage).toBe(true);
    kor(bas()); expect(sista().maskinId).toBe('R64428'); expect(sista().testlage).toBe(false);
    kor(bas({ enhetMaskinId: null })); expect(sista().maskinId).toBeNull();
  });
  it('kartan läses vid anropet, inte vid första renderingen', () => {
    const p = bas(); kor(p);
    expect(sista().karta()).toEqual({ id: 'karta' });
    p.mapInstanceRef.current = { id: 'ny' };
    expect(sista().karta()).toEqual({ id: 'ny' });
  });
});

describe('gränserna varningarna ritas mot', () => {
  it('Vidas traktdelar och egna traktgränser (minst tre punkter) som lat/lon-ringar; andra linjer och korta gränser räknas inte', () => {
    const egen = { isLine: true, lineType: 'boundary', path: [{ x: 1, y: 2 }, { x: 3, y: 4 }, { x: 5, y: 6 }] };
    const kort = { isLine: true, lineType: 'boundary', path: [{ x: 1, y: 2 }, { x: 3, y: 4 }] };
    const vag = { isLine: true, lineType: 'mainRoad', path: [{ x: 1, y: 2 }, { x: 3, y: 4 }, { x: 5, y: 6 }] };
    kor(bas({ markers: [egen, kort, vag] }));
    expect(sista().granser).toEqual([[{ lat: 1, lon: 2 }], [{ lat: 2, lon: 1 }, { lat: 4, lon: 3 }, { lat: 6, lon: 5 }]]);
  });
});

describe('knapparna i minifönstret', () => {
  it('Stora kartan stänger maskinlådan och sätter tillbaka följet; maskinen som börjar köra stänger kortet i minifönstret', () => {
    const p = bas(); kor(p);
    sista().tillStora();
    expect(p.setMaskinMenyOppen).toHaveBeenCalledWith(false);
    expect(p.aterFoljKarta).toHaveBeenCalledTimes(1);
    sista().borjadeKora();
    expect(p.stangTraktKort).toHaveBeenCalledTimes(1);
    expect(p.setMarkerMenuOpen).toHaveBeenCalledWith(null);
    sista().aterFolj();
    expect(p.aterFoljKarta).toHaveBeenCalledTimes(2);
  });
  it('flaggorna och tjockleken är sidans egna', () => {
    const p = bas(); kor(p);
    expect(sista().flagga).toBe(p.miniOppenRef); expect(sista().fonsterOppet).toBe(p.miniFonsterOppetRef); expect(sista().tjocklek).toBe(p.korspTjEff);
  });
});

describe('kort i rätt fönster', () => {
  it('kortPortal ritar i minifönstret när kartan ligger där, annars på plats', () => {
    const dok = document.implementation.createHTMLDocument('mini');
    const nod = 'kort';
    const normal = kor(bas());
    expect(normal().kortPortal(nod)).toBe(nod);
    minivarde = { kartaIMini: true, handtag: { doc: dok }, mojlig: true };
    const mini = kor(bas());
    const r: any = mini().kortPortal(nod);
    expect(r).not.toBe(nod);
    expect(r.containerInfo ?? r.props?.container ?? r).toBeTruthy();
    expect((r as any).containerInfo).toBe(dok.body);
    minivarde = { kartaIMini: true, handtag: null, mojlig: true };
    expect(kor(bas())().kortPortal(nod)).toBe(nod);
    minivarde = { kartaIMini: false, handtag: { doc: dok }, mojlig: true };   // fönstret öppet men kartan i stora → kortet på plats
    expect(kor(bas())().kortPortal(nod)).toBe(nod);
  });
});
