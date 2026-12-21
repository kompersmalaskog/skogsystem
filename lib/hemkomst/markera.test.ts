import { describe, expect, it } from 'vitest';
import { byggMarkering, lasTillbaka, latLonTillSvg, MARKERA_SLAG, type MarkeraIn } from './markera';
import { svgToLatLon } from '@/lib/kartkoordinater';
import { AVSLUTAD } from './trakter';
import { gruppForSymbol } from '@/lib/larm/grupper';

const objekt = { id: 'o1', lat: 56.7, lng: 15.5, kartbild_bounds: null, status: 'pagaende' };
const bas = (x: Partial<MarkeraIn> = {}): MarkeraIn => ({
  objekt, slag: 'fara', lat: 56.7012, lng: 15.5031, noggrannhet: 4, id: 1797600000000,
  medarbetare: { id: 'm1', namn: 'Martin Svensson' }, nu: 1797600000123, ...x,
});

describe('latLonTillSvg', () => {
  it('är exakt invers till svgToLatLon (zoom 15 och 16)', () => {
    for (const zoom of [15, 16]) {
      const c = { lat: 56.7, lng: 15.5, zoom };
      const p = latLonTillSvg(56.7034, 15.4972, c);
      const q = svgToLatLon(p.x, p.y, c);
      expect(q.lat).toBeCloseTo(56.7034, 9);
      expect(q.lng).toBeCloseTo(15.4972, 9);
    }
  });
});

describe('byggMarkering', () => {
  it('Fara blir en vanlig symbol i Fara-gruppen, där klockan stod', () => {
    const r = byggMarkering(bas(), AVSLUTAD);
    if (!r.ok) throw new Error(r.fel);
    expect(r.rad).toMatchObject({ objekt_id: 'o1', marker_id: '1797600000000', typ: 'symbol' });
    expect(r.rad.data).toMatchObject({ type: 'warning', isMarker: true, comment: '', andradAvNamn: 'Martin', franKlockan: true, noggrannhetM: 4 });
    expect(gruppForSymbol(r.rad.data.type as string)).toBe('fara');
    const q = lasTillbaka(r.rad, objekt);
    expect(q.lat).toBeCloseTo(56.7012, 7);
    expect(q.lng).toBeCloseTo(15.5031, 7);
  });
  it('de fyra valen har appens grupper', () => {
    expect(Object.values(MARKERA_SLAG).map(gruppForSymbol)).toEqual(['fara', 'natur', 'kultur', 'blott']);
  });
  it('samma origo som planeringen: bounds går före lat/lng', () => {
    const o = { ...objekt, kartbild_bounds: [[56.69, 15.49], [56.71, 15.51]] };
    const r = byggMarkering(bas({ objekt: o }), AVSLUTAD);
    if (!r.ok) throw new Error(r.fel);
    const q = svgToLatLon(r.rad.data.x as number, r.rad.data.y as number, { lat: 56.7, lng: 15.5, zoom: 15 });
    expect(q.lat).toBeCloseTo(56.7012, 7);
  });
  it('osäker GPS skrivs i kommentaren', () => {
    const r = byggMarkering(bas({ noggrannhet: 31.4 }), AVSLUTAD);
    expect(r.ok && r.rad.data.comment).toBe('Osäker plats ±31 m');
  });
  it('vägrar hellre än gissar', () => {
    expect(byggMarkering(bas({ slag: 'stubbe' }), AVSLUTAD)).toEqual({ ok: false, fel: 'Okänt val' });
    expect(byggMarkering(bas({ objekt: { ...objekt, lat: null, lng: null } }), AVSLUTAD)).toEqual({ ok: false, fel: 'Trakten saknar position' });
    expect(byggMarkering(bas({ objekt: { ...objekt, status: 'avslutat' } }), AVSLUTAD)).toEqual({ ok: false, fel: 'Trakten är avslutad' });
    expect(byggMarkering(bas({ lat: 57.0 }), AVSLUTAD)).toEqual({ ok: false, fel: 'Du står inte i trakten' });
    expect(byggMarkering(bas({ id: 1.5 }), AVSLUTAD)).toEqual({ ok: false, fel: 'Ogiltigt id' });
  });
});
