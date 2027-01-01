// @vitest-environment jsdom
// useKartLagerVal (steg 4N-1 del 2, flyttat ordagrant ur components/planering/PlannerKarna.tsx): skyddslagren, Klar-symbolerna, dampaPa/hogarPa och lagervisningen
// tillsammans, mot en fake-karta. Samma regler som de tre hooksen hade var för sig — här bevisas att de hänger ihop med rätt indata.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { useKartLagerVal } from './useKartLagerVal';
import { hamtaSlackta, sparaSlackta } from '../korvySkyddslager';
import { SKOTAR_HOGAR_ID } from '../skotarHogar';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

function fakeKarta(ids: string[]) {
  const lager = new Map<string, Record<string, any>>(ids.map((id) => [id, {}]));
  return {
    lager,
    getLayer: (id: string) => (lager.has(id) ? { id } : undefined),
    setLayoutProperty: (id: string, p: string, v: any) => { const l = lager.get(id); if (!l) throw new Error('inget lager ' + id); l[p] = v; },
    vis: (id: string) => lager.get(id)?.visibility,
  };
}
type Karta = ReturnType<typeof fakeKarta>;

type Indata = Parameters<typeof useKartLagerVal>[0];
let roots: Root[] = [];
function montera(p0: Indata) {
  const el = document.createElement('div');
  const root = createRoot(el); roots.push(root);
  const h = { p: p0, ut: undefined as unknown as ReturnType<typeof useKartLagerVal> };
  function Harness() { h.ut = useKartLagerVal(h.p); return null; }
  const rita = () => act(() => { root.render(<Harness />); });
  rita();
  return { h, byt: (d: Partial<Indata>) => { h.p = { ...h.p, ...d }; rita(); } };
}
const ids = ['wms-layer-nyckelbiotoper', 'wms-layer-vattenskydd', 'wms-layer-natura2000', 'hogar-hit', 'hogar-circle', 'hogar-cluster', 'grot-circle', 'grot-shadow'];
const bas = (karta: Karta | null, d: Partial<Indata> = {}): Indata => ({
  mapInstanceRef: { current: karta }, mapLibreReady: true, overlays: {}, lagerTick: 0, korvyActive: false, skotarKorvy: false,
  maskinId: 'R64428', objektId: 'brokamala', ...d,
});

beforeEach(() => { localStorage.clear(); });
afterEach(() => { for (const r of roots) act(() => r.unmount()); roots = []; });

describe('useKartLagerVal — returvärdena sidan läser', () => {
  it('dampaPa: bara en SKÖRDARES körvy (körvy på och inte skotare)', () => {
    const { h, byt } = montera(bas(null));
    expect(h.ut.dampaPa).toBe(false);                                   // planeringsvyn
    byt({ korvyActive: true });
    expect(h.ut.dampaPa).toBe(true);                                    // skördarens körvy
    byt({ skotarKorvy: true });
    expect(h.ut.dampaPa).toBe(false);                                   // skotarens körvy
    byt({ korvyActive: false });
    expect(h.ut.dampaPa).toBe(false);
  });

  it('hogarPa: skotarläget PÅ från början (tills föraren själv slagit av det), övriga vyer läser produktionshogar', () => {
    const { h, byt } = montera(bas(null, { skotarKorvy: true }));
    expect(h.ut.hogarPa).toBe(true);
    byt({ overlays: { [SKOTAR_HOGAR_ID]: false } });
    expect(h.ut.hogarPa).toBe(false);
    byt({ skotarKorvy: false, overlays: { produktionshogar: true } });
    expect(h.ut.hogarPa).toBe(true);
    byt({ overlays: { produktionshogar: false, [SKOTAR_HOGAR_ID]: true } });
    expect(h.ut.hogarPa).toBe(false);                                   // skotarvalet påverkar inte planeringens lager
  });

  it('skyddslagren: släckta per maskin + objekt, växla sparar, annat objekt och annan maskin ärver aldrig', () => {
    sparaSlackta('R64428', 'brokamala', new Set(['vattenskydd']));
    const { h, byt } = montera(bas(null));
    expect(h.ut.skyddSlackta.has('vattenskydd')).toBe(true);
    expect(h.ut.skyddSlacktaRef.current.has('vattenskydd')).toBe(true);
    act(() => h.ut.vaxlaSkyddslager('natura2000'));
    expect(hamtaSlackta('R64428', 'brokamala').has('natura2000')).toBe(true);
    byt({ objektId: 'annat' });
    expect(h.ut.skyddSlackta.size).toBe(0);
    byt({ objektId: 'brokamala', maskinId: 'A110148' });
    expect(h.ut.skyddSlackta.size).toBe(0);
  });

  it('Klar-symbolerna: per maskin + objekt, växla sparar och byte av objekt är rätt i samma rendering', () => {
    const { h, byt } = montera(bas(null));
    act(() => h.ut.vaxlaKlarSymbol('77'));
    expect(h.ut.klaraSymboler.has('77')).toBe(true);
    byt({ objektId: 'annat' });
    expect(h.ut.klaraSymboler.has('77')).toBe(false);
    byt({ objektId: 'brokamala' });
    expect(h.ut.klaraSymboler.has('77')).toBe(true);
    byt({ maskinId: null, objektId: null });
    expect(h.ut.klaraSymboler.size).toBe(0);
  });
});

describe('useKartLagerVal — lagervisningen får rätt indata', () => {
  it('förarens släckta skyddslager gäller i körvyn (och bara där); overlays styr utanför körvyn', () => {
    sparaSlackta('R64428', 'brokamala', new Set(['vattenskydd']));
    const karta = fakeKarta(ids);
    const { byt } = montera(bas(karta, { overlays: { vattenskydd: true, nyckelbiotoper: true } }));
    expect(karta.vis('wms-layer-vattenskydd')).toBe('visible');          // planeringsvyn: overlays
    byt({ korvyActive: true });
    expect(karta.vis('wms-layer-vattenskydd')).toBe('none');             // körvyn: förarens val
    expect(karta.vis('wms-layer-nyckelbiotoper')).toBe('visible');
  });

  it('växlas ett skyddslager i körvyn ritas kartan om direkt', () => {
    const karta = fakeKarta(ids);
    const { h } = montera(bas(karta, { korvyActive: true, overlays: { vattenskydd: true } }));
    expect(karta.vis('wms-layer-vattenskydd')).toBe('visible');
    act(() => h.ut.vaxlaSkyddslager('vattenskydd'));
    expect(karta.vis('wms-layer-vattenskydd')).toBe('none');
    act(() => h.ut.vaxlaSkyddslager('vattenskydd'));
    expect(karta.vis('wms-layer-vattenskydd')).toBe('visible');
  });

  it('hogarPa styr högarnas träffyta; tårtor och kluster är alltid släckta', () => {
    const karta = fakeKarta(ids);
    const { byt } = montera(bas(karta, { skotarKorvy: true }));
    expect(karta.vis('hogar-hit')).toBe('visible');                      // skotarläget: på från början
    expect(karta.vis('hogar-circle')).toBe('none');
    byt({ overlays: { [SKOTAR_HOGAR_ID]: false } });
    expect(karta.vis('hogar-hit')).toBe('none');
  });

  it('GROT-högarna följer overlays.grothogar; lagerTick kör om effekterna', () => {
    const karta = fakeKarta(ids);
    const { byt } = montera(bas(karta, { overlays: { grothogar: true, nyckelbiotoper: true } }));
    expect(karta.vis('grot-circle')).toBe('visible');
    karta.lager.get('wms-layer-nyckelbiotoper')!.visibility = 'none';    // körvyns whitelist släckte det
    byt({ lagerTick: 1 });
    expect(karta.vis('wms-layer-nyckelbiotoper')).toBe('visible');
  });

  it('ingen karta eller en karta som inte är redo: inget kastas och inget rörs', () => {
    expect(() => montera(bas(null, { overlays: { grothogar: true } }))).not.toThrow();
    const karta = fakeKarta(ids);
    montera(bas(karta, { mapLibreReady: false, overlays: { nyckelbiotoper: true } }));
    expect(karta.vis('wms-layer-nyckelbiotoper')).toBeUndefined();
  });
});

describe('useKartLagerVal — hooks och effekter i samma ordning som sidan hade dem', () => {
  it('anropar skyddslagren, Klar-hooken och lagervisningen (i den ordningen) — källordning', async () => {
    const fs = await import('node:fs');
    const kalla = fs.readFileSync('lib/hooks/useKartLagerVal.ts', 'utf8').replace(/\/\/.*$/gm, '');
    const a = kalla.indexOf('useKorvySkyddslager(maskinId, objektId)');
    const b = kalla.indexOf('useKorvyKlar(maskinId, objektId)');
    const c = kalla.indexOf('useKartLagerVisning({');
    expect(a).toBeGreaterThan(0); expect(b).toBeGreaterThan(a); expect(c).toBeGreaterThan(b);
    expect(vi.isMockFunction(useKartLagerVal)).toBe(false);
  });
});
