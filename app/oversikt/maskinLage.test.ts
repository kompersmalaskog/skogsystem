import { describe, expect, it } from 'vitest';
import { maskinKort, maskinRad, maskinRader, sammanfattning, skyltText, type MaskinIn } from './maskinLage';

const NU = new Date('2026-12-06T10:00:00Z'); // 11:00 svensk tid
const m = (p: Partial<MaskinIn>): MaskinIn => ({ id: 'x', namn: 'H8E -26', typ: 'skordare', tidpunkt: '2026-12-06T09:40:00Z', harPosition: true, trakt: 'Bondeskog AU 2026', ...p });

describe('maskinRad', () => {
  it('färsk: trakten och nu', () => {
    const r = maskinRad(m({}), NU);
    expect(r.status).toBe('kor'); expect(r.under).toBe('Bondeskog · nu'); expect(r.orange).toBe(false);
  });
  it('samma dag men inte färsk: trakten och klockslaget, inte orange', () => {
    const r = maskinRad(m({ tidpunkt: '2026-12-06T06:15:00Z' }), NU);
    expect(r.status).toBe('idag'); expect(r.under).toBe('Bondeskog · 07:15'); expect(r.orange).toBe(false);
  });
  it('en tidigare dag: Ingen kontakt sedan, orange — aldrig "nu"', () => {
    const r = maskinRad(m({ tidpunkt: '2026-11-26T09:00:00Z' }), NU);
    expect(r.status).toBe('tyst'); expect(r.under).toBe('Ingen kontakt sedan 26 nov'); expect(r.orange).toBe(true);
    expect(r.under).not.toContain('nu');
  });
  it('bara datum i dag räknas som idag', () => {
    expect(maskinRad(m({ tidpunkt: '2026-12-06' }), NU).status).toBe('idag');
  });
  it('ingen position: orange', () => {
    const r = maskinRad(m({ harPosition: false, tidpunkt: null }), NU);
    expect(r.status).toBe('ingen'); expect(r.under).toBe('Ingen position'); expect(r.orange).toBe(true);
  });
});

describe('sammanfattning', () => {
  it('allt väl: "Maskiner · 3 kör"', () => {
    const r = maskinRader([m({ id: 'a' }), m({ id: 'b' }), m({ id: 'c' })], NU);
    expect(sammanfattning(r)).toEqual({ text: 'Maskiner · 3 kör', orange: null });
  });
  it('någon tyst: "2 kör nu" och orange "1 har inte hörts av"', () => {
    const r = maskinRader([m({ id: 'a' }), m({ id: 'b' }), m({ id: 'c', tidpunkt: '2026-11-26' })], NU);
    expect(sammanfattning(r)).toEqual({ text: 'Maskiner · 2 kör nu', orange: '1 har inte hörts av' });
  });
  it('ingen kör', () => {
    const r = maskinRader([m({ harPosition: false, tidpunkt: null })], NU);
    expect(sammanfattning(r)).toEqual({ text: 'Maskiner · ingen kör nu', orange: '1 har inte hörts av' });
  });
  it('kör nu först, tysta sist', () => {
    const r = maskinRader([m({ id: 't', namn: 'A', tidpunkt: '2026-11-26' }), m({ id: 'k', namn: 'B' })], NU);
    expect(r.map((x) => x.id)).toEqual(['k', 't']);
  });
});

describe('skyltText', () => {
  it('färsk = bara namnet; gammal = namn · datum', () => {
    expect(skyltText('Giant', 'kor', '')).toBe('Giant');
    expect(skyltText('810E', 'tyst', '26 nov')).toBe('810E · 26 nov');
  });
});

describe('maskinKort', () => {
  it('Bondeskog: maskinen överst, framsteg och nästa', () => {
    const k = maskinKort({ maskin: m({}), volym: 1000, skord: { skordat: 380, skotat: 46, egenSkotning: false }, nasta: 'Brokamåla 1:5 V-H -26' }, NU);
    expect(k.titel).toBe('Bondeskog AU 2026');
    expect(k.maskinRad).toBe('H8E -26 skördar här · nu');
    expect(k.framsteg).toBe('Skördat 38 % · skotat 12 %');
    expect(k.nasta).toBe('Nästa: Brokamåla 1:5 V-H');
  });
  it('810E som inte hörts av: senast här, aldrig nu', () => {
    const k = maskinKort({ maskin: m({ namn: '810E', typ: 'skotare', tidpunkt: '2026-11-26T09:00:00Z' }), volym: null, skord: null, nasta: null }, NU);
    expect(k.maskinRad).toBe('810E · senast här 26 nov');
    expect(k.maskinOrange).toBe(true);
    expect(k.maskinRad).not.toContain(' nu');
  });
  it('skotare säger skotar', () => {
    expect(maskinKort({ maskin: m({ typ: 'skotare' }), volym: null, skord: null, nasta: null }, NU).maskinRad).toBe('H8E -26 skotar här · nu');
  });
  it('egen skotning: bara skördat', () => {
    expect(maskinKort({ maskin: m({}), volym: 1000, skord: { skordat: 500, skotat: null, egenSkotning: true }, nasta: null }, NU).framsteg).toBe('Skördat 50 %');
  });
  it('ingen trakt: titeln är maskinen', () => {
    const k = maskinKort({ maskin: m({ trakt: null }), volym: null, skord: null, nasta: null }, NU);
    expect(k.titel).toBe('H8E -26'); expect(k.maskinRad).toBe('H8E -26 kör nu · inte på någon trakt'); expect(k.framsteg).toBeNull();
  });
});
