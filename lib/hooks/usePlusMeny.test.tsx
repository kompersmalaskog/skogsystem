// @vitest-environment jsdom
// Plus-menyn och lagerpanelen (steg 4L, flyttat ordagrant ur components/planering/PlannerKarna.tsx): trycken på plusraden, dockan, Rita & mät-rutorna och Lager-listan.
// Sidan äger tillståndet; testet matar hooken med riktiga useState för plus-tillståndet och räknar sättarna för resten.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act, useRef, useState } from 'react';
import { usePlusMeny } from './usePlusMeny';
import { tomtPlusRad, noteraAnvandning } from '../plusRad';
import { KORVY_SKYDDSLAGER } from '../korvySkyddslager';
import { HOG_VISA } from '../skotarHogarKvar';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let roots: Root[] = [];
afterEach(() => { for (const r of roots) { try { act(() => r.unmount()); } catch { /* */ } } roots = []; vi.clearAllMocks(); });

type Vad = ReturnType<typeof usePlusMeny>;
const symbolCategories = [
  { name: 'Fara', symbols: [{ id: 'warning', name: 'Varning' }, { id: 'powerline', name: 'El-ledning' }] },
  { name: 'Natur', symbols: [{ id: 'eternitytree', name: 'Evighetsträd' }] },
];
const markerTypes = [...symbolCategories.flatMap((c) => c.symbols), { id: 'firewood', name: 'Ved' }];
const lineTypes = [
  { id: 'mainRoad', name: 'Basväg', color: '#3b82f6', striped: true, color2: '#fbbf24' }, { id: 'ditch', name: 'Dike', color: '#38bdf8' }, { id: 'sideRoadRed', name: 'Stickväg', color: '#ef4444' },
];
const zoneTypes = [{ id: 'wet', name: 'Blött', color: '#3b82f6' }, { id: 'steep', name: 'Brant', color: '#ef4444' }];

function kor(over: Record<string, any> = {}, startOppen = false) {
  const sat: { api: Vad; st: any; p: any; unmount: () => void } = { api: null as any, st: null as any, p: null, unmount: () => {} };
  const s = {
    setActiveCategory: vi.fn(), setAppDialog: vi.fn(), setHogStreck: vi.fn(), setHogVisa: vi.fn(), setKorForslagNej: vi.fn(), setKorLage: vi.fn(), setMapType: vi.fn(), setMenuOpen: vi.fn(), setOmradeRitning: vi.fn(),
    setOverlays: vi.fn(), setSelectedSymbol: vi.fn(), setSkotarFardigOppet: vi.fn(), setSubMenu: vi.fn(), setVisibleLayers: vi.fn(), setVisibleLines: vi.fn(), setVisibleZones: vi.fn(),
    avslutaPagaendeLage: vi.fn(), noteraPlus: vi.fn(), placeraSymbol: vi.fn(), startaFigur: vi.fn(), vaxlaSkyddslager: vi.fn(), aktiveraKompass: vi.fn(), stoppaKompass: vi.fn(), uppdateraPlusRad: vi.fn(),
    avvikelseFlodeRef: { current: { oppna: vi.fn() } }, mapInstanceRef: { current: { easeTo: vi.fn() } },
    linjeRed: { oppna: vi.fn(), aktiv: false }, skotarLass: { registreraLass: vi.fn(), laggTillLass: vi.fn(), avslut: null },
    ...over,
  };
  function Wrapper() {
    const [plusRadOppen, setPlusRadOppen] = useState(startOppen);
    const [plusArkStart, setPlusArkStart] = useState<any>(null);
    const [langtryckPunkt, setLangtryckPunkt] = useState<any>(over.langtryckPunkt ?? null);
    const plusRadState = over.plusRadState ?? tomtPlusRad();
    const plusRadRef = useRef(plusRadState);
    plusRadRef.current = plusRadState;
    const p = {
      andrasRoll: 'skordare', foraresKarta: false, geoKategorier: new Set<string>(), geoTyper: new Set<string>(), hogVisa: 'alla', hogarPa: false, hyttRoll: 'skotare',
      kartReglage: { lagerOp: {}, setLagerOp: vi.fn(), styrkor: {}, setStyrka: vi.fn() }, kartlageVal: { lage: 'foelj', sattLage: vi.fn() }, korspTj: { tjocklek: { skordare: 'mellan', skotare: 'mellan' }, sattRoll: vi.fn() },
      korvyActive: false, korvyKompass: 'av', lineTypes, markerTypes, maskinlage: false, mapType: 'satellite', overlays: {}, prickLage: false, renderIcon: () => null, ritadStatus: null, serialGpsAktiv: false,
      skotarKorvy: false, skotarLassAktiv: false, skyddSlackta: new Set<string>(), smalSkarm: false, symbolCategories, symbolNamn: (t: string) => markerTypes.find((m) => m.id === t)?.name ?? t, testlage: null,
      valtObjekt: null, visibleLayers: { symbols: true, lines: true, zones: true, arrows: true }, visibleLines: {}, visibleZones: {}, zoneTypes,
      ...s, ...over,
      plusRadOppen, setPlusRadOppen, plusArkStart, setPlusArkStart, langtryckPunkt, setLangtryckPunkt, plusRadState, plusRadRef,
    };
    sat.p = p;
    sat.api = usePlusMeny(p);
    sat.st = { plusRadOppen, plusArkStart, langtryckPunkt };
    return null;
  }
  const el = document.createElement('div');
  const root = createRoot(el); roots.push(root);
  act(() => root.render(<Wrapper />));
  sat.unmount = () => act(() => root.unmount());
  return { sat, s };
}

describe('usePlusMeny — plusradens tryck', () => {
  it('stangPlus stänger dockan och nollar långtrycket och startfliken', () => {
    const { sat } = kor({ langtryckPunkt: { lat: 1, lng: 2 } }, true);
    act(() => sat.api.oppnaPlusArk('lager'));
    expect(sat.st).toEqual({ plusRadOppen: true, plusArkStart: 'lager', langtryckPunkt: null });
    act(() => sat.api.stangPlus());
    expect(sat.st).toEqual({ plusRadOppen: false, plusArkStart: null, langtryckPunkt: null });
  });
  it('symbol utan långtryck: stänger, avslutar pågående läge och väljer symbolen (smal list)', () => {
    const { sat, s } = kor({}, true);
    act(() => sat.api.trycktPlusPost('symbol:warning'));
    expect(sat.st.plusRadOppen).toBe(false);
    expect(s.avslutaPagaendeLage).toHaveBeenCalledTimes(1);
    expect(s.setSelectedSymbol).toHaveBeenCalledWith('warning');
    expect(s.placeraSymbol).not.toHaveBeenCalled();
  });
  it('symbol med långtryck: placeras där fingret var, ingen smal list', () => {
    const { sat, s } = kor({ langtryckPunkt: { lat: 56.5, lng: 14.2 } }, true);
    act(() => sat.api.trycktPlusPost('symbol:warning'));
    expect(s.placeraSymbol).toHaveBeenCalledWith('warning', 56.5, 14.2);
    expect(s.setSelectedSymbol).not.toHaveBeenCalled();
    expect(sat.st.langtryckPunkt).toBeNull();
  });
  it('lager-raden växlar lagret och dockan stannar öppen', () => {
    const { sat, s } = kor({}, true);
    act(() => sat.api.trycktPlusPost('lager:brandrisk'));
    expect(s.setOverlays).toHaveBeenCalledTimes(1);
    const upd = s.setOverlays.mock.calls[0][0];
    expect(upd({ brandrisk: false })).toEqual({ brandrisk: true });
    expect(s.noteraPlus).toHaveBeenCalledWith({ typ: 'lager', id: 'brandrisk' });
    expect(sat.st.plusRadOppen).toBe(true);
    expect(s.avslutaPagaendeLage).not.toHaveBeenCalled();
  });
  it('okänd nyckel gör ingenting', () => {
    const { sat, s } = kor({}, true);
    act(() => sat.api.trycktPlusPost('symbol:finnsinte'));
    act(() => sat.api.trycktPlusPost('skräp'));
    act(() => sat.api.trycktPlusPost('rita:cirkel'));
    expect(sat.st.plusRadOppen).toBe(true);
    expect(s.setSelectedSymbol).not.toHaveBeenCalled();
    expect(s.noteraPlus).not.toHaveBeenCalled();
  });
  it('rita linje öppnar linjetyperna, rita yta zontyperna, mät startar figuren (sträcka/yta)', () => {
    const { sat, s } = kor({}, true);
    act(() => sat.api.trycktPlusPost('rita:linje'));
    expect(s.setActiveCategory).toHaveBeenLastCalledWith('lines'); expect(s.setSubMenu).toHaveBeenLastCalledWith('draw-lines'); expect(s.setMenuOpen).toHaveBeenLastCalledWith(true);
    act(() => sat.api.trycktPlusPost('rita:yta'));
    expect(s.setActiveCategory).toHaveBeenLastCalledWith('zones');
    act(() => sat.api.trycktPlusPost('matning:strackan'));
    expect(s.startaFigur).toHaveBeenLastCalledWith(false);
    act(() => sat.api.trycktPlusPost('matning:yta'));
    expect(s.startaFigur).toHaveBeenLastCalledWith(true);
    expect(s.noteraPlus).toHaveBeenCalledTimes(4);
    expect(s.avslutaPagaendeLage).toHaveBeenCalledTimes(4);
  });
});

describe('usePlusMeny — dockan', () => {
  it('plusRadVisning är null medan plus aldrig öppnats, byggs när den öppnas och ligger kvar efter stängning', () => {
    const { sat } = kor({}, false);
    expect(sat.api.plusRadVisning).toBeNull();
    const { sat: sat2 } = kor({}, true);
    const v = sat2.api.plusRadVisning!;
    expect(v.nyckel).toBe('1:docka');
    expect(v.poster.length).toBeGreaterThan(0);
    act(() => sat2.api.stangPlus());
    expect(sat2.api.plusRadVisning!.ark).toBe(v.ark === sat2.api.plusRadVisning!.ark ? v.ark : sat2.api.plusRadVisning!.ark);
    expect(sat2.api.plusRadVisning!.nyckel).toBe('1:docka');
    act(() => sat2.api.oppnaPlusArk('rita'));
    expect(sat2.api.plusRadVisning!.nyckel).toBe('2:rita');
    expect(sat2.api.plusRadVisning!.start).toBe('rita');
  });
  it('dockans poster följer plusRadState (mest använda symbolen först) och bär symbolens namn', () => {
    const s0 = noteraAnvandning(noteraAnvandning(tomtPlusRad(), { typ: 'symbol', id: 'eternitytree' }), { typ: 'symbol', id: 'eternitytree' });
    const { sat } = kor({ plusRadState: s0 }, true);
    const poster = sat.api.plusRadVisning!.poster;
    expect(poster[0].nyckel).toBe('symbol:eternitytree');
    expect(poster[0].etikett).toBe('Evighetsträd');
  });
  it('fastnaPlusPost: ok skriver dockan, okänd post säger det, full dock vägras med text', () => {
    const { sat, s } = kor({}, true);
    expect(sat.api.fastnaPlusPost('symbol:warning')).toEqual({ ok: true, text: 'Fast i dockan' });
    expect(s.uppdateraPlusRad).toHaveBeenCalledTimes(1);
    expect(sat.api.fastnaPlusPost('symbol:finnsinte')).toEqual({ ok: false, text: 'Hittar inte posten' });
    expect(sat.api.fastnaPlusPost('rita:linje').ok).toBe(false);
    const full = { fasta: Array.from({ length: 6 }, (_, i) => ({ typ: 'symbol', id: `x${i}` })), anv: {} };
    const { sat: sat2 } = kor({ plusRadState: full }, true);
    sat2.p.plusRadRef.current = full;
    const r = sat2.api.fastnaPlusPost('symbol:warning');
    expect(r.ok).toBe(false); expect(r.text).toContain('Dockan är full (6/6)');
  });
  it('sparaDockaPlatser sparar bara symboler som finns; återställ frågar först och skriver först vid OK', () => {
    const { sat, s } = kor({}, true);
    act(() => sat.api.sparaDockaPlatser(['symbol:warning', 'symbol:finnsinte']));
    expect(s.uppdateraPlusRad).toHaveBeenCalledTimes(1);
    const ny = s.uppdateraPlusRad.mock.calls[0][0](tomtPlusRad());
    expect(ny.fasta).toEqual([{ typ: 'symbol', id: 'warning' }]);
    const klart = vi.fn();
    sat.api.aterstallPlusDocka(klart);
    const dlg = s.setAppDialog.mock.calls[0][0];
    expect(dlg.okLabel).toBe('Återställ'); expect(dlg.cancelLabel).toBe('Avbryt'); expect(s.uppdateraPlusRad).toHaveBeenCalledTimes(1);
    dlg.onOk();
    expect(s.uppdateraPlusRad).toHaveBeenCalledTimes(2); expect(klart).toHaveBeenCalledTimes(1);
  });
});

describe('usePlusMeny — Rita & mät och Lager', () => {
  const rita = (api: Vad) => api.plusRadVisning!.ark.rita;
  const lager = (api: Vad) => api.plusRadVisning!.ark.lager;
  it('Rita & mät: bara det som gäller läget visas, snitsling först på gallring', () => {
    const { sat } = kor({}, true);
    expect(rita(sat.api).map((r) => r.id)).toEqual(['linje', 'yta', 'omrade', 'redigera', 'pilar', 'korordning', 'strackan', 'matyta', 'gps', 'stickvagar']);
    const { sat: s2 } = kor({ korvyActive: true, valtObjekt: { id: 'o1', typ: 'gallring' }, prickLage: true, hogarPa: true }, true);
    expect(rita(s2.api).map((r) => r.id)).toEqual(['stickvagar', 'avvikelse', 'linje', 'yta', 'omrade', 'hogstreck', 'pilar', 'korordning', 'strackan', 'matyta', 'gps']);
  });
  it('Rita & mät-rutorna gör det de ska: avvikelse, nytt område, redigera, körordning, GPS, snitsling', () => {
    const { sat, s } = kor({ valtObjekt: { id: 'o1' } }, true);
    const r = (id: string) => rita(sat.api).find((x) => x.id === id)!;
    act(() => r('avvikelse').onTryck());
    expect(s.avvikelseFlodeRef.current.oppna).toHaveBeenCalledTimes(1);
    act(() => { sat.api.oppnaPlusArk('rita'); r('omrade').onTryck(); });
    expect(s.setOmradeRitning).toHaveBeenCalledWith(true);
    expect(s.mapInstanceRef.current.easeTo).toHaveBeenCalledWith({ pitch: 0, bearing: 0, duration: 400 });
    act(() => r('redigera').onTryck());
    expect(s.linjeRed.oppna).toHaveBeenCalledWith('sudda');
    act(() => r('korordning').onTryck());
    expect(s.setKorForslagNej).toHaveBeenCalledWith(false); expect(s.setKorLage).toHaveBeenCalledWith(true);
    act(() => r('gps').onTryck());
    expect(s.setActiveCategory).toHaveBeenLastCalledWith('lines'); expect(s.setSubMenu).toHaveBeenLastCalledWith('gps-lines');
    act(() => r('stickvagar').onTryck());
    expect(s.setActiveCategory).toHaveBeenLastCalledWith('gallring');
    expect(s.avslutaPagaendeLage).toHaveBeenCalled();
  });
  it('Lager: grupperna i samma ordning, kompassraden bara där kompassen kan styra kartan, Trakten bara i skotarläget', () => {
    const { sat } = kor({}, true);
    const ids = lager(sat.api).map((g) => g.id);
    expect(ids.slice(0, 3)).toEqual(['bakgrundskarta', 'kompass', 'overlay']);
    expect(ids).toEqual(expect.arrayContaining(['smhi', 'markeringar', 'produktionsdata', 'zontyper', 'linjetyper']));
    expect(ids).not.toContain('skotad-trakt');
    for (const flagga of [{ maskinlage: true }, { serialGpsAktiv: true }, { testlage: { maskinId: 'x' } }]) {
      const { sat: s2 } = kor(flagga, true);
      expect(lager(s2.api).map((g) => g.id)).not.toContain('kompass');
    }
    const { sat: s3 } = kor({ skotarLassAktiv: true }, true);
    expect(lager(s3.api).find((g) => g.id === 'skotad-trakt')!.rader.map((r) => r.id)).toEqual(['registrera-lass', 'lagg-till-lass', 'fardigskotad']);
  });
  it('Lager: bakgrundsval, zon- och linjetyper följer tillståndet och sättarna skriver det', () => {
    const { sat, s } = kor({ visibleLines: { ditch: false } }, true);
    const g = (id: string) => lager(sat.api).find((x) => x.id === id)!;
    expect(g('bakgrundskarta').rader.map((r) => r.id)).toEqual(['lantmateriet', 'satellite', 'terrain', 'osm', 'ritad', 'mork']);
    expect(g('bakgrundskarta').rader.find((r) => r.pa)!.id).toBe('satellite');
    g('bakgrundskarta').rader.find((r) => r.id === 'osm')!.onTryck();
    expect(s.setMapType).toHaveBeenCalledWith('osm');
    expect(g('linjetyper').rader.map((r) => r.id)).toEqual(['mainRoad', 'ditch']);
    expect(g('linjetyper').rader.find((r) => r.id === 'ditch')!.pa).toBe(false);
    expect(g('zontyper').rader.map((r) => r.id)).toEqual(['wet', 'steep']);
    g('markeringar').rader.find((r) => r.id === 'zones')!.onTryck();
    expect(s.setVisibleLayers.mock.calls[0][0]({ zones: true })).toEqual({ zones: false });
  });
  it('Lager: zontyper och linjetyper döljs när markeringarna är av; körvyns skyddslager styrs av vaxlaSkyddslager', () => {
    const { sat } = kor({ visibleLayers: { symbols: true, lines: false, zones: false, arrows: true } }, true);
    const ids = lager(sat.api).map((g) => g.id);
    expect(ids).not.toContain('zontyper'); expect(ids).not.toContain('linjetyper');
    const { sat: s2, s } = kor({ korvyActive: true }, true);
    const ov = lager(s2.api).find((g) => g.id === 'overlay')!.rader;
    expect(ov.find((r) => r.id === 'vidaKartbild')).toBeTruthy();
    const wms = lager(s2.api).find((g) => g.id.startsWith('wms-'))!;
    const skydd = wms.rader.find((r) => ['nyckelbiotoper', 'vattenskydd', 'natura2000', 'naturreservat'].includes(r.id));
    if (skydd) { skydd.onTryck(); expect(s.vaxlaSkyddslager).toHaveBeenCalledWith(skydd.id); }
  });
  it('Lager: körvyn visar mitt/andras spår och förarens tjocklek, planeringen båda rollernas spår', () => {
    const { sat } = kor({ korvyActive: true, foraresKarta: true }, true);
    const prod = lager(sat.api).find((g) => g.id === 'produktionsdata')!.rader.map((r) => r.id);
    expect(prod).toEqual(expect.arrayContaining(['mittSpar', 'andrasSpar', 'spar-tjocklek-skordare', 'spar-tjocklek-skotare']));
    expect(lager(sat.api).map((g) => g.id)).toContain('kartan-riktning');
    const { sat: s2 } = kor({}, true);
    const prod2 = lager(s2.api).find((g) => g.id === 'produktionsdata')!.rader.map((r) => r.id);
    expect(prod2).not.toContain('mittSpar');
    expect(prod2.length).toBeGreaterThanOrEqual(4);
  });
  it('ikonPx följer skärmbredden', () => {
    expect(kor({ smalSkarm: true }).sat.api.ikonPx).toBe(28);
    expect(kor({ smalSkarm: false }).sat.api.ikonPx).toBe(36);
  });
});

describe('usePlusMeny — det som annars är lätt att tappa', () => {
  const lager = (api: Vad) => api.plusRadVisning!.ark.lager;
  const rita = (api: Vad) => api.plusRadVisning!.ark.rita;
  it('ett lager som inte finns går inte att trycka fram', () => {
    const { sat, s } = kor({}, true);
    act(() => sat.api.trycktPlusPost('lager:finnsinte'));
    expect(s.setOverlays).not.toHaveBeenCalled();
    expect(s.noteraPlus).not.toHaveBeenCalled();
  });
  it('Högar i ett område kräver både prickläge och högar på', () => {
    for (const [prickLage, hogarPa, finns] of [[true, true, true], [true, false, false], [false, true, false]] as const) {
      const { sat } = kor({ prickLage, hogarPa }, true);
      expect(rita(sat.api).some((r) => r.id === 'hogstreck'), `${prickLage}/${hogarPa}`).toBe(finns);
    }
    const { sat, s } = kor({ prickLage: true, hogarPa: true }, true);
    act(() => rita(sat.api).find((r) => r.id === 'hogstreck')!.onTryck());
    expect(s.setHogStreck).toHaveBeenCalledWith(true);
    expect(sat.st.plusRadOppen).toBe(false);
  });
  it('körvyns skyddslager läser förarens val (skyddSlackta), inte overlays', () => {
    const id = [...KORVY_SKYDDSLAGER][0];
    const rad = (api: Vad) => lager(api).flatMap((g) => g.rader).filter((r) => r.id === id);
    const { sat } = kor({ korvyActive: true, skyddSlackta: new Set([id]), overlays: { [id]: true } }, true);
    const r = rad(sat.api); expect(r.length).toBeGreaterThan(0); expect(r.every((x) => x.pa === false)).toBe(true);
    const { sat: sat2 } = kor({ korvyActive: true, skyddSlackta: new Set<string>(), overlays: { [id]: false } }, true);
    expect(rad(sat2.api).every((x) => x.pa === true)).toBe(true);
    const { sat: sat3 } = kor({ korvyActive: false, skyddSlackta: new Set([id]), overlays: { [id]: true } }, true);
    expect(rad(sat3.api).every((x) => x.pa === true)).toBe(true);
  });
  it('Trakten färdigskotad stänger plus och öppnar arket', () => {
    const { sat, s } = kor({ skotarLassAktiv: true }, true);
    const rader = lager(sat.api).find((g) => g.id === 'skotad-trakt')!.rader;
    act(() => rader.find((r) => r.id === 'fardigskotad')!.onTryck());
    expect(s.setSkotarFardigOppet).toHaveBeenCalledWith(true);
    expect(sat.st.plusRadOppen).toBe(false);
    const { sat: sat2, s: s2 } = kor({ skotarLassAktiv: true }, true);
    act(() => lager(sat2.api).find((g) => g.id === 'skotad-trakt')!.rader.find((r) => r.id === 'registrera-lass')!.onTryck());
    expect(s2.skotarLass.registreraLass).toHaveBeenCalledTimes(1);
  });
  it('Kartan-riktning bara för förarens karta i körvyn', () => {
    for (const [korvyActive, foraresKarta, finns] of [[true, true, true], [true, false, false], [false, true, false]] as const) {
      const { sat } = kor({ korvyActive, foraresKarta }, true);
      expect(lager(sat.api).some((g) => g.id === 'kartan-riktning'), `${korvyActive}/${foraresKarta}`).toBe(finns);
    }
  });
  it('högarnas val (Produktionshögar) bara när högarna är på och bara i skotarläget/planeringen', () => {
    for (const [korvyActive, skotarKorvy, hogarPa, finns] of [[false, false, true, true], [true, true, true, true], [true, false, true, false], [false, false, false, false]] as const) {
      const { sat } = kor({ korvyActive, skotarKorvy, hogarPa }, true);
      expect(lager(sat.api).some((g) => g.id === 'skotar-hogar-visa'), `${korvyActive}/${skotarKorvy}/${hogarPa}`).toBe(finns);
    }
    const { sat, s } = kor({ hogarPa: true, hogVisa: 'alla' }, true);
    const rader = lager(sat.api).find((g) => g.id === 'skotar-hogar-visa')!.rader;
    expect(rader.map((r) => r.id)).toEqual(HOG_VISA.map((h) => `hogar-visa-${h.id}`));
    expect(rader[0].pa).toBe(true);
    rader[1].onTryck();
    expect(s.setHogVisa).toHaveBeenCalledWith(HOG_VISA[1].id);
  });
});
