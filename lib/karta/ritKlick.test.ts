// Tryckhanteraren för ritlägena (steg 2B-6a): varje gren gör exakt det originalet gjorde. Fakes för sidans tillstånd; ingen karta behövs.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { skapaRitKlick, type RitKlickIn } from './ritKlick';

const e = (lat = 56.5, lng = 14.5) => ({ lngLat: { lat, lng } });

function bygg(over: Partial<RitKlickIn> = {}) {
  const anrop: any[] = [];
  const logg = (namn: string) => (...a: any[]) => { anrop.push([namn, ...a]); };
  const h: RitKlickIn = {
    larmPlacering: false, isDrawingMode: false, selectedSymbol: null, isArrowMode: false, arrowType: null,
    tvaTryckTyper: ['koruppbacka', 'fellingtree'], markers: [{ id: 1 }], markerMenuOpen: null,
    justEndedDrag: { current: false }, larmPlaceringFromRef: { current: 'karta' },
    placeraSymbolRef: { current: (t, la, lo) => { anrop.push(['placera', t, la, lo]); } },
    latLonToSvg: (la, lo) => ({ x: lo * 10, y: la * 10 }), svgToLatLon: (x, y) => ({ lat: y / 10, lon: x / 10 }),
    saveToHistory: logg('historik'), setMarkers: (f) => { anrop.push(['setMarkers', f([{ id: 1 }])]); },
    setInfoLarmLat: logg('larmLat'), setInfoLarmLng: logg('larmLng'), setInfoLarmKalla: logg('larmKalla'),
    setLarmPlacering: logg('larmPlacering'), setTraktOpen: logg('traktOpen'), setIsArrowMode: logg('arrowMode'),
    setArrowType: logg('arrowType'), setMarkerMenuOpen: logg('menyStang'),
    ...over,
  };
  return { h, anrop, klick: skapaRitKlick(h) };
}

afterEach(() => { vi.unstubAllGlobals(); });

describe('larmplats', () => {
  it('sätter koordinaten (6 decimaler), källan egen och stänger läget', () => {
    const { klick, anrop } = bygg({ larmPlacering: true });
    klick(e(56.1234567, 14.7654321));
    expect(anrop).toEqual([['larmLat', '56.123457'], ['larmLng', '14.765432'], ['larmKalla', 'egen'], ['larmPlacering', false]]);
  });
  it('öppnar traktpanelen igen bara när flytten startade därifrån', () => {
    const a = bygg({ larmPlacering: true, larmPlaceringFromRef: { current: 'trakt' } });
    a.klick(e());
    expect(a.anrop.map((x) => x[0])).toContain('traktOpen');
    const b = bygg({ larmPlacering: true });
    b.klick(e());
    expect(b.anrop.map((x) => x[0])).not.toContain('traktOpen');
  });
  it('vibrerar 30 ms när enheten kan, och stannar annars tyst', () => {
    const v = vi.fn();
    vi.stubGlobal('navigator', { vibrate: v });
    bygg({ larmPlacering: true }).klick(e());
    expect(v).toHaveBeenCalledWith(30);
    vi.stubGlobal('navigator', {});
    expect(() => bygg({ larmPlacering: true }).klick(e())).not.toThrow();
  });
  it('larmplatsen går före symbolen även om en symbol är vald', () => {
    const { klick, anrop } = bygg({ larmPlacering: true, selectedSymbol: 'warning' });
    klick(e());
    expect(anrop.some((x) => x[0] === 'placera')).toBe(false);
  });
});

describe('symbol', () => {
  it('lägger symbolen där trycket träffade, via placeraSymbol', () => {
    const { klick, anrop } = bygg({ selectedSymbol: 'warning' });
    klick(e(56.5, 14.5));
    expect(anrop).toEqual([['placera', 'warning', 56.5, 14.5]]);
  });
  it('gör inget i ritläge för linje/yta', () => {
    const { klick, anrop } = bygg({ selectedSymbol: 'warning', isDrawingMode: true });
    klick(e());
    expect(anrop).toEqual([]);
  });
  it('tål att placeraSymbol saknas (ännu ej monterad)', () => {
    const { klick, anrop } = bygg({ selectedSymbol: 'warning', placeraSymbolRef: { current: null } });
    expect(() => klick(e())).not.toThrow();
    expect(anrop).toEqual([]);
  });
});

describe('pil', () => {
  it('de tvåtrycks-typerna (kör upp, fällträd) hanteras inte här', () => {
    for (const t of ['koruppbacka', 'fellingtree']) {
      const { klick, anrop } = bygg({ isArrowMode: true, arrowType: t });
      klick(e());
      expect(anrop, t).toEqual([]);
    }
  });
  it('en enkel pil byggs av nyPil, sparar historik, läggs sist och läget släpps', () => {
    const { klick, anrop } = bygg({ isArrowMode: true, arrowType: 'drivedirection' });
    klick(e(56.5, 14.5));
    expect(anrop.map((x) => x[0])).toEqual(['historik', 'setMarkers', 'arrowMode', 'arrowType']);
    const ny = anrop[1][1][1];
    expect(ny).toMatchObject({ isArrow: true, arrowType: 'drivedirection', rotation: 0, x: 145, y: 565, lat: 56.5, lng: 14.5 });
    expect(anrop[2]).toEqual(['arrowMode', false]);
    expect(anrop[3]).toEqual(['arrowType', null]);
  });
  it('en pil i ritläge sätts inte', () => {
    const { klick, anrop } = bygg({ isArrowMode: true, arrowType: 'drivedirection', isDrawingMode: true });
    klick(e());
    expect(anrop).toEqual([]);
  });
});

describe('tryck på tom karta', () => {
  it('stänger ett öppet markörmeny', () => {
    const { klick, anrop } = bygg({ markerMenuOpen: { id: 1 } });
    klick(e());
    expect(anrop).toEqual([['menyStang', null]]);
  });
  it('lämnar menyn när ett drag just avslutats', () => {
    const { klick, anrop } = bygg({ markerMenuOpen: { id: 1 }, justEndedDrag: { current: true } });
    klick(e());
    expect(anrop).toEqual([]);
  });
  it('gör ingenting utan öppen meny', () => {
    const { klick, anrop } = bygg();
    klick(e());
    expect(anrop).toEqual([]);
  });
  it('i ritläge för linje/yta hanteras trycket inte här (punkten tas av pekarhändelserna)', () => {
    const { klick, anrop } = bygg({ isDrawingMode: true, markerMenuOpen: { id: 1 } });
    klick(e());
    expect(anrop).toEqual([]);
  });
});
