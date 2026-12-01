// Lagren som tands i menyn (PR 8a): planens vagar i full styrka, hyttspar per roll, Vidas traktgrans.
//
// Det som far ga sonder tyst:
//  - ett lager avvisas av MapLibre (addLayer kastar inte: lagret ar bara borta),
//  - ett lager STARTAR tant (standarden lagger da nagot nytt pa kartan),
//  - planens vagar ritar mer an vagar (dike, naturvard, traktgrans), eller ritas nedtonade,
//  - ett nytt lagers id borjar pa "ek-p-" och blir tryckbart som en kontrollpunkt (tryckhanteraren fragar alla ek-p-*),
//  - hyttsparet ritas som en kontrollpunkt (tryckbart) eller fargas lika for bada rollerna.
import { describe, expect, it } from 'vitest';
import { featureFilter, validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import {
  BACKVAG_LAGER_ID, BACKVAG_OPACITET, KONTEXT_KALLA, SPAR_KALLA, SPAR_MITT_LAGER_ID, SPAR_PREFIX, VIDA_GRANS_KALLA,
  backvagLager, kontextLager, kontrollLager, planVagLager, planVagLagerIdn, sparFeatures, sparKallor, sparLager, sparLagerIdn,
  vidaGransFeatures, vidaGransLager, vidaGransLagerIdn,
} from './egenkontrollkarta';
import { VAG_LINJETYPER } from './backvag';
import { korsparLager } from './korsparLager';
import { MITTLINJE_FARG, MITTLINJE_FILTER } from './sparStil';
import { LINJE_STIL } from './kartstil';

const kalla = { type: 'geojson', data: { type: 'FeatureCollection', features: [] } };
const riktigaFel = (lager: any[], kallor: string[]) =>
  validateStyleMin({ version: 8 as const, sources: Object.fromEntries(kallor.map((k) => [k, kalla])) as any, layers: lager } as any)
    .map((f: any) => `${f.message}`)
    .filter((m: string) => !/sprite/i.test(m));

const alla = () => [...planVagLager(), ...sparLager('skordare'), ...sparLager('skotare'), ...vidaGransLager()];

describe('lagren ar giltiga enligt MapLibres stil-spec', () => {
  it('planens vagar', () => expect(riktigaFel(planVagLager(), [KONTEXT_KALLA])).toEqual([]));
  it('hyttspar, bada roller', () => {
    expect(riktigaFel(sparLager('skordare'), [SPAR_KALLA.skordare])).toEqual([]);
    expect(riktigaFel(sparLager('skotare'), [SPAR_KALLA.skotare])).toEqual([]);
  });
  it('Vidas traktgrans', () => expect(riktigaFel(vidaGransLager(), [VIDA_GRANS_KALLA])).toEqual([]));
  it('kontrollen av kontrollen: ett ogiltigt lager hade avvisats', () => {
    const dalig = [{ id: 'd', type: 'line', source: VIDA_GRANS_KALLA, paint: { 'line-width': ['+', ['interpolate', ['linear'], ['zoom'], 5, 2, 17, 7], 4] } }];
    expect(riktigaFel(dalig, [VIDA_GRANS_KALLA]).length).toBeGreaterThan(0);
  });
});

describe('STANDARDEN LAGGER INGET NYTT PA KARTAN: varje nytt lager startar slackt', () => {
  it('layout.visibility ar none pa alla', () => {
    for (const l of alla()) expect(l.layout?.visibility, l.id).toBe('none');
  });
  it('...men de ovriga layout-egenskaperna (cap/join) behalls', () => {
    const kant = sparLager('skordare')[0];
    expect(kant.layout['line-cap']).toBe('round');
    expect(kant.layout['line-join']).toBe('round');
  });
});

describe('id:n ar kontrakt mot RundKarta, lagermenyn och tryckhanteraren', () => {
  it('inget nytt id borjar pa "ek-p-": tryckhanteraren fragar alla ek-p-* efter kontrollpunkter, och underlag ska inte ga att trycka pa', () => {
    for (const l of alla()) expect(l.id.startsWith('ek-p-'), l.id).toBe(false);
  });
  it('id:n ar unika - ett lager ritas av exakt ett anrop - och krockar inte med kontext-, kontroll- eller backvagslagren', () => {
    const nya = alla().map((l) => l.id as string);
    expect(new Set(nya).size).toBe(nya.length);
    const gamla = new Set([...kontextLager(), ...kontrollLager(), ...backvagLager()].map((l) => l.id as string));
    for (const id of nya) expect(gamla.has(id), id).toBe(false);
  });
  it('...och Idn-funktionerna ger exakt lagrens id, i ordning', () => {
    expect(planVagLagerIdn()).toEqual(planVagLager().map((l) => l.id));
    expect(sparLagerIdn('skordare')).toEqual(['ek-spar-skordare-kant', 'ek-spar-skordare']);
    expect(sparLagerIdn('skotare')).toEqual(['ek-spar-skotare-kant', 'ek-spar-skotare']);
    expect(vidaGransLagerIdn()).toEqual(['ek-vida-grans-kant', 'ek-vida-grans']);
  });
  it('tvarstreckets lager-id och opacitet ar exporterade (RundKarta lyfter strecken nar planens vagar lyfts)', () => {
    expect(backvagLager()[0].id).toBe(BACKVAG_LAGER_ID);
    expect(backvagLager()[0].paint['icon-opacity']).toEqual(BACKVAG_OPACITET);
  });
});

describe('PLANENS VAGAR: bara vagar, full styrka, ur kontextens kalla', () => {
  const lager = planVagLager();
  const traffar = (lagerId: string, feature: any) => {
    const l = lager.find((x) => x.id === lagerId);
    return !!l && featureFilter(l.filter).filter({ zoom: 0 }, feature);
  };
  const f = (typ: string) => ({ type: 1, properties: { kind: 'linje', typ } });

  it('ritar bas- och stickvagar och INGET annat (dike, naturvard, stig, stenmur, traktgrans) - ingen okand-fallback heller', () => {
    const typer = LINJE_STIL.map((l) => l.id);
    const vagar = ['mainRoad', 'sideRoadRed', 'sideRoadYellow', 'sideRoadBlue'];
    for (const typ of typer) {
      const ritas = lager.some((l) => featureFilter(l.filter).filter({ zoom: 0 }, f(typ) as any));
      expect(ritas, typ).toBe(vagar.includes(typ));
    }
    expect(lager.some((l) => l.id.endsWith('-okand'))).toBe(false);
    expect(traffar('ek-plan-lin-mainRoad', f('ditch'))).toBe(false);
  });

  it('kallan ar kontextens - utan dem som redan ar kontrollpunkter', () => {
    for (const l of lager) expect(l.source).toBe(KONTEXT_KALLA);
  });

  it('FULL STYRKA: ingen nedtoning (ingen line-opacity)', () => {
    for (const l of lager) expect(l.paint['line-opacity'], l.id).toBeUndefined();
  });

  it('DET ENDA LAGRET SOM RITAR EN VAG: kontexten ritar ingen vagtyp (annars gjorde menyraden ingenting synligt)', () => {
    // Till 2026-12-01 ritade kontexten vagen nedtonad och det har lagret samma vag i full styrka ovanpa. Nu ar kontexten
    // ocksa full styrka, sa vagen maste ligga pa ETT stalle - det som lagermenyns rad styr.
    for (const typ of VAG_LINJETYPER) {
      expect(kontextLager().some((l) => String(l.id).startsWith(`ek-k-lin-${typ}`)), typ).toBe(false);
      expect(lager.some((l) => String(l.id).startsWith(`ek-plan-lin-${typ}`)), typ).toBe(true);
    }
  });

  it('basvagen har sin svarta kant, som i planeringen', () => {
    expect(lager.some((l) => l.id === 'ek-plan-lin-mainRoad-kant')).toBe(true);
  });
});

describe('HYTTSPAR: EXAKT planeringsvyns korspar (Martin 2026-12-01: "det ska se ut som i planeringsvyn inget annat")', () => {
  it('samma lagerspecar som den delade byggaren ger — ingen egen stil i egenkontrollen', () => {
    for (const roll of ['skordare', 'skotare'] as const) {
      expect(sparLager(roll)).toEqual(korsparLager(SPAR_PREFIX, roll, SPAR_KALLA[roll], false));
    }
  });

  it('bandet ar i METER (ett zoom-uttryck), inte en fast pixelbredd — en bred vag pa trakten, smalt utzoomat', () => {
    const band = sparLager('skordare')[1];
    expect(Array.isArray(band.paint['line-width'])).toBe(true);
    expect(JSON.stringify(band.paint['line-width'])).toContain('zoom');
    // Den gamla rundvyn ritade en tunn linje med VIT kant; nu ar kanten bandets egen mjuka ytterkant.
    expect(band.paint['line-color']).not.toBe('#ffffff');
    expect(band.paint['line-dasharray'], 'skotarens streckade linje ar borta: bandet ar heldraget som i hytten').toBeUndefined();
    expect(sparLager('skotare')[1].paint['line-dasharray']).toBeUndefined();
  });

  it('mjuk ytterkant UNDER bandet (lagerordning: kant forst), och den ar suddad', () => {
    for (const roll of ['skordare', 'skotare'] as const) {
      const [kant, band] = sparLager(roll);
      expect(kant.id.endsWith('-kant'), roll).toBe(true);
      expect(kant.paint['line-blur'], roll).toBeDefined();
      expect(band.id.endsWith('-kant'), roll).toBe(false);
    }
  });

  it('SKORDAREN har den vita mittlinjen (dar skotaren kort), skotaren har ingen — den ritas pa skordarens kalla', () => {
    const mitt = sparLager('skordare').find((l) => l.id === SPAR_MITT_LAGER_ID);
    expect(mitt, 'mittlinjen saknas').toBeTruthy();
    expect(mitt!.paint['line-color']).toBe(MITTLINJE_FARG);
    expect(mitt!.filter, 'mittlinjen ritas bara pa bitarna dar skotaren kort').toEqual(MITTLINJE_FILTER);
    expect(sparLager('skotare').some((l) => l.id.endsWith('-mitt'))).toBe(false);
  });

  it('...och mittlinjen ligger INTE i rollens lagermenyrad: den syns bara nar bada sparen ar pa', () => {
    expect(sparLagerIdn('skordare')).not.toContain(SPAR_MITT_LAGER_ID);
    expect(sparLager('skordare').map((l) => l.id)).toContain(SPAR_MITT_LAGER_ID);
  });

  it('kallorna: skordarens bitar MARKS dar skotaren kort, skotarens ar BARA bitarna utanfor skordarens strak', () => {
    const rakt = (n: number) => Array.from({ length: n }, (_, i) => ({ lat: 56.1, lng: 14.2 + i * 0.0002 }));
    const k = sparKallor([{ roll: 'skordare', linjer: [rakt(6)] }, { roll: 'skotare', linjer: [rakt(6)] }]);
    expect(k.skordare.some((f) => (f.properties as any)?.klar === true), 'ingen bit markt klar: mittlinjen blir aldrig ritad').toBe(true);
    // Skotaren kor i exakt samma strak -> ingenting ligger "ute" -> inget eget ljust band (bandet skulle annars ligga over det lila).
    expect(k.skotare).toHaveLength(0);
  });

  it('...och en roll UTAN spar lamnar den andra oforandrad (bara lila band / helt "ute")', () => {
    const rakt = Array.from({ length: 6 }, (_, i) => ({ lat: 56.1, lng: 14.2 + i * 0.0002 }));
    const bara = sparKallor([{ roll: 'skordare', linjer: [rakt] }]);
    expect(bara.skordare.length).toBeGreaterThan(0);
    expect(bara.skordare.every((f) => (f.properties as any)?.klar !== true)).toBe(true);
    const skot = sparKallor([{ roll: 'skotare', linjer: [rakt] }]);
    expect(skot.skotare.length).toBeGreaterThan(0);
    expect(skot.skordare).toHaveLength(0);
  });

  it('en linje med under tva punkter ritas inte; WGS84 [lng,lat]', () => {
    const k = sparKallor([{ roll: 'skordare', linjer: [[{ lat: 56.1, lng: 14.2 }, { lat: 56.2, lng: 14.3 }], [{ lat: 56, lng: 14 }], []] }]);
    expect(k.skordare).toHaveLength(1);
    expect(k.skordare[0].geometry).toEqual({ type: 'LineString', coordinates: [[14.2, 56.1], [14.3, 56.2]] });
  });

  it('...och en skotarlinje med EN punkt markerar inget strak som kort (ingen mittlinje pa gissning)', () => {
    // Bitarna i `k.skordare` sags vara klara efter skotarens punkter — en ensam punkt ar ingen korning, och den skulle
    // annars rita en vit mittlinje (8 m, KLART_RADIE_M) i skordarens band dar skotaren aldrig kort.
    const rakt = Array.from({ length: 6 }, (_, i) => ({ lat: 56.1, lng: 14.2 + i * 0.0002 }));
    const k = sparKallor([{ roll: 'skordare', linjer: [rakt] }, { roll: 'skotare', linjer: [[rakt[0]]] }]);
    expect(k.skordare.every((f) => (f.properties as any)?.klar !== true), 'en ensam skotarpunkt ger mittlinje').toBe(true);
  });

  it('sparFeatures (skotarlanken, utan delning) ar oforandrad', () => {
    const f = sparFeatures([[{ lat: 56.1, lng: 14.2 }, { lat: 56.2, lng: 14.3 }], [{ lat: 56, lng: 14 }], []]);
    expect(f).toHaveLength(1);
    expect(f[0].geometry).toEqual({ type: 'LineString', coordinates: [[14.2, 56.1], [14.3, 56.2]] });
  });
});

describe('VIDAS TRAKTGRANS', () => {
  it('vit streckad linje med morkt skugga: skild fran var egen traktgrans (rod/gul)', () => {
    const [kant, linje] = vidaGransLager();
    expect(linje.paint['line-dasharray']).toBeDefined();
    expect(linje.paint['line-color']).toBe('#ffffff');
    expect(kant.paint['line-color']).toMatch(/^rgba\(0,\s*0,\s*0/);
  });

  it('en ring blir en linje; en ring med under tre punkter ar ingen yta', () => {
    const ring: [number, number][] = [[14, 56], [14.1, 56], [14.1, 56.1], [14, 56]];
    const f = vidaGransFeatures([ring, [[14, 56], [14.1, 56]]]);
    expect(f).toHaveLength(1);
    expect(f[0].geometry).toEqual({ type: 'LineString', coordinates: ring });
  });
});
