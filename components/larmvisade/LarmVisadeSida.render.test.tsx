// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import LarmVisadeSida, { lankTill, SIDA_MAX } from './LarmVisadeSida';
import type { LarmVisadRad } from '@/lib/larm/larmVisade';

const rad = (id: string, e: Partial<LarmVisadRad> = {}): LarmVisadRad => ({ id, visad_at: '2026-12-01T14:28:59Z', sett_at: null, forare_id: 'k', forare_namn: 'H8E -26', utford_av: 'martin', maskin_id: 'R64428', marker_type: 'steep', marker_name: 'Brant', grupp: 'fara', avstand_m: null, ...e });
const personer = new Map([['martin', 'Martin'], ['oskar', 'Oskar']]);
const trakt = (rader: LarmVisadRad[]) => ({ objekt_id: 'o1', namn: 'Brokamåla 1:5 V-H -26', rader, personer, maskiner: { R64428: 'H8E -26' } });
const html = (p: Parameters<typeof LarmVisadeSida>[0]) => renderToStaticMarkup(<LarmVisadeSida {...p} />);
/** Text utan taggar (Svarsrad bryter mellan delarna i egna spans). */
const txt = (p: Parameters<typeof LarmVisadeSida>[0]) => html(p).replace(/<[^>]+>/g, '');

describe('Admin › Larm visade', () => {
  it('trakter: en rad per trakt med visade och kvitterade, länk till traktens sida', () => {
    const h = html({ trakter: [{ objekt_id: 'o1', namn: 'Brokamåla', visade: 52, kvitterade: 7, senast: '2026-12-01T17:27:35Z' }], forare: null, alla: false, fel: null });
    expect(h).toContain('Brokamåla'); expect(h).toContain('visade 52'); expect(h).toContain('kvitterade 7'); expect(h).toContain('/admin/larm-visade?objekt=o1');
  });
  it('trakt + förare: "Larm visade N · kvitterade M" och listan (tid, vad, avstånd, Sett eller inte)', () => {
    const h = txt({ trakter: [], forare: null, alla: false, fel: null, trakt: trakt([rad('1'), rad('2', { grupp: 'kultur', marker_name: 'Kulturminne', avstand_m: 31, sett_at: '2026-12-01T14:29:10Z' })]) });
    expect(h).toContain('Larm visade 2 · kvitterade 1'); expect(h).toContain('Kulturminne · 31 m'); expect(h).toContain('Sett 15:29'); expect(h).toContain('Fara – ingen Sett');
    expect(h).toContain('Martin'); expect(h).toContain('H8E -26');
  });
  it('vald förare filtrerar listan och summan', () => {
    const rader = [rad('1'), rad('2', { utford_av: 'oskar', marker_name: 'Varning' }), rad('3', { utford_av: 'oskar', marker_name: 'Varning' })];
    const p = { trakter: [], forare: 'oskar', alla: false, fel: null, trakt: trakt(rader) };
    expect(txt(p)).toContain('Oskar: Larm visade 2 · kvitterade 0'); expect(html(p)).toContain('data-larm="2"'); expect(html(p)).not.toContain('data-larm="1"');
  });
  it('en lång lista kortas till 100 med länk till resten', () => {
    const rader = Array.from({ length: SIDA_MAX + 20 }, (_, i) => rad(String(i), { visad_at: new Date(Date.UTC(2026, 11, 1, 8, 0, i)).toISOString() }));
    const h = html({ trakter: [], forare: null, alla: false, fel: null, trakt: trakt(rader) });
    expect((h.match(/data-larm=/g) ?? []).length).toBe(SIDA_MAX); expect(h).toContain(`Visa alla ${SIDA_MAX + 20}`);
    expect((html({ trakter: [], forare: null, alla: true, fel: null, trakt: trakt(rader) }).match(/data-larm=/g) ?? []).length).toBe(SIDA_MAX + 20);
  });
  it('läsfel säger det, aldrig "inga larm"', () => {
    const h = html({ trakter: [], forare: null, alla: false, fel: 'Kunde inte läsa larmen' });
    expect(h).toContain('Kunde inte läsa larmen'); expect(h).not.toContain('Inga larm har visats');
  });
  it('inga larm än: sägs i ord', () => { expect(html({ trakter: [], forare: null, alla: false, fel: null })).toContain('Inga larm har visats'); });
  it('länkarna bär trakt och förare', () => {
    expect(lankTill({})).toBe('/admin/larm-visade'); expect(lankTill({ objekt: 'o1', forare: 'm' })).toBe('/admin/larm-visade?objekt=o1&forare=m'); expect(lankTill({ objekt: 'o1', alla: true })).toBe('/admin/larm-visade?objekt=o1&alla=1');
  });
});
