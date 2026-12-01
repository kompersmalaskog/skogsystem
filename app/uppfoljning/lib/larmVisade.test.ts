import { describe, expect, it } from 'vitest';
import { byggLarmVisade, settText, type LarmVisadRad } from './larmVisade';

const r = (id: string, extra: Partial<LarmVisadRad> = {}): LarmVisadRad => ({
  id, visad_at: '2026-12-01T07:20:00Z', sett_at: null, forare_id: 'maskin-1', forare_namn: 'H8E -26', utford_av: 'martin', maskin_id: 'R64428',
  marker_type: 'steep', marker_name: 'Brant', grupp: 'fara', avstand_m: 12, ...extra,
});
const namn = new Map([['martin', 'Martin'], ['oskar', 'Oskar'], ['maskin-1', 'H8E -26']]);
const maskiner = { R64428: 'H8E -26' };

describe('Larm visade per trakt och förare', () => {
  it('"visade N · kvitterade M": Sett räknas bara när den trycktes', () => {
    const v = byggLarmVisade([r('1'), r('2', { grupp: 'natur', sett_at: '2026-12-01T07:20:09Z' }), r('3', { grupp: 'natur' })], namn, maskiner);
    expect(v.text).toBe('Larm visade 3 · kvitterade 1');
    expect(v.forare).toHaveLength(1);
  });

  it('förare = den som körde (utford_av), inte maskinkontot; maskinen står bredvid', () => {
    const v = byggLarmVisade([r('1'), r('2', { utford_av: 'oskar' })], namn, maskiner);
    expect(v.forare.map((f) => f.namn).sort()).toEqual(['Martin', 'Oskar']);
    expect(v.forare[0].maskin).toBe('H8E -26');
  });

  it('utan utford_av (inte uträknad än) faller det tillbaka på den som var inloggad', () => {
    const v = byggLarmVisade([r('1', { utford_av: null, forare_id: 'oskar', forare_namn: 'Oskar' })], namn, maskiner);
    expect(v.forare[0].namn).toBe('Oskar');
  });

  it('listan: tid i svensk tid, vad, avstånd och Sett — nyast först', () => {
    const v = byggLarmVisade([r('1', { visad_at: '2026-12-01T07:20:00Z' }), r('2', { visad_at: '2026-12-01T08:05:00Z', marker_name: 'El-ledning', avstand_m: 38, grupp: 'natur', sett_at: '2026-12-01T08:05:06Z' })], namn, maskiner);
    const [a, b] = v.forare[0].poster;
    expect(a.tid).toBe('1 dec 09:05'); expect(a.vad).toBe('El-ledning'); expect(a.avstand).toBe('38 m'); expect(a.sett).toBe('Sett 09:05');
    expect(b.sett).toBe('Fara – ingen Sett');
  });

  it('en Röd utan Sett säger det; en annan utan Sett säger "Inte sett"', () => {
    expect(settText({ sett_at: null, grupp: 'fara' })).toBe('Fara – ingen Sett');
    expect(settText({ sett_at: null, grupp: 'kultur' })).toBe('Inte sett');
  });

  it('inga rader: noll, ingen förare', () => {
    const v = byggLarmVisade([], namn, maskiner);
    expect(v.visade).toBe(0); expect(v.forare).toEqual([]); expect(v.text).toBe('Larm visade 0 · kvitterade 0');
  });

  it('saknas allt namn står "Okänd förare", aldrig ett id', () => {
    const v = byggLarmVisade([r('1', { utford_av: 'x', forare_id: 'y', forare_namn: null })], new Map(), {});
    expect(v.forare[0].namn).toBe('Okänd förare');
  });
});
