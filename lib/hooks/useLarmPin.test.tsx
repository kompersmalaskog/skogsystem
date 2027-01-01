// @vitest-environment jsdom
// useLarmPin (steg 4N-1 del 3, flyttat ordagrant ur components/planering/PlannerKarna.tsx): larmplatsens märke på kartan — bild, källa och lager, tryck → popup,
// och positionerna (alla larmplatser på trakten) — mot en fake-karta. Samma regler som de tre effekterna hade i sidan.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { useLarmPin } from './useLarmPin';

vi.mock('@/lib/marker-icons', () => ({ canvasToMapLibreImage: (c: any) => ({ width: c.width, height: c.height, data: new Uint8Array(4) }) }));

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

function fakeKarta() {
  const bilder = new Set<string>(); const kallor = new Map<string, any>(); const lager = new Map<string, any>(); const ordning: string[] = [];
  const lyssnare: { typ: string; lager: string; fn: () => void }[] = [];
  const canvas = { style: { cursor: '' } };
  return {
    bilder, kallor, lager, ordning, lyssnare, canvas,
    hasImage: (id: string) => bilder.has(id), addImage: vi.fn((id: string) => { bilder.add(id); }),
    getSource: (id: string) => kallor.get(id), addSource: (id: string, s: any) => { kallor.set(id, { ...s, setData: vi.fn((d: any) => { kallor.get(id).data = d; }) }); },
    getLayer: (id: string) => lager.get(id), addLayer: (l: any) => { lager.set(l.id, l); ordning.push(l.id); },
    moveLayer: (id: string) => { const i = ordning.indexOf(id); if (i >= 0) ordning.splice(i, 1); ordning.push(id); },
    on: (typ: string, lagerId: string, fn: () => void) => { lyssnare.push({ typ, lager: lagerId, fn }); },
    off: (typ: string, lagerId: string, fn: () => void) => { const i = lyssnare.findIndex((l) => l.typ === typ && l.lager === lagerId && l.fn === fn); if (i >= 0) lyssnare.splice(i, 1); },
    getCanvas: () => canvas,
  };
}
type Karta = ReturnType<typeof fakeKarta>;
type Indata = Parameters<typeof useLarmPin>[0];

let roots: Root[] = [];
function montera(p0: Indata) {
  const el = document.createElement('div'); const root = createRoot(el); roots.push(root);
  const h = { p: p0 };
  function Harness() { useLarmPin(h.p); return null; }
  const rita = () => act(() => { root.render(<Harness />); });
  rita();
  return { h, byt: (d: Partial<Indata>) => { h.p = { ...h.p, ...d }; rita(); }, avmontera: () => act(() => root.unmount()) };
}
const ref = (v: any = false) => ({ current: v });
const punkt = (lat: number, lng: number, objektets: boolean) => ({ lat, lng, objektets }) as any;
const bas = (karta: Karta | null, d: Partial<Indata> = {}): Indata => ({
  mapInstanceRef: { current: karta }, mapLibreReady: true, larmPlacering: false, larmPunkterAlla: [],
  skotningDrawingRef: ref(), omradeRitningRef: ref(), hornEditActiveRef: ref(), korvyFigurAktivRef: ref(), selectedSymbolRef: ref(null), plusRadOppenRef: ref(), featureClickedRef: ref(),
  setLarmConfirmDelete: vi.fn(), setLarmPopupOpen: vi.fn(), ...d,
});

const origGetContext = HTMLCanvasElement.prototype.getContext;
beforeEach(() => {
  (HTMLCanvasElement.prototype as any).getContext = () => ({ fillStyle: '', strokeStyle: '', lineWidth: 0, lineCap: '', beginPath() {}, arc() {}, fill() {}, moveTo() {}, lineTo() {}, stroke() {} });
});
afterEach(() => { for (const r of roots) { try { act(() => r.unmount()); } catch { /* */ } } roots = []; HTMLCanvasElement.prototype.getContext = origGetContext; });

describe('useLarmPin — bild, källa och lager', () => {
  it('skapar bilden, källan, märket och den osynliga träffytan, och lägger dem överst (träffytan först, märket sist)', () => {
    const k = fakeKarta(); montera(bas(k));
    expect(k.bilder.has('larm-pin-icon')).toBe(true);
    expect(k.kallor.has('larm-pin-source')).toBe(true);
    expect(k.lager.get('larm-pin').type).toBe('symbol');
    expect(k.lager.get('larm-pin').layout['icon-image']).toBe('larm-pin-icon');
    expect(k.lager.get('larm-pin').layout['icon-allow-overlap']).toBe(true);
    expect(k.lager.get('larm-pin-hit').type).toBe('circle');
    expect(k.lager.get('larm-pin-hit').filter).toEqual(['==', ['get', 'objektets'], true]);
    expect(k.lager.get('larm-pin-hit').paint['circle-radius']).toBe(22);
    expect(k.ordning.slice(-2)).toEqual(['larm-pin-hit', 'larm-pin']);
  });
  it('träffytan och märket hamnar överst även när de redan fanns och något lades ovanpå (kartan som byter stil)', () => {
    const k = fakeKarta(); k.addLayer({ id: 'larm-pin-hit' }); k.addLayer({ id: 'larm-pin' }); k.addLayer({ id: 'annat-lager' });
    montera(bas(k));
    expect(k.ordning).toEqual(['annat-lager', 'larm-pin-hit', 'larm-pin']);
  });
  it('kör ingenting innan kartan är redo eller utan karta; kör inte om vid en ny rendering', () => {
    const k = fakeKarta();
    montera(bas(k, { mapLibreReady: false }));
    expect(k.lager.size).toBe(0);
    expect(() => montera(bas(null))).not.toThrow();
    const m = montera(bas(k));
    const antal = k.lager.size;
    m.byt({ larmPlacering: true }); m.byt({ larmPlacering: false });
    expect(k.lager.size).toBe(antal);
    expect(k.ordning.filter((i) => i === 'larm-pin').length).toBe(1);
  });
  it('en redan skapad bild, källa eller lager skapas inte en andra gång (kartan som byter stil)', () => {
    const k = fakeKarta(); k.addImage('larm-pin-icon'); k.addSource('larm-pin-source', { type: 'geojson' }); k.addLayer({ id: 'larm-pin' });
    k.addImage.mockClear();
    const bildAntal = k.bilder.size; const kallaSet = k.kallor.get('larm-pin-source');
    montera(bas(k));
    expect(k.bilder.size).toBe(bildAntal);
    expect(k.addImage).not.toHaveBeenCalled();
    expect(k.kallor.get('larm-pin-source')).toBe(kallaSet);
    expect(k.ordning.filter((i) => i === 'larm-pin').length).toBe(1);
    expect(k.lager.has('larm-pin-hit')).toBe(true);
  });
  it('ett fel i uppsättningen kastas inte (loggas)', () => {
    const k = fakeKarta(); (k as any).addSource = () => { throw new Error('bang'); };
    const fel = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => montera(bas(k))).not.toThrow();
    expect(fel).toHaveBeenCalledWith('[Larm-pin] setup-fel:', expect.any(Error));
    fel.mockRestore();
  });
});

describe('useLarmPin — tryck på märket → popup', () => {
  const tryck = (k: Karta) => k.lyssnare.find((l) => l.typ === 'click' && l.lager === 'larm-pin-hit')!.fn();
  it('registrerar klick, mouseenter och mouseleave på träffytan och städar dem vid avmontering', () => {
    const k = fakeKarta(); const m = montera(bas(k));
    expect(k.lyssnare.map((l) => l.typ).sort()).toEqual(['click', 'mouseenter', 'mouseleave']);
    expect(k.lyssnare.every((l) => l.lager === 'larm-pin-hit')).toBe(true);
    m.avmontera();
    expect(k.lyssnare).toEqual([]);
  });
  it('ett tryck öppnar popupen, nollar raderingsfrågan och märker att en feature trycktes', () => {
    const k = fakeKarta(); const p = bas(k); montera(p);
    tryck(k);
    expect(p.featureClickedRef.current).toBe(true);
    expect(p.setLarmConfirmDelete).toHaveBeenCalledWith(false);
    expect(p.setLarmPopupOpen).toHaveBeenCalledWith(true);
  });
  it.each(['skotningDrawingRef', 'omradeRitningRef', 'hornEditActiveRef', 'korvyFigurAktivRef', 'selectedSymbolRef', 'plusRadOppenRef'] as const)('inget popup när %s är aktiv (ritning: ett tryck är ett hörn)', (namn) => {
    const k = fakeKarta(); const p = bas(k); (p[namn] as any).current = namn === 'selectedSymbolRef' ? 'warning' : true; montera(p);
    tryck(k);
    expect(p.setLarmPopupOpen).not.toHaveBeenCalled();
    expect(p.featureClickedRef.current).toBe(false);
  });
  it('inget popup mitt i en flytt (larmPlacering), och lyssnaren byts när läget ändras', () => {
    const k = fakeKarta(); const p = bas(k, { larmPlacering: true }); const m = montera(p);
    tryck(k);
    expect(p.setLarmPopupOpen).not.toHaveBeenCalled();
    m.byt({ larmPlacering: false });
    expect(k.lyssnare.filter((l) => l.typ === 'click').length).toBe(1);
    tryck(k);
    expect(p.setLarmPopupOpen).toHaveBeenCalledWith(true);
  });
  it('pekaren blir en hand över märket och går tillbaka när man lämnar det', () => {
    const k = fakeKarta(); montera(bas(k));
    k.lyssnare.find((l) => l.typ === 'mouseenter')!.fn(); expect(k.canvas.style.cursor).toBe('pointer');
    k.lyssnare.find((l) => l.typ === 'mouseleave')!.fn(); expect(k.canvas.style.cursor).toBe('');
  });
});

describe('useLarmPin — positionerna', () => {
  it('skriver alla larmplatser till källan; bara objektets egen är tryckbar (objektets: true)', () => {
    const k = fakeKarta(); const m = montera(bas(k));
    const kalla = k.kallor.get('larm-pin-source');
    expect(kalla.data.features).toEqual([]);
    m.byt({ larmPunkterAlla: [punkt(56.1, 14.2, true), punkt(56.2, 14.3, false)] });
    expect(kalla.data.features).toEqual([
      { type: 'Feature', geometry: { type: 'Point', coordinates: [14.2, 56.1] }, properties: { objektets: true } },
      { type: 'Feature', geometry: { type: 'Point', coordinates: [14.3, 56.2] }, properties: { objektets: false } },
    ]);
    m.byt({ larmPunkterAlla: [] });
    expect(kalla.data.features).toEqual([]);
  });
  it('positionerna skrivs inte när kartan inte är redo eller när källan saknas', () => {
    const k = fakeKarta(); montera(bas(k, { mapLibreReady: false, larmPunkterAlla: [punkt(1, 2, true)] }));
    expect(k.kallor.size).toBe(0);
    const k3 = fakeKarta(); k3.addSource('larm-pin-source', { type: 'geojson' });   // källan finns, men kartan är inte redo → inget skrivs
    montera(bas(k3, { mapLibreReady: false, larmPunkterAlla: [punkt(1, 2, true)] }));
    expect(k3.kallor.get('larm-pin-source').setData).not.toHaveBeenCalled();
    const k2 = fakeKarta(); (k2 as any).getSource = () => ({});   // källa utan setData
    expect(() => montera(bas(k2, { larmPunkterAlla: [punkt(1, 2, true)] }))).not.toThrow();
  });
  it('uppdaterar inte positionerna för en ändring som inte rör dem (mapLibreReady/larmPunkterAlla är de enda beroendena)', () => {
    const k = fakeKarta(); const lista = [punkt(1, 2, true)]; const m = montera(bas(k, { larmPunkterAlla: lista }));
    const kalla = k.kallor.get('larm-pin-source'); const antal = kalla.setData.mock.calls.length;
    m.byt({ larmPlacering: true });
    expect(kalla.setData.mock.calls.length).toBe(antal);
  });
});
