import { describe, it, expect } from 'vitest';
import { lofteMotPlan, loftenForTrakt, rollForKrav } from './plan';
import type { Tidskrav } from './tidskrav';

const IDAG = '2026-12-04';
const k = (p: Partial<Tidskrav>): Tidskrav => ({ id: 'k', objekt_id: 'o', markagare: null, plats_text: null, lat: null, lng: null, vad: 'slutavverkning', nar_typ: 'senast', datum: '2026-12-20', anteckning: null, skapad_av: null, skapad_at: '2026-12-01T00:00:00Z', klar_at: null, ...p });
const giant = (fran: string, till: string | null, ca = false) => ({ maskin: 'Giant', fran, till, ca });

describe('löftet mot planen', () => {
  it('sent: orange med dagarna, och en Att göra-rad', () => {
    expect(lofteMotPlan(k({}), giant('2026-12-10', '2026-12-28', true), IDAG)).toMatchObject({ sent: true, kort: 'Lovat 20 dec · 8 dagar sent', lang: 'Slutavverkning senast 20 dec – Giant blir klar ca 28 dec.' });
    expect(lofteMotPlan(k({}), giant('2026-12-10', '2026-12-21'), IDAG).kort).toBe('Lovat 20 dec · 1 dag sent');
  });
  it('i tid: ✓ (samma dag räknas som i tid)', () => {
    expect(lofteMotPlan(k({}), giant('2026-12-10', '2026-12-20'), IDAG)).toMatchObject({ sent: false, kort: 'Lovat 20 dec ✓', lang: null });
  });
  it('inget datum eller ingen maskin: sägs, aldrig ett ✓', () => {
    expect(lofteMotPlan(k({}), giant('2026-12-10', null), IDAG).kort).toBe('Lovat 20 dec · klar-datum saknas');
    expect(lofteMotPlan(k({}), null, IDAG)).toMatchObject({ kort: 'Lovat 20 dec · ingen maskin', lang: 'Slutavverkning senast 20 dec – ingen maskin har trakten.' });
  });
  it('tidigast: orange bara om maskinen börjar före dagen', () => {
    const t = k({ nar_typ: 'tidigast', datum: '2027-01-10' });
    expect(lofteMotPlan(t, giant('2027-01-05', '2027-01-20'), IDAG)).toMatchObject({ sent: true, kort: 'Tidigast 10 jan 2027 · börjar för tidigt' });
    expect(lofteMotPlan(t, giant('2027-01-12', '2027-01-20'), IDAG)).toMatchObject({ sent: false, kort: 'Tidigast 10 jan 2027', lang: null });
  });
  it('flera krav: det som inte håller först; avbockade och andra trakter räknas inte', () => {
    const l = loftenForTrakt([k({ id: 'a', datum: '2026-12-30' }), k({ id: 'b', datum: '2026-12-15' }), k({ id: 'c', klar_at: 'x' }), k({ id: 'd', objekt_id: 'x' })], 'o', () => giant('2026-12-01', '2026-12-20'), IDAG);
    expect(l.map((x) => [x.krav.id, x.sent])).toEqual([['b', true], ['a', false]]);
  });
  it('rollen: virket är skördarens, GROT och energiklippning den som kör', () => {
    expect([rollForKrav('slutavverkning'), rollForKrav('gallring'), rollForKrav('grot'), rollForKrav('energiklippning')]).toEqual(['skordare', 'skordare', 'alla', 'alla']);
  });
});
