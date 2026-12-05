// YTOR MED VIKTIGT LARMAR VID NÄRMANDE (Martin 2026-12-05): en yta med en Viktigt-rad ska larma när maskinen närmar sig KANTEN utifrån, på samma avstånd som en symbol (40 m, hysteres 50 m),
// innan den kör in. Förut räknades en yta bara när maskinen var INNE i den (steg = inne ? nara : ute), så "Kör inte in i hänsynsområdet" kom för sent — när maskinen redan stod i ytan.
// Det NÄRMASTE hindret får det stora kortet, resten ligger i "+"-raden; ett viktigt hinder gömmer sig aldrig bakom ett som ligger längre bort.
import { describe, expect, it } from 'vitest';
import { TOMT_LARM, rangordna, stegaLarm, type LarmObjekt, type LarmState } from './larm';
import { symbolObjekt, vidaObjekt, ytaObjekt } from './objekt';
import { vidaNycklar } from '../vidaNycklar';

const LAT = 56.0, LON = 14.0;
const M_LAT = 1 / 111320, M_LON = 1 / (111320 * Math.cos(LAT * Math.PI / 180));
/** En kvadrat 100 × 100 m; västra kanten ligger på lon = LON. */
const RING = [
  { lat: LAT, lon: LON }, { lat: LAT, lon: LON + 100 * M_LON }, { lat: LAT + 100 * M_LAT, lon: LON + 100 * M_LON }, { lat: LAT + 100 * M_LAT, lon: LON },
];
/** Position `d` m väster om västra kanten (d < 0 = d m innanför). */
const vid = (d: number) => ({ lat: LAT + 50 * M_LAT, lon: LON - d * M_LON });

const yta = (d: number, extra: { viktigt?: string | null; zoneType?: string; id?: string } = {}): LarmObjekt =>
  ytaObjekt({ id: extra.id ?? 'zon', zoneType: extra.zoneType ?? 'protected', comment: '', viktigt: extra.viktigt === undefined ? 'Kör inte in i hänsynsområdet' : extra.viktigt, ring: RING }, vid(d))!;
const steg = (objekt: LarmObjekt[], state: LarmState = TOMT_LARM, extra: Partial<Parameters<typeof stegaLarm>[0]> = {}) => stegaLarm({ objekt, kvitt: new Map(), forareId: 'F', state, ...extra });

describe('ytan har ett kantavstånd, och bara när den har en Viktigt-rad', () => {
  it('egen yta med Viktigt: kantM = avståndet till kanten (0 inne)', () => {
    expect(yta(30).kantM).toBeCloseTo(30, 0);
    expect(yta(30).inne).toBe(false);
    expect(yta(-10).inne).toBe(true);
    expect(yta(-10).kantM).toBe(0);
  });
  it('yta utan Viktigt har inget kantM (ingen onödig räkning)', () => {
    expect(yta(30, { viktigt: null }).kantM).toBeUndefined();
  });
  it('Vidas yta med Viktigt: kantM, och 0 inne; utan Viktigt inget kantM', () => {
    const fc = { features: [{ type: 'Feature', properties: { _lager: 'L_TILLAGGSYTOR', _typ: 'hänsynsyta', TYP: '24', LOPNR: '1', FLBESKR: 'Kant mot vatten O' }, geometry: { type: 'Polygon', coordinates: [[...RING.map((p) => [p.lon, p.lat]), [RING[0].lon, RING[0].lat]]] } }] };
    const nyckel = vidaNycklar(fc.features)[0]!;
    const med = new Map([[nyckel, 'Allt i detta hänsynsområde ska vara kvar']]);
    expect(vidaObjekt(fc, vid(30), 60, {}, med).find((o) => o.kalla === 'yta')?.kantM).toBeCloseTo(30, 0);
    expect(vidaObjekt(fc, vid(-10), 60, {}, med).find((o) => o.kalla === 'yta')).toMatchObject({ inne: true, kantM: 0 });
    expect(vidaObjekt(fc, vid(30)).find((o) => o.kalla === 'yta')?.kantM).toBeUndefined();
    // och den larmar vid närmande som en symbol
    const u = steg(vidaObjekt(fc, vid(35), 60, {}, med));
    expect(u.kort).toMatchObject({ kalla: 'yta', viktigt: 'Allt i detta hänsynsområde ska vara kvar', avstandM: 35 });
  });
});

describe('närmandet utifrån: kort innan maskinen är inne', () => {
  it('60 m från kanten: inget. 38 m: kort + ljud + meter till kanten. Inne: kortet står kvar', () => {
    expect(steg([yta(60)]).kort).toBeNull();
    const u = steg([yta(38)]);
    expect(u.kort).toMatchObject({ id: 'zon', kalla: 'yta', viktigt: 'Kör inte in i hänsynsområdet', forbjuden: true, avstandM: 38, text: 'Du närmar dig ytan, kör inte in' });
    expect(u.ljud).toBe('nara');
    const inne = steg([yta(-5)], u.state);
    expect(inne.kort).toMatchObject({ id: 'zon', avstandM: null, text: 'Du är inne i ytan, kör inte här' });
    expect(inne.ljud).toBeNull();          // EN signal per närmande: ljudet kom vid 40 m, inte igen vid inkörningen
  });

  it('kortet kommer direkt när maskinen redan är inne i ytan (som förut)', () => {
    const u = steg([yta(-5)]);
    expect(u.kort).toMatchObject({ id: 'zon', text: 'Du är inne i ytan, kör inte här' });
    expect(u.ljud).toBe('nara');
  });

  it('samma radie som en symbol: in vid 40 m, ut först vid 50 m (hysteres)', () => {
    let s = steg([yta(41)]); expect(s.kort).toBeNull();
    s = steg([yta(39)], s.state); expect(s.kort).not.toBeNull();
    s = steg([yta(46)], s.state); expect(s.kort).not.toBeNull();        // kvar inom hysteresen
    s = steg([yta(55)], s.state); expect(s.kort).toBeNull();
    s = steg([yta(39)], s.state); expect(s.kort).not.toBeNull();        // nytt närmande larmar igen
    expect(s.ljud).toBe('nara');
  });

  it('en yta UTAN Viktigt-rad larmar inte vid närmande (bara inne), som förut', () => {
    for (const d of [60, 38, 10, 2]) expect(steg([yta(d, { viktigt: null })]).kort, `d=${d}`).toBeNull();
    expect(steg([yta(-5, { viktigt: null })]).kort).not.toBeNull();
  });

  it('regeln sitter i larmet, inte bara i byggaren: en yta med kantM men UTAN Viktigt-rad larmar inte vid närmande', () => {
    const o: LarmObjekt = { ...yta(30, { viktigt: null }), kantM: 20 };
    expect(o.viktigt).toBeNull();
    expect(steg([o]).kort).toBeNull();
    expect(steg([{ ...o, viktigt: 'Viktigt' }]).kort).not.toBeNull();
  });

  it('Uppfattat på närmandet: ytan är tyst tills maskinen är inne, och inne ger bara raden "Du är i …" (EN varning per hinder)', () => {
    const o = yta(30);
    const u = steg([o], TOMT_LARM, { visade: new Set(['zon']) });
    expect(u.kort).toBeNull(); expect(u.ljud).toBeNull(); expect(u.passage).toBeNull();   // utanför: ingen "Du är i" — maskinen är inte i ytan
    const inne = steg([yta(-5)], TOMT_LARM, { visade: new Set(['zon']) });
    expect(inne.kort).toBeNull(); expect(inne.passage).toMatchObject({ id: 'zon', sedd: true });
  });

  it('Sett på kortet under närmandet håller kortet borta och ger ingen passagerad förrän maskinen är inne', () => {
    let s = steg([yta(30)]);
    expect(s.settRad?.id).toBe('zon');
    s = steg([yta(25)], { ...s.state, sett: { zon: true } });
    expect(s.kort).toBeNull(); expect(s.passage).toBeNull();
  });

  it('ytor som inte är förbjudna (zon utan snedstreck) larmar också vid närmande, utan "kör inte in"', () => {
    const u = steg([yta(30, { zoneType: 'wet', viktigt: 'Mycket blött' })]);
    expect(u.kort).toMatchObject({ text: 'Du närmar dig ytan', forbjuden: false, avstandM: 30 });
  });

  it('en fara-yta (Brant) med Viktigt närmas utan att "ett kort per inkörning"-regeln eller den röda kanten startar', () => {
    const o = yta(30, { zoneType: 'steep', viktigt: 'Brant här' });
    const u = steg([o], TOMT_LARM, { nuMs: 1_000_000, faraYta: {} });
    expect(u.kort).not.toBeNull();
    expect(u.faraYtaInne).toBe(false);
    expect(u.faraYta).toEqual({});
    const inne = steg([yta(-5, { zoneType: 'steep', viktigt: 'Brant här' })], u.state, { nuMs: 1_001_500, faraYta: u.faraYta });
    expect(inne.faraYtaInne).toBe(true);
  });
});

describe('flera hinder: det NÄRMASTE får det stora kortet', () => {
  it('Viktigt-yta på 30 m och Viktigt-symbol på 10 m: symbolen stor, ytan i "+"-raden med sina meter', () => {
    const pos = vid(30);
    const sym = symbolObjekt({ id: 'sym', type: 'felloutside', viktigt: 'Nära', lat: pos.lat, lon: pos.lon - 10 * M_LON }, 'Fäll utanför', pos, false);
    const r = steg([yta(30), sym]);
    expect(r.kort?.id).toBe('sym');
    expect(r.fler.map((f) => [f.id, f.avstandM, f.text])).toEqual([['zon', 30, 'intill ytan']]);
  });

  it('omvänt: ytan 10 m från kanten är närmast, symbolen på 25 m ligger i "+"-raden', () => {
    const pos = vid(10);
    const sym = symbolObjekt({ id: 'sym', type: 'felloutside', viktigt: 'Längre bort', lat: pos.lat, lon: pos.lon - 25 * M_LON }, 'Fäll utanför', pos, false);
    const r = steg([yta(10), sym]);
    expect(r.kort?.id).toBe('zon');
    expect(r.fler.map((f) => f.id)).toEqual(['sym']);
  });

  it('inne i en Viktigt-yta (0 m) är närmast: ytan står före ett Viktigt-hinder på 5 m', () => {
    const pos = vid(-3);
    const sym = symbolObjekt({ id: 'sym', type: 'felloutside', viktigt: 'Nära', lat: pos.lat, lon: pos.lon - 5 * M_LON }, 'Fäll utanför', pos, false);
    expect(steg([yta(-3), sym]).kort?.id).toBe('zon');
  });

  it('Viktigt-yta på 12 m före en Röd fara på 30 m; en Röd på 5 m före ytan på 30 m', () => {
    const pos1 = vid(12);
    const rod = (pos: { lat: number; lon: number }, m: number) => symbolObjekt({ id: 'rod', type: 'warning', comment: 'Fara', lat: pos.lat, lon: pos.lon - m * M_LON }, 'Varning', pos, false);
    expect(steg([yta(12), rod(pos1, 30)]).kort?.id).toBe('zon');
    const pos2 = vid(30);
    expect(steg([yta(30), rod(pos2, 5)]).kort?.id).toBe('rod');
  });

  it('en Röd inom 15 m ligger alltid överst, också före en yta man är inne i', () => {
    const pos = vid(-3);
    const rod = symbolObjekt({ id: 'rod', type: 'warning', comment: 'Fara', lat: pos.lat, lon: pos.lon - 10 * M_LON }, 'Varning', pos, false);
    expect(steg([yta(-3), rod]).kort?.id).toBe('rod');
  });

  it('rangordna: avståndet avgör bland Viktigt-hinder, oavsett ordning i listan', () => {
    const pos = vid(20);
    const a = symbolObjekt({ id: 'a', type: 'felloutside', viktigt: 'A', lat: pos.lat, lon: pos.lon - 35 * M_LON }, 'A', pos, false);
    const b = symbolObjekt({ id: 'b', type: 'felloutside', viktigt: 'B', lat: pos.lat, lon: pos.lon - 5 * M_LON }, 'B', pos, false);
    const z = yta(20);
    for (const lista of [[a, b, z], [z, b, a], [b, z, a], [a, z, b]]) expect(rangordna(lista.map((o) => ({ o }))).map((x) => x.o.id)).toEqual(['b', 'zon', 'a']);
  });
});
