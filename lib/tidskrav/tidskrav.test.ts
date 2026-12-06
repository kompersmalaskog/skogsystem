import { describe, it, expect } from 'vitest';
import {
  fonster, narText, mening, lage, paborjat, manadensKrav, manadsRutor, manadsVal, saknas, tillRad, sok, startManad,
  arRimligtDatum, dagarMellan, varstaTon, vemVar, vadForTyp, NARA_DAGAR, type Tidskrav,
} from './tidskrav';

const IDAG = '2026-12-03';
const krav = (p: Partial<Tidskrav>): Tidskrav => ({
  id: 'k', objekt_id: null, markagare: 'Sven Ek', plats_text: null, lat: null, lng: null,
  vad: 'gallring', nar_typ: 'manad', datum: '2027-02-01', anteckning: null, skapad_av: null, skapad_at: '2026-12-03T10:00:00Z', klar_at: null, ...p,
});
const planerad = { status: 'planerad', typ: 'gallring' };
const skordas = { status: 'pagaende', fas: 'skordas', typ: 'gallring' };
const skotas = { status: 'pagaende', fas: 'skotas', typ: 'slutavverkning' };

describe('fönstret och orden', () => {
  it('under en månad: hela månaden, skottår räknas', () => {
    expect(fonster({ nar_typ: 'manad', datum: '2027-02-01' })).toEqual({ fran: '2027-02-01', till: '2027-02-28' });
    expect(fonster({ nar_typ: 'manad', datum: '2028-02-01' })).toEqual({ fran: '2028-02-01', till: '2028-02-29' });
    expect(fonster({ nar_typ: 'senast', datum: '2027-03-15' })).toEqual({ fran: null, till: '2027-03-15' });
    expect(fonster({ nar_typ: 'tidigast', datum: '2027-04-01' })).toEqual({ fran: '2027-04-01', till: null });
  });
  it('meningen: året bara när det inte är i år', () => {
    expect(mening(krav({}), '2027-01-10')).toBe('Gallring i februari');
    expect(mening(krav({}), IDAG)).toBe('Gallring i februari 2027');
    expect(mening(krav({ vad: 'grot', nar_typ: 'senast', datum: '2027-03-15' }), '2027-01-01')).toBe('GROT senast 15 mars');
    expect(narText({ nar_typ: 'tidigast', datum: '2026-12-20' }, IDAG)).toBe('tidigast 20 dec');
  });
  it('vems och var: trakten går före det inskrivna', () => {
    expect(vemVar({ markagare: 'Sven Ek', plats_text: 'Bjällerhult' }, null)).toBe('Sven Ek · Bjällerhult');
    expect(vemVar({ markagare: 'Sven Ek', plats_text: null }, 'Bondeskog')).toBe('Bondeskog');
    expect(vemVar({ markagare: null, plats_text: null }, null)).toBe('Okänd markägare');
  });
  it('datum: samma spann som databasens CHECK, inga påhittade dagar', () => {
    expect(arRimligtDatum('2027-02-28')).toBe(true);
    expect(arRimligtDatum('2027-02-29')).toBe(false);
    expect(arRimligtDatum('0002-02-01')).toBe(false);
    expect(arRimligtDatum('2027-13-01')).toBe(false);
    expect(dagarMellan('2026-12-31', '2027-01-01')).toBe(1);
  });
});

describe('påbörjat räknas ur trakten', () => {
  it('slutavverkning/gallring = skördningen', () => {
    expect(paborjat('gallring', planerad)).toBe('ej');
    expect(paborjat('gallring', skordas)).toBe('pagar');
    expect(paborjat('slutavverkning', skotas)).toBe('klar');
  });
  it('GROT och energiklippning på en egen trakt = dess steg', () => {
    expect(paborjat('grot', { status: 'planerad', typ: 'grot' })).toBe('ej');
    expect(paborjat('grot', { status: 'pagaende', fas: 'skotas', typ: 'grot' })).toBe('pagar');
    expect(paborjat('energiklippning', { status: 'avslutat', typ: 'energiklippning' })).toBe('klar');
  });
  it('GROT på en avverkningstrakt: klart bara när GROT är skotat; annars vet vi inte', () => {
    expect(paborjat('grot', { status: 'avslutat', typ: 'slutavverkning', grot_status: 'skotat' })).toBe('klar');
    expect(paborjat('grot', { status: 'avslutat', typ: 'slutavverkning' })).toBeNull();
    expect(paborjat('energiklippning', skordas)).toBeNull();
  });
  it('trakten föreslår VAD ur sin typ', () => {
    expect(vadForTyp('slutavverkning')).toBe('slutavverkning');
    expect(vadForTyp('GROT')).toBe('grot');
    expect(vadForTyp('energiklippning')).toBe('energiklippning');
    expect(vadForTyp('röjning')).toBeNull();
    expect(vadForTyp(null)).toBeNull();
  });
  it('ingen trakt = vet inte', () => expect(paborjat('gallring', null)).toBeNull());
});

describe('läget: orange när det närmar sig och inget är påbörjat, rött när tiden gått', () => {
  it('långt kvar och inte påbörjat: tyst', () => {
    expect(lage(krav({}), planerad, IDAG)).toEqual({ ton: 'tyst', text: 'Inte påbörjat' });
  });
  it(`månad: orange ${NARA_DAGAR} dagar före månaden börjar, inte dagen innan`, () => {
    expect(lage(krav({}), planerad, '2027-01-18').ton).toBe('orange');
    expect(lage(krav({}), planerad, '2027-01-17').ton).toBe('tyst');
    expect(lage(krav({}), planerad, '2027-02-10')).toEqual({ ton: 'orange', text: 'Inte påbörjat · 18 dagar kvar' });
  });
  it('senast: orange de sista dagarna, rött dagen efter', () => {
    const k = krav({ vad: 'grot', nar_typ: 'senast', datum: '2027-03-15' });
    expect(lage(k, null, '2027-03-01')).toEqual({ ton: 'orange', text: '14 dagar kvar' });
    expect(lage(k, null, '2027-03-15')).toEqual({ ton: 'orange', text: 'i dag' });
    expect(lage(k, null, '2027-03-16')).toEqual({ ton: 'rod', text: 'Tiden gick ut 15 mars' });
  });
  it('pågår: aldrig orange, men rött om tiden gått', () => {
    expect(lage(krav({}), skordas, '2027-02-20')).toEqual({ ton: 'tyst', text: 'Pågår' });
    expect(lage(krav({}), skordas, '2027-03-02')).toEqual({ ton: 'rod', text: 'Pågår · Tiden gick ut 28 feb' });
  });
  it('klart eller avbockat: aldrig rött', () => {
    expect(lage(krav({}), skotas, '2027-06-01').ton).toBe('klar');
    expect(lage(krav({ klar_at: '2027-01-01T00:00:00Z' }), planerad, '2027-06-01')).toEqual({ ton: 'klar', text: 'Avbockat' });
  });
  it('planerarens månad efter kravet: orange direkt, oavsett hur långt kvar', () => {
    expect(lage(krav({}), { ...planerad, ar: 2027, manad: 4 }, IDAG)).toEqual({ ton: 'orange', text: 'Planerad i april 2027 – för sent' });
    expect(lage(krav({}), { ...planerad, ar: 2027, manad: 2 }, IDAG).ton).toBe('tyst');
  });
  it('tidigast: aldrig rött; orange bara om arbetet börjat för tidigt', () => {
    const k = krav({ vad: 'slutavverkning', nar_typ: 'tidigast', datum: '2027-04-01' });
    expect(lage(k, planerad, IDAG)).toEqual({ ton: 'tyst', text: 'Får börja 1 apr 2027' });
    expect(lage(k, { status: 'pagaende', fas: 'skordas', typ: 'slutavverkning' }, IDAG)).toEqual({ ton: 'orange', text: 'Påbörjat före 1 apr 2027' });
    expect(lage(k, planerad, '2028-01-01').ton).toBe('tyst');
  });
  it('värsta tonen: rött före orange före tyst', () => {
    expect(varstaTon(['tyst', 'orange', 'rod', 'klar'])).toBe('rod');
    expect(varstaTon([])).toBeNull();
  });
});

describe('kalendern', () => {
  it('rutorna börjar på måndag (feb 2027 börjar en måndag, mars 2027 en måndag, dec 2026 en tisdag)', () => {
    expect(manadsRutor(2027, 2)[0]).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(manadsRutor(2026, 12)[0]).toEqual([null, 1, 2, 3, 4, 5, 6]);
    expect(manadsRutor(2026, 12).flat().filter((d) => d != null)).toHaveLength(31);
  });
  it('månadens krav: hela-månaden-kravet och de daterade, rött först', () => {
    const lista = [
      krav({ id: 'a' }),
      krav({ id: 'b', vad: 'grot', nar_typ: 'senast', datum: '2027-02-10' }),
      krav({ id: 'c', nar_typ: 'senast', datum: '2027-03-10' }),
    ];
    const m = manadensKrav(lista, 2027, 2, () => null, '2027-02-12');
    expect(m.map((x) => [x.krav.id, x.dag, x.lage.ton])).toEqual([['b', 10, 'rod'], ['a', null, 'orange']]);
  });
  it('kalendern öppnar där det finns något att se', () => {
    const lista = [krav({ id: 'a', nar_typ: 'senast', datum: '2026-12-10' })];
    expect(startManad(lista, () => null, IDAG)).toEqual({ ar: 2026, man: 12 });
    expect(startManad([], () => null, IDAG)).toEqual({ ar: 2026, man: 12 });
  });
});

describe('inmatningen', () => {
  it('snabbvalen: denna månad och fem till, året när det byts', () => {
    expect(manadsVal(IDAG).map((m) => m.text)).toEqual(['Dec', 'Jan 2027', 'Feb 2027', 'Mars 2027', 'Apr 2027', 'Maj 2027']);
    expect(manadsVal(IDAG)[2].datum).toBe('2027-02-01');
  });
  it('Spara är grå tills trakt/namn, vad och när finns', () => {
    const n = { objekt_id: null, markagare: '', plats_text: null, vad: null, nar_typ: 'manad' as const, datum: null, anteckning: '' };
    expect(saknas(n)).toBe('Välj trakt eller skriv markägarens namn');
    expect(saknas({ ...n, markagare: 'Sven' })).toBe('Välj vad markägaren vill');
    expect(saknas({ ...n, markagare: 'Sven', vad: 'gallring' })).toBe('Välj när');
    expect(saknas({ ...n, markagare: 'Sven', vad: 'gallring', datum: '2027-02-15' })).toBe('Välj när');
    expect(saknas({ ...n, markagare: 'Sven', vad: 'gallring', datum: '2027-02-01' })).toBeNull();
    expect(saknas({ ...n, objekt_id: 'o', vad: 'grot', nar_typ: 'senast', datum: '2027-03-15' })).toBeNull();
  });
  it('raden: kopplad trakt skickar inget namn (databasen fyller i det), tomma fält blir null', () => {
    expect(tillRad({ objekt_id: 'o', markagare: 'X', plats_text: 'Y', vad: 'gallring', nar_typ: 'manad', datum: '2027-02-01', anteckning: '  ' }))
      .toEqual({ objekt_id: 'o', markagare: null, plats_text: null, vad: 'gallring', nar_typ: 'manad', datum: '2027-02-01', anteckning: null });
    expect(tillRad({ objekt_id: null, markagare: ' Sven Ek ', plats_text: '', vad: 'grot', nar_typ: 'senast', datum: '2027-03-15', anteckning: 'v. 14' }))
      .toMatchObject({ markagare: 'Sven Ek', plats_text: null, anteckning: 'v. 14' });
  });
});

describe('sökningen', () => {
  const objekt = [
    { id: '1', namn: 'Bondeskog AU 2026', markagare: 'Anna Berg', vo_nummer: '11280797', status: 'pagaende', typ: 'slutavverkning' },
    { id: '2', namn: 'Bondtorp', markagare: 'Per Ek', vo_nummer: '11280100', status: 'avslutat' },
    { id: '3', namn: 'Lidhem', markagare: 'Anna Berg', vo_nummer: '11281000', status: 'planerad' },
  ];
  it('några bokstäver räcker; avslutade sist; markägaren och VO träffar också', () => {
    expect(sok('bond', objekt, []).map((t) => t.typ === 'objekt' && t.titel)).toEqual(['Bondeskog AU 2026', 'Bondtorp']);
    expect(sok('anna', objekt, []).map((t) => t.typ === 'objekt' && t.titel)).toEqual(['Bondeskog AU 2026', 'Lidhem']);
    expect(sok('anna lid', objekt, []).map((t) => t.typ === 'objekt' && t.titel)).toEqual(['Lidhem']);
    expect(sok('1128100', objekt, []).map((t) => t.typ === 'objekt' && t.titel)).toEqual(['Lidhem']);
    expect(sok('b', objekt, [])).toEqual([]);
    expect(sok('bondeskog', objekt, [])[0]).toMatchObject({ typ: 'objekt', vad: 'slutavverkning' });
  });
  it('en markägare utan trakt från ett tidigare samtal hittas, en gång', () => {
    const k = [krav({ id: 'a', markagare: 'Sven Ek', plats_text: 'Bjällerhult' }), krav({ id: 'b', markagare: 'Sven Ek', plats_text: 'Bjällerhult' })];
    expect(sok('sven', objekt, k)).toEqual([{ typ: 'markagare', namn: 'Sven Ek', plats: 'Bjällerhult', under: 'Bjällerhult · ingen trakt än' }]);
  });
});
