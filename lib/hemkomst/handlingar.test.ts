import { describe, expect, it } from 'vitest';
import { andringFor } from './handlingar';
import type { Pass } from './regler';

const nu = Date.parse('2026-12-08T12:00:00.000Z');
const pass = (p: Partial<Pass> = {}): Pass => ({
  id: 'p1', medarbetare_id: 'm1', startad_tid: '2026-12-08T07:00:00.000Z', hem_senast: '2026-12-08T16:00:00.000Z', avslutad_tid: null, larm_tid: null,
  senaste_lat: null, senaste_lng: null, senaste_pos_tid: null, senast_hord_tid: '2026-12-08T07:00:00.000Z', ...p,
});

describe('andringFor', () => {
  it('borta och motorsåg startar frågorna, tillbaka stoppar dem', () => {
    expect(andringFor('borta', pass(), nu)).toEqual({ kontroll_orsak: 'borta', kontroll_start: '2026-12-08T12:00:00.000Z', kontroll_senast: '2026-12-08T12:45:00.000Z' });
    expect(andringFor('motorsag', pass(), nu)).toMatchObject({ kontroll_orsak: 'motorsag', kontroll_senast: '2026-12-08T12:45:00.000Z' });
    expect(andringFor('tillbaka', pass({ kontroll_orsak: 'borta' }), nu)).toEqual({ kontroll_orsak: null, kontroll_start: null, kontroll_senast: null });
  });
  it('borta skriver aldrig över ett pågående motorsågsjobb', () => {
    expect(andringFor('borta', pass({ kontroll_orsak: 'motorsag' }), nu)).toEqual({});
  });
  it('Har sällskap pausar en timme, Allt bra och klockans livstecken flyttar fristen 45 min', () => {
    expect(andringFor('sallskap', pass({ kontroll_orsak: 'borta' }), nu)).toEqual({ kontroll_senast: '2026-12-08T13:00:00.000Z' });
    expect(andringFor('allt_bra', pass({ kontroll_orsak: 'motorsag' }), nu)).toEqual({ kontroll_senast: '2026-12-08T12:45:00.000Z' });
    expect(andringFor('vakt', pass({ kontroll_orsak: 'motorsag' }), nu)).toEqual({ kontroll_senast: '2026-12-08T12:45:00.000Z' });
    expect(andringFor('allt_bra', pass(), nu)).toEqual({});
  });
  it('klockans larm sätter larmet direkt, med orsaken stilla', () => {
    expect(andringFor('larm', pass({ kontroll_orsak: 'motorsag' }), nu)).toEqual({ larm_tid: '2026-12-08T12:00:00.000Z', larm_orsak: 'stilla' });
  });
  it('hemma stänger passet och frågorna', () => {
    expect(andringFor('hemma', pass({ kontroll_orsak: 'borta' }), nu)).toMatchObject({ avslutad_tid: '2026-12-08T12:00:00.000Z', kontroll_orsak: null });
  });
});

describe('bil', () => {
  it('kör stoppar frågorna (föraren är inte ute i skogen), ändrar inget utan frågor', () => {
    expect(andringFor('kor', pass({ kontroll_orsak: 'borta' }), nu)).toEqual({ kontroll_orsak: null, kontroll_start: null, kontroll_senast: null });
    expect(andringFor('kor', pass(), nu)).toEqual({});
  });
});
