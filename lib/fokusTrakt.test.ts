import { describe, expect, it } from 'vitest';
import { createExpression, featureFilter } from '@maplibre/maplibre-gl-style-spec';
import hålabäck from './__fixtures__/halaback_au2025_vida_lager.json';
import {
  FOKUS_EGENSKAP, FOKUS_HATCH_OPACITET, FOKUS_NARA_M, FOKUS_UTE_ANDEL, arFara, arVag, fokusEtikettFilter, fokusOpacitet, medFokus,
} from './fokusTrakt';

const LAT = 56, LNG = 15;
const kx = 111320 * Math.cos(LAT * Math.PI / 180), ky = 111320;
const p = (xM: number, yM: number): [number, number] => [LNG + xM / kx, LAT + yM / ky];
const ring = (...pts: [number, number][]) => [...pts, pts[0]].map(([x, y]) => p(x, y));
const TRAKT = { type: 'Feature', properties: { _lager: 'L_TRAKTDEL', _typ: 'traktgräns' }, geometry: { type: 'Polygon', coordinates: [ring([0, 0], [100, 0], [100, 100], [0, 100])] } };
const nb = (x0: number, x1: number) => ({ type: 'Feature', properties: { _lager: 'SV_SKS_NYCKELBIOTOP_101', Beteckn: `N ${x0}` }, geometry: { type: 'Polygon', coordinates: [ring([x0, 20], [x1, 20], [x1, 80], [x0, 80])] } });
const fokusAv = (fc: any, i: number) => fc.features[i].properties[FOKUS_EGENSKAP];

describe('medFokus — vilka som blir svaga', () => {
  it('inom 50 m från traktgränsen = inne, längre bort = ute (49 och 51 m)', () => {
    const fc = medFokus({ features: [TRAKT, nb(149, 200), nb(151, 200)] });
    expect(fokusAv(fc, 1)).toBe('inne');
    expect(fokusAv(fc, 2)).toBe('ute');
  });
  it('en yta som är DELVIS inne är hel och hållet inne (ytor delas inte)', () => {
    const fc = medFokus({ features: [TRAKT, nb(80, 400)] });
    expect(fokusAv(fc, 1)).toBe('inne');
    expect(fc.features[1].geometry).toEqual(nb(80, 400).geometry);   // geometrin orörd
  });
  it('utan traktgräns sätts inget alls — allt är i full styrka som förut (samma objekt tillbaka)', () => {
    const fc = { features: [nb(500, 600)] };
    expect(medFokus(fc)).toBe(fc);
    expect(JSON.stringify(medFokus(fc))).not.toContain(FOKUS_EGENSKAP);
  });
  it('traktgränsen själv, fastighet och skogsbruksplan (ritas inte) får ingen egenskap', () => {
    const fast = { type: 'Feature', properties: { _lager: 'SV_FASTIGHET' }, geometry: nb(500, 600).geometry };
    const plan = { type: 'Feature', properties: { _lager: 'SV_BESKRIVNINGSENHET_FL' }, geometry: nb(500, 600).geometry };
    const fc = medFokus({ features: [TRAKT, fast, plan] });
    for (const f of fc.features) expect(f.properties).not.toHaveProperty(FOKUS_EGENSKAP);
  });
  it('Vidas punkter (avlägg) räknas: 20 m från kanten = inne, långt bort = ute', () => {
    const avl = (x: number, y: number) => ({ type: 'Feature', properties: { _lager: 'L_TILLAGGSPUNKTER', _typ: 'punkt', EXTRA_LABE: '01-1' }, geometry: { type: 'Point', coordinates: p(x, y) } });
    const fc = medFokus({ features: [TRAKT, avl(50, 120), avl(900, 900)] });
    expect(fokusAv(fc, 1)).toBe('inne');
    expect(fokusAv(fc, 2)).toBe('ute');
  });
  it('ändrar inte indata (nya objekt, ingen mutation)', () => {
    const fc = { features: [TRAKT, nb(500, 600)] };
    const fore = JSON.stringify(fc);
    medFokus(fc);
    expect(JSON.stringify(fc)).toBe(fore);
  });
});

describe('FARA OCH VÄGAR BLIR ALDRIG SVAGA (Martin 2026-10-22: skotaren kör utanför trakten till avlägget och korsar ledningar där)', () => {
  const linje = (flb: string, xs: number[], extra: Record<string, any> = {}) => ({
    type: 'Feature', properties: { _lager: 'L_TILLAGGSLINJER', _typ: 'linje', FLBESKR: flb, ...extra },
    geometry: { type: 'LineString', coordinates: xs.map((x) => p(x, 0)) },
  });
  const LANGT = [900, 1000];            // 800 m från trakten — långt över 50 m
  it('Vidas kraftledning långt från trakten får ingen fokusegenskap = full styrka (och larmet rörs aldrig)', () => {
    const fc = medFokus({ features: [TRAKT, linje('Kraftledning', LANGT)] });
    expect(fc.features[1].properties).not.toHaveProperty(FOKUS_EGENSKAP);
    expect(arFara(fc.features[1].properties, fc.features[1].geometry)).toBe(true);
  });
  it('Vidas basväg långt från trakten är full styrka överallt', () => {
    const fc = medFokus({ features: [TRAKT, linje('Basväg', LANGT)] });
    expect(fc.features[1].properties).not.toHaveProperty(FOKUS_EGENSKAP);
    expect(arVag(fc.features[1].properties, fc.features[1].geometry)).toBe(true);
  });
  it('en okänd Vida-linje (annan benämning, stor/liten bokstav) räknas som väg och blir aldrig svag', () => {
    const fc = medFokus({ features: [TRAKT, linje('Stickväg', LANGT), linje('KRAFTLEDNING 130 kV', LANGT), linje('', LANGT)] });
    for (const f of fc.features.slice(1)) expect(f.properties).not.toHaveProperty(FOKUS_EGENSKAP);
  });
  it('samma sak inom 50 m: ingen egenskap heller (de märks aldrig)', () => {
    const fc = medFokus({ features: [TRAKT, linje('Kraftledning', [120, 140]), linje('Basväg', [120, 140])] });
    for (const f of fc.features.slice(1)) expect(f.properties).not.toHaveProperty(FOKUS_EGENSKAP);
  });
  it('en yta eller en RAÄ-yta långt bort blir däremot svag (undantagen är fara, vägar och RAÄ-punkt/-linje — lib/raaStil)', () => {
    const rest = [nb(900, 1000), { type: 'Feature', properties: { _lager: 'L_RAA_POLY_101' }, geometry: { type: 'Polygon', coordinates: [[p(900, 900), p(910, 900), p(910, 910), p(900, 910), p(900, 900)]] } }];
    const fc = medFokus({ features: [TRAKT, ...rest] });
    expect(fokusAv(fc, 1)).toBe('ute');
    expect(fokusAv(fc, 2)).toBe('ute');
  });
  it('RAÄ-punkt och RAÄ-linje blir ALDRIG svaga — en lagskyddad lämning syns alltid, hur långt bort den än ligger (Martin 2026-11-29)', () => {
    const punkt = { type: 'Feature', properties: { _lager: 'L_RAA_POINT_101' }, geometry: { type: 'Point', coordinates: p(900, 900) } };
    const lin = { type: 'Feature', properties: { _lager: 'L_RAA_LINE_101' }, geometry: { type: 'LineString', coordinates: [p(900, 900), p(950, 900)] } };
    const fc = medFokus({ features: [TRAKT, punkt, lin] });
    for (const f of fc.features.slice(1)) expect(f.properties).not.toHaveProperty(FOKUS_EGENSKAP);
  });
  it('arFara och arVag skiljer rätt: en yta med ordet kraftledning i namnet är varken fara eller väg', () => {
    const yta = { _lager: 'L_TILLAGGSYTOR', _typ: 'hänsynsyta', TYP: '24', FLBESKR: 'Kraftledning O' };
    expect(arFara(yta, { type: 'Polygon' })).toBe(false);
    expect(arVag(yta, { type: 'Polygon' })).toBe(false);
    expect(arFara({ _typ: 'linje', FLBESKR: 'Basväg' }, { type: 'LineString' })).toBe(false);
    expect(arVag({ _typ: 'linje', FLBESKR: 'Kraftledning' }, { type: 'LineString' })).toBe(false);   // fara, inte väg
  });
  it('Hålabäck au 2025 har inga Vida-linjer: alla linjer i fixturen saknas och inget undantag påverkar resultatet', () => {
    expect((hålabäck as any).features.some((f: any) => f.properties._typ === 'linje')).toBe(false);
  });
});

describe('Hålabäck au 2025 (Vidas leverans ur prod) — Martins fall', () => {
  const fc: any = medFokus(hålabäck as any);
  const per = (lager: string) => fc.features.filter((f: any) => f.properties._lager === lager).map((f: any) => f.properties[FOKUS_EGENSKAP]);
  const rad = (lager: string, nyckel: string, v: string) => fc.features.find((f: any) => f.properties._lager === lager && f.properties[nyckel] === v);

  it('tre av fyra nyckelbiotoper och alla fornlämningsytor ligger utanför trakten → svaga; RAÄ-punkter och -linje är aldrig svaga (lib/raaStil)', () => {
    expect(per('SV_SKS_NYCKELBIOTOP_101').filter((x: string) => x === 'ute')).toHaveLength(3);
    expect(per('SV_SKS_NYCKELBIOTOP_101').filter((x: string) => x === 'inne')).toHaveLength(1);
    expect(per('L_RAA_POINT_101').every((x: string) => x === undefined)).toBe(true);
    expect(per('L_RAA_POLY_101').every((x: string) => x === 'ute')).toBe(true);
    expect(per('L_RAA_LINE_101')).toEqual([undefined]);
  });
  it('nyckelbiotopen intill trakten (3 m) är kvar i full styrka; fornlämningspunkten 7 m från den har ingen fokusegenskap alls (full styrka överallt)', () => {
    expect(rad('SV_SKS_NYCKELBIOTOP_101', 'Beteckn', 'N 2515-2003').properties[FOKUS_EGENSKAP]).toBe('inne');
    expect(rad('L_RAA_POINT_101', 'lamningsnu', 'L1979:9503').properties).not.toHaveProperty(FOKUS_EGENSKAP);
  });
  it('hänsynsytorna 1–3 och Övrigt 4 inne i/vid trakten är i full styrka; Övrigt 5 (157 m bort) är svag', () => {
    const yta = (nr: number) => fc.features.find((f: any) => f.properties._lager === 'L_TILLAGGSYTOR' && Number(f.properties.LOPNR) === nr).properties[FOKUS_EGENSKAP];
    expect([1, 2, 3, 4].map(yta)).toEqual(['inne', 'inne', 'inne', 'inne']);
    expect(yta(5)).toBe('ute');
  });
  it('avläggen och traktdelarna är orörda', () => {
    expect(per('L_TILLAGGSPUNKTER').every((x: string) => x === 'inne')).toBe(true);
    for (const f of fc.features.filter((x: any) => x.properties._lager === 'L_TRAKTDEL')) expect(f.properties).not.toHaveProperty(FOKUS_EGENSKAP);
  });
});

describe('uttrycken i MapLibres egen uttrycksmotor', () => {
  const ut = (egenskap: unknown) => ({ type: 'Polygon', properties: egenskap === undefined ? {} : { [FOKUS_EGENSKAP]: egenskap } } as any);
  const varde = (uttryck: any, f: any) => {
    const r: any = createExpression(uttryck, { type: 'number', 'property-type': 'data-driven', expression: { interpolated: false, parameters: ['zoom', 'feature'] } } as any);
    expect(r.result, JSON.stringify(r.value)).toBe('success');
    return r.value.evaluate({ zoom: 15 }, f);
  };
  it('styrkan är en tredjedel utanför trakten och full inne — och full när egenskapen saknas (traktgräns saknas)', () => {
    expect(varde(fokusOpacitet(0.18), ut('ute'))).toBeCloseTo(0.18 * FOKUS_UTE_ANDEL, 3);
    expect(varde(fokusOpacitet(0.18), ut('inne'))).toBe(0.18);
    expect(varde(fokusOpacitet(0.18), ut(undefined))).toBe(0.18);
    expect(varde(fokusOpacitet(1), ut('ute'))).toBeCloseTo(1 / 3, 3);
  });
  it('snedstreckningen är borta utanför trakten och kvar annars', () => {
    expect(varde(FOKUS_HATCH_OPACITET, ut('ute'))).toBe(0);
    expect(varde(FOKUS_HATCH_OPACITET, ut('inne'))).toBe(1);
    expect(varde(FOKUS_HATCH_OPACITET, ut(undefined))).toBe(1);
  });
  it('etiketter filtreras bort utanför trakten (och behåller det ursprungliga filtret)', () => {
    const f = featureFilter(fokusEtikettFilter(['==', ['get', '_lager'], 'X']) as any);
    const med = (lager: string, fokus?: string) => f.filter({ zoom: 15 } as any, { type: 2, properties: { _lager: lager, ...(fokus ? { [FOKUS_EGENSKAP]: fokus } : {}) } } as any);
    expect(med('X', 'inne')).toBe(true);
    expect(med('X')).toBe(true);
    expect(med('X', 'ute')).toBe(false);
    expect(med('Y', 'inne')).toBe(false);
  });
  it('50 m och en tredjedel är siffrorna (regeln står i en konstant, inte i spridda tal)', () => {
    expect(FOKUS_NARA_M).toBe(50);
    expect(FOKUS_UTE_ANDEL).toBeCloseTo(1 / 3, 6);
  });
});
