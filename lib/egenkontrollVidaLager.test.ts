// VIDAS LAGER I EGENKONTROLLENS RUNDVY (2026-12-01). Felet som rättas: rundvyn ritade bara traktgränsen som en vit streckad
// linje — Vidas hänsyn, nyckelbiotoper, fornlämningar, RAÄ-lämningar, kraftledning, avlägg och basvägar fanns inte på kartan,
// och en egenkontroll mot en karta som döljer hänsynen är ingen egenkontroll.
//
// Det som får gå sönder tyst:
//  - ett lager avvisas av MapLibre (addLayer kastar inte: lagret är bara borta och bygget är grönt),
//  - ett lager STARTAR tänt (då lägger standarden något nytt på kartan utan att någon bett om det),
//  - ett id börjar på "ek-p-" och blir tryckbart som en kontrollpunkt, eller krockar med rundvyns egna lager,
//  - PLANERINGSVYN FÅR ETT NYTT VIDA-LAGER OCH RUNDVYN INTE: uppräkningen står på två ställen (se filhuvudet i
//    egenkontrollVidaLager.ts), och den enda garantin mot glidning är den här jämförelsen mot page.tsx,
//  - en färg, ett filter eller en etikett skrivs av på nytt här i stället för att importeras från den delade modulen —
//    då kan rundvyn rita en grön hänsyn som planeringsvyn ritar brun,
//  - traktdelen ritas ur geometrin i stället för ur sina DELYTOR (en traktdel i flera bitar får då gräns bara runt en),
//  - fokus på trakten tappas (allt som ligger långt utanför ritas i full styrka och drar blicken från trakten).
import { describe, expect, it } from 'vitest';
import { KARTA_GRUND_KALLA } from './testStod/kartaGrundKalla';
import { readFileSync } from 'node:fs';
import { featureFilter, validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { VIDA_KALLA, vidaFeatures, vidaKartLager, vidaKartLagerIdn } from './egenkontrollVidaLager';
import { kontextLager, kontrollLager, planVagLager, sparLager } from './egenkontrollkarta';
import { FOKUS_EGENSKAP, FOKUS_HATCH_OPACITET, fokusOpacitet } from './fokusTrakt';
import { HANSYNSYTA_FILTER, OVRIGT_YTA_FILTER, VIDA_ETIKETT, YTA_ETIKETT_STIL, snedstreckId } from './ytaStil';
import { FARG_KULTUR, FARG_NATUR } from './larm/grupper';
import { LEGEND } from './kartstil';
import { TRAKTGRANS_BREDD, TRAKTGRANS_KANT_FARG } from './fastighetsgransKarta';

const kalla = { type: 'geojson', data: { type: 'FeatureCollection', features: [] } };
const riktigaFel = (lager: any[]) =>
  validateStyleMin({
    version: 8 as const,
    sources: Object.fromEntries(Object.values(VIDA_KALLA).map((k) => [k, kalla])) as any,
    layers: lager,
  } as any)
    .map((f: any) => `${f.message}`)
    .filter((m: string) => !/sprite/i.test(m));

const lager = () => vidaKartLager();
const medId = (id: string) => lager().find((l) => l.id === id);

describe('lagren ar giltiga enligt MapLibres stil-spec', () => {
  it('alla Vidas lager', () => expect(riktigaFel(lager())).toEqual([]));
  it('kontrollen av kontrollen: ett ogiltigt uttryck hade avvisats', () => {
    const dalig = [{ id: 'd', type: 'line', source: VIDA_KALLA.geo, paint: { 'line-width': ['+', ['interpolate', ['linear'], ['zoom'], 5, 2, 17, 7], 4] } }];
    expect(riktigaFel(dalig).length).toBeGreaterThan(0);
  });
});

describe('STANDARDEN LAGGER INGET NYTT PA KARTAN: varje lager startar slackt', () => {
  it('layout.visibility ar none pa alla - ocksa RAA, som i planeringsvyn alltid ar tand', () => {
    for (const l of lager()) expect(l.layout?.visibility, l.id).toBe('none');
  });
  it('...men ovriga layout-egenskaper behalls (cap/join, icon-image)', () => {
    expect(medId('ek-vida-gr-line').layout['line-cap']).toBe('round');
    expect(medId('ek-vida-punkt-circle').layout['icon-image']).toBe('marker-landing');
  });
});

describe('id:n ar kontrakt mot RundKarta och tryckhanteraren', () => {
  it('inget id borjar pa "ek-p-" - tryckhanteraren fragar alla ek-p-* efter kontrollpunkter', () => {
    for (const l of lager()) expect(l.id.startsWith('ek-p-'), l.id).toBe(false);
  });
  it('id:n ar unika och krockar inte med rundvyns egna lager', () => {
    const nya = vidaKartLagerIdn();
    expect(new Set(nya).size).toBe(nya.length);
    const egna = new Set([...kontextLager(), ...kontrollLager(), ...planVagLager(), ...sparLager('skordare'), ...sparLager('skotare')].map((l) => l.id as string));
    for (const id of nya) expect(egna.has(id), id).toBe(false);
  });
  it('varje lager laser en av de tre Vida-kallorna - inget pekar pa en kalla rundvyn inte skapar', () => {
    const kallor = new Set<string>(Object.values(VIDA_KALLA));
    for (const l of lager()) expect(kallor.has(l.source), `${l.id} -> ${l.source}`).toBe(true);
  });
});

// Den enda garantin mot att uppräkningen glider isär. Faller den: lägg lagret här OCK i page.tsx, eller skriv in det i
// UNDANTAG med skälet. Se filhuvudet i egenkontrollVidaLager.ts om skulden.
describe('TACKNING: varje Vida-lager i planeringsvyn finns ocksa i rundvyn', () => {
  /** Medvetet utan motsvarighet i rundvyn, med skäl. */
  const UNDANTAG = new Map<string, string>([
    ['trakt-linje-hit', 'traffyta: rundvyn har inget kort for ett Vida-objekt an, sa ingenting gar att trycka pa'],
  ]);

  it('samma lista, bortsett fran undantagen', () => {
    const sida = (readFileSync('components/planering/PlannerKarna.tsx', 'utf8') + '\n' + KARTA_GRUND_KALLA);
    // Blocket som bygger Vidas lager i planeringsvyn: fran traktdelens fyllning till RAA-ytans etikett.
    const start = sida.indexOf("id: 'trakt-gr-fill'");
    const slut = sida.indexOf("id: 'trakt-raa-label'");
    expect(start, 'trakt-gr-fill hittades inte i page.tsx - har lagren bytt namn?').toBeGreaterThan(0);
    expect(slut).toBeGreaterThan(start);
    const idn = [...sida.slice(start, slut + 400).matchAll(/id: '(trakt-[a-z0-9-]+)'/g)].map((m) => m[1]);
    expect(idn.length).toBeGreaterThan(15);

    const mina = new Set(vidaKartLagerIdn());
    const saknas = idn.filter((id) => !mina.has(id.replace(/^trakt-/, 'ek-vida-')) && !UNDANTAG.has(id));
    expect(saknas, 'planeringsvyn ritar Vida-lager som rundvyn inte ritar').toEqual([]);
  });

  it('kraftledningen och RAA kommer ur de DELADE byggarna, inte ur en avskrift', () => {
    // kraftledningLager och raaStil bygger sina egna id:n - de ska finnas i listan utan att vara skrivna har.
    expect(vidaKartLagerIdn()).toContain('ek-vida-kraftledning-line');
    expect(vidaKartLagerIdn()).toContain('trakt-raa-point');
    expect(vidaKartLagerIdn()).toContain('trakt-raa-line');
  });
});

describe('UTSEENDET KOMMER UR DE DELADE KONSTANTERNA - inga avskrivna varden', () => {
  it('traktdelen ar snitseln (rod heldragen + gula streck), inte en vit streckad linje', () => {
    expect(medId('ek-vida-gr-line').paint['line-color']).toBe(LEGEND.fara);
    expect(medId('ek-vida-gr-stripe').paint['line-color']).toBe(LEGEND.gul);
    expect(medId('ek-vida-gr-stripe').paint['line-dasharray']).toEqual([2, 2]);
    expect(medId('ek-vida-gr-casing').paint['line-color']).toBe(TRAKTGRANS_KANT_FARG);
    expect(medId('ek-vida-gr-line').paint['line-width']).toBe(TRAKTGRANS_BREDD);
    // Ritas ur DELYTORNA: en traktdel i flera bitar ska ha grans runt varje bit.
    for (const id of ['ek-vida-gr-fill', 'ek-vida-gr-casing', 'ek-vida-gr-line', 'ek-vida-gr-stripe']) {
      expect(medId(id).source, id).toBe(VIDA_KALLA.delar);
    }
  });
  it('hansyn ar grona med snedstreck, RAA brun med snedstreck - fargerna ur larm/grupper', () => {
    expect(medId('ek-vida-hansyn-fill').paint['fill-color']).toBe(FARG_NATUR);
    expect(medId('ek-vida-nb-fill').paint['fill-color']).toBe(FARG_NATUR);
    expect(medId('ek-vida-raa-fill').paint['fill-color']).toBe(FARG_KULTUR);
    expect(medId('ek-vida-hansyn-hatch').paint['fill-pattern']).toBe(snedstreckId('natur'));
    expect(medId('ek-vida-raa-hatch').paint['fill-pattern']).toBe(snedstreckId('kultur'));
  });
  it('etiketterna ar Vidas egna ord och appens etikettstil', () => {
    expect(medId('ek-vida-hansyn-label').layout['text-field']).toContain(VIDA_ETIKETT.hansynsyta);
    expect(medId('ek-vida-nb-label').layout['text-field']).toBe(VIDA_ETIKETT.nyckelbiotop);
    expect(medId('ek-vida-ovrigt-label').layout['text-field']).toContain(VIDA_ETIKETT.ovrigt);
    expect(medId('ek-vida-hansyn-label').paint['text-color']).toBe(YTA_ETIKETT_STIL.text);
    for (const id of ['ek-vida-hansyn-label', 'ek-vida-nb-label', 'ek-vida-ovrigt-label', 'ek-vida-raa-label']) {
      expect(medId(id).source, id).toBe(VIDA_KALLA.etikett);
    }
  });
  it('FOKUS PA TRAKTEN galler: det som ligger langt utanfor ritas svagt och utan etikett', () => {
    expect(medId('ek-vida-hansyn-fill').paint['fill-opacity']).toEqual(fokusOpacitet(0.18));
    expect(medId('ek-vida-hansyn-hatch').paint['fill-opacity']).toEqual(FOKUS_HATCH_OPACITET);
    // Etikettfiltret ska nämna fokus-egenskapen - annars står namnet kvar på en yta en kilometer bort.
    expect(JSON.stringify(medId('ek-vida-hansyn-label').filter)).toContain(FOKUS_EGENSKAP);
  });
});

describe('FILTREN: ratt yta i ratt lager, och det som inte ar hansyn blir inte gront', () => {
  const trof = (id: string, props: Record<string, any>) =>
    featureFilter(medId(id).filter).filter({ zoom: 15 } as any, { type: 'Feature', properties: props, geometry: null } as any);

  it('Vidas TYP 71 ("Ovrigt") ar INGEN hansyn - neutral yta, ingen gron fyllning, ingen snedstreckning', () => {
    const ovrigt = { _typ: 'hänsynsyta', TYP: '71', LOPNR: 4 };
    expect(trof('ek-vida-hansyn-fill', ovrigt)).toBe(false);
    expect(trof('ek-vida-hansyn-hatch', ovrigt)).toBe(false);
    expect(trof('ek-vida-ovrigt-fill', ovrigt)).toBe(true);
  });
  it('en riktig hansynsyta hamnar i hansynslagret', () => {
    const hansyn = { _typ: 'hänsynsyta', TYP: '24', LOPNR: 1 };
    expect(trof('ek-vida-hansyn-fill', hansyn)).toBe(true);
    expect(trof('ek-vida-ovrigt-fill', hansyn)).toBe(false);
  });
  it('filtren ar de DELADE (ytaStil), inte avskrivna', () => {
    expect(medId('ek-vida-hansyn-fill').filter).toEqual(HANSYNSYTA_FILTER);
    expect(medId('ek-vida-ovrigt-fill').filter).toEqual(OVRIGT_YTA_FILTER);
  });
  it('kraftledningen ritas av kraftledningslagret och filtreras BORT ur basvagen - en ledning ar ingen vag', () => {
    const ledning = { _typ: 'linje', FLBESKR: 'Kraftledning' };
    const basvag = { _typ: 'linje', FLBESKR: 'Basväg' };
    expect(trof('ek-vida-basvag-line', ledning)).toBe(false);
    expect(trof('ek-vida-basvag-line', basvag)).toBe(true);
    expect(trof('ek-vida-kraftledning-line', ledning)).toBe(true);
    expect(trof('ek-vida-kraftledning-line', basvag)).toBe(false);
  });
  it('larmkoordinaten ar INGET avlagg - den ritas av larm-pin och filtreras bort', () => {
    expect(trof('ek-vida-punkt-circle', { _typ: 'punkt', FLBESKR: 'Larmkoordinat' })).toBe(false);
    expect(trof('ek-vida-punkt-circle', { _typ: 'punkt', FLBESKR: 'Virkesavlägg', EXTRA_LABE: '01-2' })).toBe(true);
  });
});

describe('vidaFeatures: de tre kallorna ur Vidas leverans', () => {
  const ring = (d: number): [number, number][] => [[14 + d, 56], [14.01 + d, 56], [14.01 + d, 56.01], [14 + d, 56]];
  const traktdel = (id: number, ringar: [number, number][][]) => ({
    type: 'Feature',
    properties: { _lager: 'L_TRAKTDEL', _typ: 'traktdel', TRDEL_ID: id, FLBESKR: 'Gallring' },
    geometry: ringar.length > 1
      ? { type: 'MultiPolygon', coordinates: ringar.map((r) => [r]) }
      : { type: 'Polygon', coordinates: [ringar[0]] },
  });
  const hansyn = {
    type: 'Feature',
    properties: { _lager: 'L_TILLAGGSYTOR', _typ: 'hänsynsyta', TYP: '24', LOPNR: 3, FLBESKR: 'Kant mot vatten O' },
    geometry: { type: 'Polygon', coordinates: [ring(0.002)] },
  };

  it('tom leverans ger tre tomma kallor - aldrig undefined till addSource', () => {
    for (const tomt of [null, undefined, []]) {
      const d = vidaFeatures(tomt as any);
      expect([d.geo.features.length, d.delar.features.length, d.etikett.features.length]).toEqual([0, 0, 0]);
      expect(d.geo.type).toBe('FeatureCollection');
    }
  });
  it('geo ar leveransen ORORD i antal, med fokusmarket pa', () => {
    const d = vidaFeatures([traktdel(1, [ring(0)]), hansyn]);
    expect(d.geo.features.length).toBe(2);
    expect(d.geo.features.some((f: any) => FOKUS_EGENSKAP in f.properties)).toBe(true);
  });
  it('delar: en feature per BIT av traktdelen - en traktdel i tva bitar ger tva gransytor', () => {
    const d = vidaFeatures([traktdel(1, [ring(0), ring(0.05)]), hansyn]);
    expect(d.delar.features.length).toBe(2);
    for (const f of d.delar.features) {
      expect(f.geometry.type).toBe('Polygon');
      expect(f.properties._lager).toBe('L_TRAKTDEL');
      expect(typeof f.properties._partKey).toBe('string');
    }
    // Hansynsytan ar ingen traktdel och hamnar aldrig i gransens kalla.
    expect(d.delar.features.some((f: any) => f.properties.LOPNR === 3)).toBe(false);
  });
  it('etikett: en punkt per yta, med ytans egenskaper kvar sa filtret hittar den', () => {
    const d = vidaFeatures([traktdel(1, [ring(0)]), hansyn]);
    const h = d.etikett.features.find((f: any) => f.properties.LOPNR === 3);
    expect(h, 'hansynsytan ska fa en etikettpunkt').toBeTruthy();
    expect(h.geometry.type).toBe('Point');
    expect(featureFilter(medId('ek-vida-hansyn-label').filter).filter({ zoom: 15 } as any, h as any)).toBe(true);
  });
});
