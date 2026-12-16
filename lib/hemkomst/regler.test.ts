import { describe, expect, it } from 'vitest';
import { forlangd, giltigPosition, hemSenastFel, hemmaText, larmText, passLage, skaLarma, type Pass } from './regler';

const MIN = 60_000;
const HEM = '2026-12-08T16:00:00.000Z'; // 17:00 svensk tid
const hem = Date.parse(HEM);

const pass = (p: Partial<Pass> = {}): Pass => ({
  id: 'p1', medarbetare_id: 'm1', startad_tid: '2026-12-08T07:00:00.000Z', hem_senast: HEM, avslutad_tid: null, larm_tid: null,
  senaste_lat: null, senaste_lng: null, senaste_pos_tid: null, senast_hord_tid: '2026-12-08T07:00:00.000Z', ...p,
});

describe('passLage och skaLarma', () => {
  it('ute före Hem senast, sen under fristen, larm när fristen gått', () => {
    expect(passLage(pass(), hem - 1)).toBe('ute');
    expect(passLage(pass(), hem)).toBe('sen');
    expect(passLage(pass(), hem + 15 * MIN - 1)).toBe('sen');
    expect(passLage(pass(), hem + 15 * MIN)).toBe('larm');
    expect(skaLarma(pass(), hem + 15 * MIN - 1)).toBe(false);
    expect(skaLarma(pass(), hem + 15 * MIN)).toBe(true);
  });
  it('hemma larmar aldrig, och ett larm larmar inte två gånger', () => {
    expect(passLage(pass({ avslutad_tid: HEM }), hem + 99 * MIN)).toBe('hemma');
    expect(skaLarma(pass({ avslutad_tid: HEM }), hem + 99 * MIN)).toBe(false);
    expect(skaLarma(pass({ larm_tid: HEM }), hem + 99 * MIN)).toBe(false);
    expect(passLage(pass({ larm_tid: HEM }), hem - 1)).toBe('larm');
  });
});

describe('hemSenastFel', () => {
  const nu = hem - 3 * 60 * MIN;
  it('kräver en tid minst 15 min och högst 16 h fram', () => {
    expect(hemSenastFel(undefined, nu)).toBe('Välj en tid');
    expect(hemSenastFel('inte en tid', nu)).toBe('Välj en tid');
    expect(hemSenastFel(new Date(nu + 14 * MIN).toISOString(), nu)).toMatch(/minst 15/);
    expect(hemSenastFel(new Date(nu + 15 * MIN).toISOString(), nu)).toBeNull();
    expect(hemSenastFel(new Date(nu + 16 * 60 * MIN).toISOString(), nu)).toBeNull();
    expect(hemSenastFel(new Date(nu + 16 * 60 * MIN + 1).toISOString(), nu)).toMatch(/16 timmar/);
  });
});

describe('forlangd', () => {
  it('lägger en timme på Hem senast före tiden, och på nu efter tiden', () => {
    expect(forlangd(HEM, hem - 30 * MIN)).toBe(new Date(hem + 60 * MIN).toISOString());
    expect(forlangd(HEM, hem + 20 * MIN)).toBe(new Date(hem + 80 * MIN).toISOString());
  });
});

describe('giltigPosition', () => {
  it('tar bara riktiga koordinater', () => {
    expect(giltigPosition(57.1, 15.2)).toEqual({ lat: 57.1, lng: 15.2 });
    expect(giltigPosition(0, 0)).toBeNull();
    expect(giltigPosition('57', 15)).toBeNull();
    expect(giltigPosition(91, 15)).toBeNull();
    expect(giltigPosition(NaN, 15)).toBeNull();
  });
});

describe('texterna', () => {
  it('larmet säger vem, när och vad man ska göra, i svensk tid', () => {
    const t = larmText(pass({ senaste_lat: 57, senaste_lng: 15, senaste_pos_tid: '2026-12-08T15:42:00.000Z' }), 'Martin Svensson');
    expect(t.title).toBe('Martin har inte kommit hem');
    expect(t.body).toBe('Skulle vara hemma 17:00 och har inte svarat. Senast sedd 16:42. Ring Martin nu.');
    expect(larmText(pass(), null).body).toContain('Ingen position.');
  });
  it('avblåsningen skiljer på hemma och ny tid', () => {
    expect(hemmaText(pass({ avslutad_tid: '2026-12-08T16:20:00.000Z' }), 'Martin').title).toBe('Martin är hemma');
    const ny = hemmaText(pass({ hem_senast: '2026-12-08T17:20:00.000Z' }), 'Martin');
    expect(ny.title).toBe('Martin har svarat');
    expect(ny.body).toContain('Ny tid hem 18:20');
  });
});

import { automatik, autoHemSenast, larmGrans, restidMin, nastaKontroll } from './regler';

describe('automatiken', () => {
  const hemPos = { lat: 56.9, lng: 15.3 };
  const trakt = { lat: 57.0, lng: 15.3 }; // ~11 km fågelväg → 11 × 1,4 = 15,6 km → 16 min i 60 km/h
  const nu = Date.parse('2026-12-08T08:05:00.000Z');
  const signal = { tid: '2026-12-08T08:00:00.000Z', ...trakt };

  it('körtiden är fågelväg × 1,4 i 60 km/h, minst 10 minuter', () => {
    expect(restidMin(trakt, hemPos)).toBe(16);
    expect(restidMin(hemPos, hemPos)).toBe(10);
  });
  it('Hem senast = signal + 45 min tystnad + körtid + 30 min marginal', () => {
    expect(autoHemSenast(signal.tid, 16)).toBe('2026-12-08T09:31:00.000Z');
  });
  it('startar ett pass när maskinen kör och inget pass är öppet', () => {
    expect(automatik(null, null, signal, hemPos, nu)).toEqual({ typ: 'starta', hem_senast: '2026-12-08T09:31:00.000Z' });
  });
  it('en gammal signal startar inget, och inte heller en signal från före dagens hemkomst', () => {
    expect(automatik(null, null, signal, hemPos, nu + 20 * MIN).typ).toBe('inget');
    expect(automatik(null, '2026-12-08T08:01:00.000Z', signal, hemPos, nu).typ).toBe('inget');
    expect(automatik(null, '2026-12-08T07:00:00.000Z', signal, hemPos, nu).typ).toBe('starta');
  });
  it('flyttar Hem senast bara framåt, bara på automatiska pass, aldrig efter ett larm', () => {
    const oppet = { hem_senast: '2026-12-08T09:00:00.000Z', larm_tid: null, kalla: 'maskin' as const };
    expect(automatik(oppet, null, signal, hemPos, nu)).toEqual({ typ: 'flytta', hem_senast: '2026-12-08T09:31:00.000Z' });
    expect(automatik({ ...oppet, hem_senast: '2026-12-08T10:00:00.000Z' }, null, signal, hemPos, nu).typ).toBe('inget');
    expect(automatik({ ...oppet, kalla: 'manuell' }, null, signal, hemPos, nu).typ).toBe('inget');
    expect(automatik({ ...oppet, larm_tid: '2026-12-08T09:15:00.000Z' }, null, signal, hemPos, nu).typ).toBe('inget');
  });
});

describe('frågorna Allt bra?', () => {
  it('larmar på den frist som kommer först', () => {
    const p = { hem_senast: HEM, avslutad_tid: null, larm_tid: null, kontroll_senast: '2026-12-08T12:00:00.000Z' };
    expect(larmGrans(p)).toBe(Date.parse('2026-12-08T12:00:00.000Z'));
    expect(skaLarma(p, Date.parse('2026-12-08T12:00:00.000Z'))).toBe(true);
    expect(larmGrans({ ...p, kontroll_senast: null })).toBe(hem + 15 * MIN);
  });
  it('medan klockan vaktar ska den höras av inom 45 minuter', () => {
    expect(nastaKontroll(Date.parse('2026-12-08T12:00:00.000Z'))).toBe('2026-12-08T12:45:00.000Z');
  });
  it('larmtexten säger varför: stilla, tyst klocka eller inte hemma', () => {
    const stilla = larmText(pass({ kontroll_orsak: 'motorsag', larm_orsak: 'stilla' }), 'Martin');
    expect(stilla.title).toBe('Martin ligger stilla');
    expect(stilla.body).toBe('Kör motorsåg. Har inte rört sig på 3 minuter och svarar inte. Ingen position. Ring Martin nu.');
    expect(larmText(pass({ kontroll_orsak: 'borta', larm_orsak: 'tyst' }), 'Martin').title).toBe('Martin hörs inte');
    expect(larmText(pass({ larm_orsak: 'hem' }), 'Martin').title).toBe('Martin har inte kommit hem');
  });
});

import { korHemSenast } from './regler';

describe('korHemSenast', () => {
  const nu = Date.parse('2026-12-08T15:00:00.000Z');
  const hem = { lat: 56.9, lng: 14.8 };
  const pos = { lat: 57.0, lng: 14.8 }; // ~11 km fågelväg → 15,6 km väg → 16 min
  it('flyttar Hem senast framåt till nu + körtid + 30 min', () => {
    expect(korHemSenast({ hem_senast: '2026-12-08T15:10:00.000Z', larm_tid: null }, pos, hem, nu)).toBe('2026-12-08T15:46:00.000Z');
  });
  it('aldrig bakåt', () => {
    expect(korHemSenast({ hem_senast: '2026-12-08T18:00:00.000Z', larm_tid: null }, pos, hem, nu)).toBeNull();
  });
  it('ett larm som gått stängs aldrig av en bil', () => {
    expect(korHemSenast({ hem_senast: '2026-12-08T14:00:00.000Z', larm_tid: '2026-12-08T14:20:00.000Z' }, pos, hem, nu)).toBeNull();
  });
});

import { startadAvFarligtJobb } from './regler';

describe('startadAvFarligtJobb (Klar avslutar passet som Farligt jobb startade)', () => {
  const bas = { kalla: 'manuell' as const, startad_tid: '2026-12-16T08:00:00.000Z', kontroll_orsak: 'riskjobb' as const, kontroll_start: '2026-12-16T08:00:00.200Z', larm_tid: null };
  it('pass som Farligt jobb startade', () => expect(startadAvFarligtJobb(bas)).toBe(true));
  it('motorsåg likaså', () => expect(startadAvFarligtJobb({ ...bas, kontroll_orsak: 'motorsag' })).toBe(true));
  it('redan ute (Farligt jobb långt efter passets start) står kvar', () =>
    expect(startadAvFarligtJobb({ ...bas, kontroll_start: '2026-12-16T09:15:00.000Z' })).toBe(false));
  it('maskinens pass står kvar', () => expect(startadAvFarligtJobb({ ...bas, kalla: 'maskin' })).toBe(false));
  it('borta från maskinen avslutar aldrig', () => expect(startadAvFarligtJobb({ ...bas, kontroll_orsak: 'borta' })).toBe(false));
  it('larmet har gått: avslutas inte', () => expect(startadAvFarligtJobb({ ...bas, larm_tid: '2026-12-16T08:20:00.000Z' })).toBe(false));
  it('ingen vakt: inget att avsluta', () => expect(startadAvFarligtJobb({ ...bas, kontroll_orsak: null, kontroll_start: null })).toBe(false));
});
