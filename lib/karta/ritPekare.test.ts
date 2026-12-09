// Ritverktygens pekarkoppling (steg 2B-6b): varje hanterare gör exakt det originalet gjorde. Falsk karta, falsk canvas och falskt dokument — ingen webbläsare behövs
// (den riktiga bevisningen är golden inspelad i Chromium före/efter flytten, se CLAUDE.md).
import { describe, it, expect, vi, afterEach } from 'vitest';
import { kopplaRitPekare, type RitPekareIn } from './ritPekare';

type Lyssnare = { typ: string; fn: (e: any) => void; val?: any };
const faltLyssnare = () => {
  const lista: Lyssnare[] = [];
  return {
    lista,
    addEventListener: (typ: string, fn: any, val?: any) => { lista.push({ typ, fn, val }); },
    removeEventListener: (typ: string, fn: any) => { const i = lista.findIndex((l) => l.typ === typ && l.fn === fn); if (i >= 0) lista.splice(i, 1); },
    skicka: (typ: string, e: any) => { for (const l of [...lista]) if (l.typ === typ) l.fn(e); },
  };
};

function bygg(over: Partial<RitPekareIn> = {}) {
  const anrop: any[] = [];
  const logg = (namn: string) => (...a: any[]) => { anrop.push([namn, ...a]); };
  const canvas = Object.assign(faltLyssnare(), { getBoundingClientRect: () => ({ left: 10, top: 20 }) });
  const dokument = faltLyssnare();
  vi.stubGlobal('document', dokument);
  const kartLyssnare: { typ: string; fn: any }[] = [];
  const map: any = {
    unproject: ([x, y]: number[]) => ({ lng: 14 + x / 1000, lat: 56 + y / 1000 }),
    project: (c: number[]) => ({ x: (c[0] - 14) * 1000, y: (c[1] - 56) * 1000 }),
    dragPan: { disable: () => anrop.push(['dragPan', false]), enable: () => anrop.push(['dragPan', true]) },
    doubleClickZoom: { disable: () => anrop.push(['dblZoom', false]), enable: () => anrop.push(['dblZoom', true]) },
    on: (typ: string, fn: any) => { kartLyssnare.push({ typ, fn }); anrop.push(['on', typ]); },
    off: (typ: string, fn: any) => { const i = kartLyssnare.findIndex((l) => l.typ === typ && l.fn === fn); if (i >= 0) kartLyssnare.splice(i, 1); anrop.push(['off', typ]); },
    getSource: () => ({ setData: (d: any) => anrop.push(['forhandsvisning', d]) }),
    getLayer: () => true,
  };
  const h: RitPekareIn = {
    map, canvas: canvas as any, onClick: () => {}, isDrawingMode: true, isDrawMode: true, isZoneMode: false, drawType: 'ditch', currentDrawCoords: [],
    freehandStartScreenRef: { current: { x: 0, y: 0 } }, freehandActiveRef: { current: false }, freehandCoordsRef: { current: [] },
    senasteTryckRef: { current: null }, senasteTouchRef: { current: 0 },
    simplifyCoords: (c) => c, finishLineFromCoords: logg('linje'), finishZoneFromCoords: logg('zon'),
    setIsDrawing: logg('ritar'), setRitaHistoria: (f) => { anrop.push(['historia', f([])]); }, setCurrentDrawCoords: logg('coords'), setDrawPaused: logg('paus'),
    ...over,
  };
  const stad = kopplaRitPekare(h);
  return { h, anrop, canvas, dokument, kartLyssnare, stad, map };
}

afterEach(() => { vi.unstubAllGlobals(); });

const mus = (x: number, y: number, extra: any = {}) => ({ clientX: x, clientY: y, button: 0, buttons: 1, ...extra });
const rörelse = (x: number, y: number) => ({ clientX: x, clientY: y, buttons: 1 });

describe('registrering och städning', () => {
  it('ritläge: click/dblclick på kartan och sex DOM-lyssnare; dubbelklickszoomen av', () => {
    const { anrop, canvas, dokument, kartLyssnare } = bygg();
    expect(anrop).toContainEqual(['dblZoom', false]);
    expect(kartLyssnare.map((l) => l.typ)).toEqual(['click', 'dblclick']);
    expect(canvas.lista.map((l) => l.typ).sort()).toEqual(['mousedown', 'touchstart']);
    expect(dokument.lista.map((l) => l.typ).sort()).toEqual(['mousemove', 'mouseup', 'touchend', 'touchmove']);
    expect(canvas.lista.find((l) => l.typ === 'touchstart')!.val).toEqual({ passive: true });
    expect(dokument.lista.find((l) => l.typ === 'touchmove')!.val).toEqual({ passive: true });
  });
  it('utanför ritläge: bara kartans click/dblclick, inga DOM-lyssnare, dubbelklickszoomen på', () => {
    const { anrop, canvas, dokument, kartLyssnare } = bygg({ isDrawingMode: false });
    expect(anrop).toContainEqual(['dblZoom', true]);
    expect(kartLyssnare.map((l) => l.typ)).toEqual(['click', 'dblclick']);
    expect(canvas.lista).toHaveLength(0);
    expect(dokument.lista).toHaveLength(0);
  });
  it('städningen tar bort allt och sätter på kartdragningen', () => {
    const { anrop, canvas, dokument, kartLyssnare, stad } = bygg();
    anrop.length = 0;
    stad();
    expect(kartLyssnare).toHaveLength(0);
    expect(canvas.lista).toHaveLength(0);
    expect(dokument.lista).toHaveLength(0);
    expect(anrop).toContainEqual(['dragPan', true]);
  });
  it('kartans click är exakt den hanterare sidan skickade in', () => {
    const onClick = () => {};
    const { kartLyssnare } = bygg({ onClick });
    expect(kartLyssnare[0].fn).toBe(onClick);
  });
});

describe('musens nedtryck', () => {
  it('vänsterklick startar ritning: stänger kartdragningen och sätter ritar', () => {
    const { canvas, anrop, h } = bygg({ currentDrawCoords: [[14.1, 56.1]] });
    canvas.skicka('mousedown', mus(110, 120));
    expect(anrop).toContainEqual(['dragPan', false]);
    expect(anrop).toContainEqual(['ritar', true]);
    expect(h.freehandStartScreenRef.current).toEqual({ x: 110, y: 120 });
    expect(h.freehandCoordsRef.current).toEqual([[14.1, 56.1], [14.1, 56.1]]);   // nuvarande + ny punkt (canvas vid 10,20 → unproject(100,100))
  });
  it('högerklick ignoreras', () => {
    const { canvas, anrop } = bygg();
    canvas.skicka('mousedown', mus(110, 120, { button: 2 }));
    expect(anrop.map((a) => a[0])).not.toContain('ritar');
  });
  it('emulerad mus strax efter en touch ignoreras', () => {
    const { canvas, anrop, h } = bygg();
    h.senasteTouchRef.current = Date.now();
    canvas.skicka('mousedown', mus(110, 120));
    expect(anrop.map((a) => a[0])).not.toContain('ritar');
  });
  it('touchstart sätter touch-tidsstämpeln och startar ritning med första fingret', () => {
    const { canvas, anrop, h } = bygg();
    canvas.skicka('touchstart', { touches: [{ clientX: 50, clientY: 60 }] });
    expect(h.senasteTouchRef.current).toBeGreaterThan(0);
    expect(anrop).toContainEqual(['ritar', true]);
    expect(h.freehandStartScreenRef.current).toEqual({ x: 50, y: 60 });
  });
});

describe('rörelse under frihand', () => {
  it('under 5 px aktiverar inte frihand; över 5 px gör det och sampling sker först vid 2 px', () => {
    const { canvas, dokument, h } = bygg();
    canvas.skicka('mousedown', mus(100, 100));
    dokument.skicka('mousemove', rörelse(103, 102));
    expect(h.freehandActiveRef.current).toBe(false);
    dokument.skicka('mousemove', rörelse(106, 100));
    expect(h.freehandActiveRef.current).toBe(true);
    expect(h.freehandCoordsRef.current).toHaveLength(2);   // startpunkten + den första samplade
    dokument.skicka('mousemove', rörelse(107, 100));        // 1 px sedan förra → ingen ny punkt
    expect(h.freehandCoordsRef.current).toHaveLength(2);
    dokument.skicka('mousemove', rörelse(110, 100));
    expect(h.freehandCoordsRef.current).toHaveLength(3);
  });
  it('rörelse utan nedtryckt knapp (buttons 0) eller utan startad ritning gör ingenting', () => {
    const { canvas, dokument, h } = bygg();
    dokument.skicka('mousemove', rörelse(200, 200));
    expect(h.freehandCoordsRef.current).toHaveLength(0);
    canvas.skicka('mousedown', mus(100, 100));
    dokument.skicka('mousemove', { clientX: 200, clientY: 200, buttons: 0 });
    expect(h.freehandActiveRef.current).toBe(false);
  });
  it('förhandsvisningen uppdateras direkt via källan', () => {
    const { canvas, dokument, anrop } = bygg();
    canvas.skicka('mousedown', mus(100, 100));
    dokument.skicka('mousemove', rörelse(120, 100));
    expect(anrop.some((a) => a[0] === 'forhandsvisning')).toBe(true);
  });
});

describe('släpp', () => {
  it('kort tryck (ingen drag) lägger EN punkt och avmarkerar ritning; historiken får tidigare punkter', () => {
    const { canvas, dokument, anrop } = bygg({ currentDrawCoords: [[14.05, 56.05]] });
    canvas.skicka('mousedown', mus(100, 100));
    dokument.skicka('mouseup', mus(100, 100));
    expect(anrop).toContainEqual(['dragPan', true]);
    expect(anrop).toContainEqual(['ritar', false]);
    expect(anrop).toContainEqual(['historia', [[[14.05, 56.05]]]]);
    const coords = anrop.find((a) => a[0] === 'coords')!;
    expect(coords[1]).toHaveLength(2);
  });
  it('samma tryck igen (dubbelhändelse) ger ingen andra punkt', () => {
    const { canvas, dokument, anrop } = bygg();
    canvas.skicka('mousedown', mus(100, 100));
    dokument.skicka('mouseup', mus(100, 100));
    canvas.skicka('mousedown', mus(100, 100));
    dokument.skicka('mouseup', mus(100, 100));
    expect(anrop.filter((a) => a[0] === 'coords')).toHaveLength(1);
  });
  it('frihand: förenklad linje ersätter punkterna, pausar, och historiken får hela draget', () => {
    const simplify = vi.fn((c: any) => c);
    const { canvas, dokument, anrop } = bygg({ simplifyCoords: simplify });
    canvas.skicka('mousedown', mus(100, 100));
    dokument.skicka('mousemove', rörelse(120, 100));
    dokument.skicka('mousemove', rörelse(140, 110));
    dokument.skicka('mouseup', mus(140, 110));
    expect(simplify).toHaveBeenCalledWith(expect.any(Array), 0.00002);
    expect(anrop.some((a) => a[0] === 'paus' && a[1] === true)).toBe(true);
    expect(anrop.some((a) => a[0] === 'historia')).toBe(true);
  });
  it('frihand som slutar nära starten stänger en yta (autostängning) men inte en linje', () => {
    const yta = bygg({ isDrawMode: false, isZoneMode: true, drawType: null });
    yta.canvas.skicka('mousedown', mus(100, 100));
    for (const [x, y] of [[140, 100], [140, 140], [100, 140], [101, 101]]) yta.dokument.skicka('mousemove', rörelse(x, y));
    yta.dokument.skicka('mouseup', mus(101, 101));
    expect(yta.anrop.some((a) => a[0] === 'zon')).toBe(true);
    const linje = bygg();
    linje.canvas.skicka('mousedown', mus(100, 100));
    for (const [x, y] of [[140, 100], [140, 140], [100, 140], [101, 101]]) linje.dokument.skicka('mousemove', rörelse(x, y));
    linje.dokument.skicka('mouseup', mus(101, 101));
    expect(linje.anrop.some((a) => a[0] === 'linje' || a[0] === 'zon')).toBe(false);
  });
  it('släpp utanför ritläge gör ingenting', () => {
    const { anrop, kartLyssnare } = bygg({ isDrawingMode: false });
    expect(kartLyssnare).toHaveLength(2);
    expect(anrop.map((a) => a[0])).not.toContain('ritar');
  });
});

describe('släpp – kantfall som mutationskontrollen kräver', () => {
  it('autostängning kräver minst tre förenklade punkter (två räcker inte)', () => {
    const { canvas, dokument, anrop } = bygg({ isDrawMode: false, isZoneMode: true, drawType: null, simplifyCoords: () => [[14.1, 56.1], [14.1005, 56.1005]] });
    canvas.skicka('mousedown', mus(100, 100));
    dokument.skicka('mousemove', rörelse(120, 100));
    dokument.skicka('mouseup', mus(101, 101));
    expect(anrop.some((a) => a[0] === 'zon')).toBe(false);
    expect(anrop.some((a) => a[0] === 'paus' && a[1] === true)).toBe(true);
  });
  it('tryck nära första punkten stänger en yta med minst tre punkter, och en linje stängs aldrig', () => {
    const punkter: [number, number][] = [[14.1, 56.1], [14.14, 56.1], [14.14, 56.14]];
    const yta = bygg({ isDrawMode: false, isZoneMode: true, drawType: null, currentDrawCoords: punkter });
    yta.canvas.skicka('mousedown', mus(110, 120));
    yta.dokument.skicka('mouseup', mus(110, 120));
    const zon = yta.anrop.find((a) => a[0] === 'zon');
    expect(zon).toBeTruthy();
    expect(zon![1][zon![1].length - 1]).toEqual(punkter[0]);
    const linje = bygg({ currentDrawCoords: punkter });
    linje.canvas.skicka('mousedown', mus(110, 120));
    linje.dokument.skicka('mouseup', mus(110, 120));
    expect(linje.anrop.some((a) => a[0] === 'linje' || a[0] === 'zon')).toBe(false);
  });
  it('tryck med färre än tre punkter stänger aldrig, även nära första punkten', () => {
    const { canvas, dokument, anrop } = bygg({ isDrawMode: false, isZoneMode: true, drawType: null, currentDrawCoords: [[14.1, 56.1], [14.14, 56.1]] });
    canvas.skicka('mousedown', mus(110, 120));
    dokument.skicka('mouseup', mus(110, 120));
    expect(anrop.some((a) => a[0] === 'zon')).toBe(false);
  });
  it('emulerad mus strax efter touch släpps inte igenom vid släpp', () => {
    const { dokument, anrop, h } = bygg({ currentDrawCoords: [] });
    h.freehandCoordsRef.current = [[14.1, 56.1]];
    h.senasteTouchRef.current = Date.now();
    dokument.skicka('mouseup', mus(100, 100));
    expect(anrop.map((a) => a[0])).not.toContain('ritar');
  });
  it('touchend sätter touch-tidsstämpeln (annars passerar musen som följer)', () => {
    const { canvas, dokument, h } = bygg();
    canvas.skicka('touchstart', { touches: [{ clientX: 100, clientY: 100 }] });
    h.senasteTouchRef.current = 0;
    dokument.skicka('touchend', { changedTouches: [{ clientX: 100, clientY: 100 }], touches: [] });
    expect(h.senasteTouchRef.current).toBeGreaterThan(0);
  });
});

describe('dubbelklick', () => {
  const dbl = (b: ReturnType<typeof bygg>) => { const e = { preventDefault: vi.fn() }; b.kartLyssnare.find((l) => l.typ === 'dblclick')!.fn(e); return e; };
  it('med minst två punkter avslutas linjen exakt som tryckt (inte sluten)', () => {
    const b = bygg({ currentDrawCoords: [[14.1, 56.1], [14.2, 56.2]] });
    const e = dbl(b);
    expect(e.preventDefault).toHaveBeenCalled();
    expect(b.anrop.find((a) => a[0] === 'linje')![1]).toEqual([[14.1, 56.1], [14.2, 56.2]]);
  });
  it('en yta sluts med första punkten', () => {
    const b = bygg({ isDrawMode: false, isZoneMode: true, drawType: null, currentDrawCoords: [[14.1, 56.1], [14.2, 56.2], [14.3, 56.1]] });
    dbl(b);
    expect(b.anrop.find((a) => a[0] === 'zon')![1]).toEqual([[14.1, 56.1], [14.2, 56.2], [14.3, 56.1], [14.1, 56.1]]);
  });
  it('under två punkter avslutas inget (men standardåtgärden stoppas)', () => {
    const b = bygg({ currentDrawCoords: [[14.1, 56.1]] });
    const e = dbl(b);
    expect(e.preventDefault).toHaveBeenCalled();
    expect(b.anrop.some((a) => a[0] === 'linje' || a[0] === 'zon')).toBe(false);
  });
  it('utanför ritläge: ingenting, inte ens preventDefault', () => {
    const b = bygg({ isDrawingMode: false, currentDrawCoords: [[14.1, 56.1], [14.2, 56.2]] });
    const e = dbl(b);
    expect(e.preventDefault).not.toHaveBeenCalled();
    expect(b.anrop.some((a) => a[0] === 'linje')).toBe(false);
  });
});
