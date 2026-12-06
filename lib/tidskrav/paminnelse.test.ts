import { describe, it, expect } from 'vitest';
import { tidskravPaminnelser, tidskravMeddelande, tidskravPayload, stegFor, maldag, kvarText } from './paminnelse';
import type { Tidskrav } from './tidskrav';

const k = (p: Partial<Tidskrav>): Tidskrav => ({ id: 'k1', objekt_id: 'b', markagare: 'Anna Berg', plats_text: 'Bondeskog', lat: null, lng: null, vad: 'slutavverkning', nar_typ: 'senast', datum: '2027-01-15', anteckning: null, skapad_av: null, skapad_at: '2026-12-01T00:00:00Z', klar_at: null, ...p });
const planerad = { namn: 'Bondeskog', status: 'planerad', typ: 'slutavverkning' };
const pagar = { namn: 'Bondeskog', status: 'pagaende', fas: 'skordas', typ: 'slutavverkning' };
const vid = (idag: string, krav: Tidskrav[], o: any = planerad) => tidskravPaminnelser(krav, () => o, idag);

describe('stegen: en månad, två veckor, en vecka, tiden gick ut', () => {
  it('det minsta steget som rymmer dagarna', () => {
    expect([31, 30, 15, 14, 8, 7, 0, -1].map(stegFor)).toEqual([null, 30, 30, 14, 14, 7, 7, null]);
  });
  it('måldagen: senast = dagen, under månad = månadens första dag, tidigast = ingen', () => {
    expect(maldag({ nar_typ: 'senast', datum: '2027-01-15' })).toBe('2027-01-15');
    expect(maldag({ nar_typ: 'manad', datum: '2027-02-01' })).toBe('2027-02-01');
    expect(maldag({ nar_typ: 'tidigast', datum: '2027-02-01' })).toBeNull();
  });
  it('senast 15 jan: 30-steget 16 dec, 14-steget 1 jan, 7-steget 8 jan, tiden gick ut 16 jan — samma steg ger samma nyckel', () => {
    expect(vid('2026-12-15', [k({})])).toEqual([]);
    expect(vid('2026-12-16', [k({})]).map((p) => [p.steg, p.dagarKvar, p.nyckel])).toEqual([[30, 30, 'k1|2027-01-15|30']]);
    expect(vid('2026-12-20', [k({})])[0].nyckel).toBe('k1|2027-01-15|30'); // en missad dag: samma steg, dedup tar resten
    expect(vid('2027-01-01', [k({})])[0].steg).toBe(14);
    expect(vid('2027-01-08', [k({})])[0].steg).toBe(7);
    expect(vid('2027-01-15', [k({})])[0].steg).toBe(7);
    expect(vid('2027-01-16', [k({})]).map((p) => p.steg)).toEqual(['over']);
    expect(vid('2027-01-17', [k({})])).toEqual([]); // bara dagen efter
  });
  it('under månad räknar mot månadens första dag', () => {
    const m = k({ nar_typ: 'manad', datum: '2027-02-01' });
    expect(vid('2027-01-02', [m]).map((p) => [p.steg, p.dagarKvar])).toEqual([[30, 30]]);
    expect(vid('2027-03-01', [m]).map((p) => p.steg)).toEqual(['over']);
  });
  it('tyst när trakten pågår, är klar eller kravet avbockat; tiden gick ut kommer ändå när den pågår', () => {
    expect(vid('2027-01-01', [k({})], pagar)).toEqual([]);
    expect(vid('2027-01-16', [k({})], pagar).map((p) => [p.steg, p.paborjat])).toEqual([['over', true]]);
    expect(vid('2027-01-01', [k({})], { ...planerad, status: 'avslutat' })).toEqual([]);
    expect(vid('2027-01-01', [k({ klar_at: '2026-12-20T00:00:00Z' })])).toEqual([]);
    expect(vid('2027-01-01', [k({ nar_typ: 'tidigast' })])).toEqual([]);
  });
  it('okopplat krav: påminns på datumen, "vet inte" om påbörjat', () => {
    const p = tidskravPaminnelser([k({ objekt_id: null, markagare: 'Sven Ek', plats_text: 'Bjällerhult' })], () => null, '2027-01-08');
    expect(p.map((x) => [x.namn, x.paborjat, x.markagare])).toEqual([['Sven Ek · Bjällerhult', null, null]]);
  });
});

describe('texten', () => {
  it('2 veckor kvar, inte påbörjat, vem som lovats', () => {
    const p = vid('2027-01-01', [k({})])[0];
    expect(tidskravMeddelande(tidskravPayload(p), '2027-01-01')).toEqual({
      title: 'Markägaren vill · Bondeskog',
      body: 'Slutavverkning senast 15 jan – 2 veckor kvar. Inte påbörjat. Lovat Anna Berg.',
      url: '/oversikt?tidskrav=k1', tag: 'tidskrav-k1-14',
    });
  });
  it('under månad säger dagen arbetet måste börja', () => {
    const p = vid('2027-01-02', [k({ nar_typ: 'manad', datum: '2027-02-01' })])[0];
    expect(tidskravMeddelande(tidskravPayload(p), '2027-01-02').body).toBe('Slutavverkning i februari – 1 månad kvar till 1 feb. Inte påbörjat. Lovat Anna Berg.');
  });
  it('tiden gick ut', () => {
    const p = vid('2027-01-16', [k({})], pagar)[0];
    expect(tidskravMeddelande(tidskravPayload(p), '2027-01-16').body).toBe('Slutavverkning senast 15 jan – tiden gick ut igår, pågår fortfarande. Lovat Anna Berg.');
  });
  it('trasig payload ger ändå en läsbar text, aldrig rå JSON', () => {
    expect(tidskravMeddelande(null, '2027-01-01')).toMatchObject({ title: 'Markägaren vill · okänd trakt', url: '/oversikt' });
  });
  it('kvar i ord', () => expect([30, 14, 7, 10, 1, 0].map(kvarText)).toEqual(['1 månad kvar', '2 veckor kvar', '1 vecka kvar', '10 dagar kvar', '1 dag kvar', 'i dag']));
});
