// @vitest-environment jsdom
// Skotarlägets avläggs-kartlager (steg 4B, flyttat ordagrant ur components/planering/PlannerKarna.tsx): lagren läggs till/tas bort, källans data följer avläggen och valt avlägg,
// och ett tryck på ett avlägg öppnar rätt kort. Tillstånd och refar ägs av sidan; testet speglar det med riktiga useState/useRef mot en låtsaskarta.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act, useRef, useState } from 'react';
import { useAvlaggKarta } from './useAvlaggKarta';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
// jsdom har ingen canvas: ritaRuta() ger då null och rutans bild läggs aldrig till. Ett minimalt 2d-läge räcker för att bilden ska skapas.
const ctx2d: any = new Proxy({}, { get: (_t, n) => (n === 'getImageData' ? () => ({ width: 40, height: 40 }) : () => undefined), set: () => true });
HTMLCanvasElement.prototype.getContext = (() => ctx2d) as any;
let roots: Root[] = [];
afterEach(() => { for (const r of roots) { try { act(() => r.unmount()); } catch { /* */ } } roots = []; });

function lattKarta() {
  const lager = new Set<string>(); const bilder = new Set<string>(); const kallor: Record<string, any> = {}; const filter: Record<string, any> = { 'trakt-punkt-circle': ['x'], 'trakt-punkt-label': ['y'], 'markers-layer': ['!=', ['get', 'prick'], true], 'markers-hit': null };
  for (const id of Object.keys(filter)) lager.add(id);
  const lyss: { lager: string; fn: (e: any) => void }[] = [];
  const m: any = {
    hasImage: (id: string) => bilder.has(id), addImage: (id: string) => { bilder.add(id); },
    getSource: (id: string) => kallor[id], addSource: (id: string, s: any) => { kallor[id] = { data: s.data, setData: vi.fn((d: any) => { kallor[id].data = d; }) }; }, removeSource: (id: string) => { delete kallor[id]; },
    getLayer: (id: string) => (lager.has(id) ? { id } : undefined), addLayer: (l: any) => { lager.add(l.id); filter[l.id] = l.filter ?? null; }, removeLayer: (id: string) => { lager.delete(id); delete filter[id]; },
    getFilter: (id: string) => filter[id], setFilter: (id: string, f: any) => { filter[id] = f; },
    on: (_t: string, l: string, fn: any) => { lyss.push({ lager: l, fn }); }, off: (_t: string, l: string, fn: any) => { const i = lyss.findIndex((x) => x.lager === l && x.fn === fn); if (i >= 0) lyss.splice(i, 1); },
  };
  return { m, lager, kallor, filter, lyss, bilder };
}

function kor(over: any = {}) {
  const k = lattKarta();
  (globalThis as any).document ??= document;
  const sparat: any = { valt: null, markerMeny: null, traktInfo: null, nyckel: undefined, vida: 'x', utkast: 'x', skriv: true, svep: 9 };
  const refs = { skot: { current: false }, omr: { current: false }, horn: { current: false }, figur: { current: false }, sym: { current: null as any }, plus: { current: false }, rit: { current: false }, klick: { current: false }, ant: { current: {} as any } };
  const st: any = { aktiv: true, ready: true, avlagg: [{ id: 'vida:01-1', nummer: '01-1', lat: 56.3, lng: 14.4 }], geo: { features: [{ properties: { _typ: 'punkt', _lager: 'L_TILLAGGSPUNKTER', EXTRA_LABE: '01-1', FLBESKR: 'Virkesavlägg', LOPNR: 0 }, geometry: { type: 'Point', coordinates: [14.4, 56.3] } }] }, bas: 'satellite', ...over };
  const el = document.createElement('div'); const root = createRoot(el); roots.push(root);
  const C = () => {
    const [valt, setValt] = useState<string | null>(st.valt ?? null); sparat.valt = valt; st.valt = valt;
    const mapRef = useRef<any>(st.map === undefined ? k.m : st.map);
    useAvlaggKarta({
      mapInstanceRef: mapRef, mapLibreReady: st.ready, skotarLassAktiv: st.aktiv, korvyBasKarta: st.bas, avlagg: st.avlagg, skotarValtAvlagg: valt, traktGeo: st.geo,
      skotningDrawingRef: refs.skot, omradeRitningRef: refs.omr, hornEditActiveRef: refs.horn, korvyFigurAktivRef: refs.figur, selectedSymbolRef: refs.sym, plusRadOppenRef: refs.plus, ritlageRef: refs.rit, featureClickedRef: refs.klick, anteckningarRef: refs.ant,
      setSkotarValtAvlagg: setValt, setMarkerMenuOpen: (v) => { sparat.markerMeny = v; }, setTraktInfo: (v) => { sparat.traktInfo = v; }, setTraktKortNyckel: (v) => { sparat.nyckel = v; }, setTraktKortVida: (v) => { sparat.vida = v; },
      setAnteckningUtkast: (v) => { sparat.utkast = v; }, setAnteckningSkrivlage: (v) => { sparat.skriv = v; }, setTraktKortSvepY: (v) => { sparat.svep = v; },
    });
    return null;
  };
  act(() => { root.render(<C />); });
  return { k, st, refs, sparat, rita: () => act(() => { root.render(<C />); }), tryck: (id: string) => act(() => { for (const l of k.lyss.filter((x) => x.lager === 'skotar-avlagg-hit')) l.fn({ features: [{ properties: { id } }] }); }) };
}

describe('useAvlaggKarta — lager och data', () => {
  it('lagren läggs till när skotarläget är aktivt och de gamla avläggslagren filtreras bort', () => {
    const { k } = kor();
    for (const id of ['skotar-avlagg-ring', 'skotar-avlagg-ruta', 'skotar-avlagg-hit', 'skotar-avlagg-ring-kant']) expect(k.lager.has(id), id).toBe(true);
    expect(k.bilder.has('skotar-avlagg-ruta')).toBe(true);
    expect(k.filter['trakt-punkt-circle']).toEqual(['==', ['get', '_typ'], '__skotar_dold__']);
    expect(k.filter['markers-hit']).toEqual(['!=', ['get', 'type'], 'landing']);
  });
  it('inget läggs till utan skotarläge, utan redo karta eller utan karta', () => {
    for (const over of [{ aktiv: false }, { ready: false }, { map: null }]) { const { k } = kor(over); expect(k.lager.has('skotar-avlagg-ruta'), JSON.stringify(over)).toBe(false); expect(k.lyss).toHaveLength(0); }
  });
  it('källans data är avläggen och valt avlägg markeras med vald', () => {
    const { k, tryck } = kor();
    const d = () => k.kallor['skotar-avlagg-source'].data.features.map((f: any) => [f.properties.id, f.properties.vald]);
    expect(d()).toEqual([['vida:01-1', false]]);
    tryck('vida:01-1');
    expect(d()).toEqual([['vida:01-1', true]]);
  });
  it('när avläggen ändras skrivs källan om', () => {
    const { k, st, rita } = kor();
    const sd = k.kallor['skotar-avlagg-source'].setData; sd.mockClear();
    st.avlagg = [{ id: 'vida:01-1', nummer: '01-1', lat: 56.3, lng: 14.4 }, { id: 'egen:5', nummer: '1', lat: 56.31, lng: 14.41 }]; rita();
    expect(sd).toHaveBeenCalledTimes(1);
    expect(sd.mock.calls[0][0].features.map((f: any) => f.properties.id)).toEqual(['vida:01-1', 'egen:5']);
  });
  it('lagren tas bort och filtren sätts tillbaka när skotarläget släpps', () => {
    const { k, st, rita } = kor();
    st.aktiv = false; rita();
    expect(k.lager.has('skotar-avlagg-ruta')).toBe(false); expect(k.kallor['skotar-avlagg-source']).toBeUndefined();
    expect(k.filter['trakt-punkt-circle']).toEqual(['x']);
    expect(k.filter['markers-layer']).toEqual(['!=', ['get', 'prick'], true]);
    expect(k.filter['markers-hit']).toBeNull();
    expect(k.lyss).toHaveLength(0);
  });
  it('byte av baskarta lägger om lagren (nytt lager-set)', () => {
    const { k, st, rita } = kor();
    k.lager.delete('skotar-avlagg-ruta'); st.bas = 'osm'; rita();
    expect(k.lager.has('skotar-avlagg-ruta')).toBe(true);
  });
});

describe('useAvlaggKarta — tryck på ett avlägg', () => {
  it('Vidas avlägg öppnar trakt-kortet (nyckel, utkast ur anteckningarna, skrivläge, sväp nollat) och sätter valt', () => {
    const { st, refs, sparat, tryck } = kor();
    refs.ant.current = { 'punkt:01-1': { text: 'Kör in från norr' } };
    tryck('vida:01-1');
    expect(sparat.valt).toBe('vida:01-1');
    expect(refs.klick.current).toBe(true);
    expect(sparat.traktInfo).toBeTruthy(); expect(sparat.vida).toBeNull(); expect(sparat.skriv).toBe(false); expect(sparat.svep).toBe(0);
    expect(sparat.nyckel).toBe('punkt:01-1');
    expect(sparat.utkast).toBe('Kör in från norr');
    expect(st.valt).toBe('vida:01-1');
  });
  it('utan anteckning på avlägget är utkastet tomt (inte det som låg i fältet förut)', () => {
    const { refs, sparat, tryck } = kor();
    refs.ant.current = {};
    tryck('vida:01-1');
    expect(sparat.utkast).toBe('');
  });
  it('Vida-avlägget väljs bland punkterna – en linje med samma nummer före i listan ger inget kort', () => {
    const { refs, sparat, tryck } = kor({ geo: { features: [
      { properties: { _typ: 'linje', _lager: 'L_TILLAGGSLINJER', EXTRA_LABE: '01-1', FLBESKR: 'Basväg' }, geometry: { type: 'LineString', coordinates: [[14.4, 56.3], [14.41, 56.31]] } },
    ] } });
    tryck('vida:01-1');
    expect(sparat.valt).toBe('vida:01-1'); expect(sparat.traktInfo).toBeNull(); expect(refs.klick.current).toBe(true);
  });
  it('egna avlägg öppnar markörmenyn med markeringens id, sätter featureClicked och rör inte trakt-kortet', () => {
    const { refs, sparat, tryck } = kor();
    tryck('egen:1700000000000');
    expect(sparat.markerMeny).toBe(1700000000000); expect(sparat.traktInfo).toBeNull(); expect(refs.klick.current).toBe(true);
  });
  it('ett eget avlägg hamnar aldrig i Vida-uppslaget, inte ens när siffran efter egen: är ett Vida-nummer', () => {
    const { sparat, tryck } = kor();
    tryck('egen:01-1');
    expect(sparat.traktInfo).toBeNull(); expect(sparat.nyckel).toBeUndefined();
  });
  it('ett Vida-avlägg som inte finns i geometrin sätter bara valt (inget kort)', () => {
    const { sparat, tryck } = kor();
    tryck('vida:99');
    expect(sparat.valt).toBe('vida:99'); expect(sparat.traktInfo).toBeNull();
  });
  it('tryck utan id gör ingenting', () => {
    const { refs, sparat, k } = kor();
    act(() => { for (const l of k.lyss) l.fn({ features: [{ properties: {} }] }); });
    expect(sparat.valt).toBeNull(); expect(refs.klick.current).toBe(false);
  });
  it.each(['skot', 'omr', 'horn', 'figur', 'plus', 'rit'] as const)('ritläge/dörrvakt %s stänger trycket', (v) => {
    const { refs, sparat, tryck } = kor();
    (refs as any)[v].current = true; tryck('vida:01-1');
    expect(sparat.valt).toBeNull(); expect(sparat.traktInfo).toBeNull(); expect(refs.klick.current).toBe(false);
  });
  it('vald symbol stänger trycket', () => {
    const { refs, sparat, tryck } = kor();
    refs.sym.current = 'warning'; tryck('vida:01-1');
    expect(sparat.valt).toBeNull(); expect(sparat.traktInfo).toBeNull();
  });
});
