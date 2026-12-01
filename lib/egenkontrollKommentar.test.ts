// PLANERARENS KOMMENTARER PÅ EGENKONTROLLENS KARTA (2026-12-01).
//
// Det som får gå sönder tyst:
//  - tecknet står på en ANNAN nyckel än kortet läser (`marker:` mot `omrade:`) — bubblan syns, men kortet säger "inget skrivet",
//  - bara en av rundvyns två symbolkällor får ett hörnlager (50 av 87 kommentarer i prod ligger på symboler),
//  - ett Viktigt blir en vanlig vit bubbla, eller en bubbla utan kommentar,
//  - rubriken i kortet säger ett annat namn än resten av appen ger samma markering,
//  - ett tomt kort öppnas (bubbla utan text och utan foto),
//  - en bubbla ritas utan träffyta och går inte att trycka på,
//  - lagren avvisas av MapLibre (ett filter eller ett uttryck som inte är giltigt).
import { describe, expect, it } from 'vitest';
import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import {
  KOMMENTAR_BILDER, KOMMENTAR_FRI_LAGER, KOMMENTAR_HORN_KONTEXT, KOMMENTAR_HORN_KONTROLL, KOMMENTAR_KALLA,
  KOMMENTAR_TRAFF_LAGERLISTA, harFoto, harGammalText, kommentarFriLager, kommentarHornLager, kommentarKortVy,
  kommentarLagerIdn, kommentarNyckel, kommentarRubrik, teckenEgna, teckenForNyckel,
} from './egenkontrollKommentar';
import { KONTEXT_KALLA, KONTROLL_KALLA, kontextFeature, kontrollFeatures } from './egenkontrollkarta';
import { LINJE_NAMN, SYMBOL_NAMN } from './larm/grupper';
import { YTA } from './larm/grupper';
import { markeringNamn } from '../app/oversikt/markeringar';
import { forfattarText } from './kartkommentar';
import { teckenPunkter } from './kommentarTecken';

const ORIGO = { lat: 56.05, lng: 14.05, skala: 1 } as any;

describe('nyckeln — samma som kortet läser', () => {
  it('en vanlig markering är `marker:<id>`, ett eget område och en egen traktgräns `omrade:<id>`', () => {
    expect(kommentarNyckel({ type: 'eternitytree', x: 1, y: 2 }, 'm1')).toBe('marker:m1');
    expect(kommentarNyckel({ lineType: 'boundary', path: [{ x: 0, y: 0 }, { x: 1, y: 1 }] }, 'm2')).toBe('omrade:m2');
    expect(kommentarNyckel({ lineType: 'mainRoad', path: [{ x: 0, y: 0 }, { x: 1, y: 1 }] }, 'm3')).toBe('marker:m3');
  });
  it('utan marker_id finns ingen nyckel — aldrig en gissad', () => {
    expect(kommentarNyckel({ type: 'warning' }, null)).toBeNull();
    expect(kommentarNyckel({ type: 'warning' }, '')).toBeNull();
  });
  it('SAMMA regel som planeringsvyn: det är lineType som avgör, inte hur många punkter linjen har', () => {
    // Planeringsvyn: `marker.isLine && marker.lineType === 'boundary' ? omrade:<id> : marker:<id>` — `isLine` är en flagga på
    // markören, inte en räkning av path. Ett villkor på path-längden kunde bara få oss att skriva på en ANNAN nyckel än kortet.
    expect(kommentarNyckel({ lineType: 'boundary', path: [] }, 'm2')).toBe('omrade:m2');
    expect(kommentarNyckel({ lineType: 'boundary' }, 'm2')).toBe('omrade:m2');
  });
});

describe('tecknet', () => {
  const nycklar = new Set(['marker:m1']);
  const viktigt = new Set(['marker:m1']);
  it('kartkommentar ger bubbla, foto ger kamera, Viktigt gör den orange', () => {
    expect(teckenForNyckel('marker:m1', { nycklar })).toBe('text');
    expect(teckenForNyckel('marker:m1', { nycklar, harFoto: true })).toBe('bada');
    expect(teckenForNyckel('marker:m1', { nycklar, viktigt })).toBe('viktigt');
    expect(teckenForNyckel('marker:m1', { nycklar, viktigt, harFoto: true })).toBe('viktigtfoto');
  });
  it('markeringens gamla kommentarfält räknas också', () => {
    expect(teckenForNyckel('marker:m9', { nycklar, harText: true })).toBe('text');
    expect(harGammalText({ comment: ' Kör inte här ' })).toBe(true);
    expect(harGammalText({ comment: '   ' })).toBe(false);
    expect(harFoto({ photoPath: 'a/b.jpg' })).toBe(true);
    expect(harFoto({})).toBe(false);
  });
  it('inget skrivet och inget foto = ingen bubbla, och ingen nyckel = ingen bubbla', () => {
    expect(teckenForNyckel('marker:m9', { nycklar })).toBeNull();
    expect(teckenForNyckel(null, { nycklar, harText: true })).toBeNull();
  });
});

describe('linjer och ytor får en fristående bubbla, symboler inte', () => {
  const linje = kontextFeature({ lineType: 'mainRoad', path: [{ x: 0, y: 0 }, { x: 40, y: 40 }] }, ORIGO);
  const zon = kontextFeature({ zoneType: 'protected', path: [{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 40 }] }, ORIGO);
  const symbol = kontextFeature({ type: 'eternitytree', x: 5, y: 5 }, ORIGO);

  it('linjen och ytan kommer med, symbolen inte (den har sin bubbla i hörnet)', () => {
    const ut = teckenEgna([
      { nyckel: 'marker:l1', feature: linje, harText: true },
      { nyckel: 'omrade:z1', feature: zon, harText: true },
      { nyckel: 'marker:s1', feature: symbol, harText: true },
    ]);
    expect(ut.map((e) => `${e.nyckel}/${e.slag}`)).toEqual(['marker:l1/linje', 'omrade:z1/yta']);
  });
  it('en kontrollpunkt som är en linje får också sin bubbla', () => {
    const r = kontrollFeatures({ id: 'p1', punkt_typ: 'mainRoad', rubrik: 'Basväg 1', status: null, geometri_snapshot: { path: [{ x: 0, y: 0 }, { x: 40, y: 40 }] } } as any, ORIGO);
    expect(teckenEgna([{ nyckel: 'marker:p1', feature: r.feature, harText: true }])).toHaveLength(1);
  });
  it('utan nyckel, utan feature eller med för få punkter: ingen bubbla (aldrig en på gissad plats)', () => {
    expect(teckenEgna([{ nyckel: null, feature: linje }])).toEqual([]);
    expect(teckenEgna([{ nyckel: 'marker:x', feature: null }])).toEqual([]);
    const kort = kontextFeature({ lineType: 'mainRoad', path: [{ x: 0, y: 0 }] }, ORIGO);
    expect(teckenEgna([{ nyckel: 'marker:x', feature: kort }])).toEqual([]);
  });
  it('koordinaterna är FEATURENS egna — samma plats som det som ritas', () => {
    const ut = teckenEgna([{ nyckel: 'marker:l1', feature: linje, harText: true }]);
    expect(ut[0].coords).toEqual((linje!.geometry as any).coordinates);
  });
  it('bubblan hamnar mitt på linjen och i ytan (teckenPunkter, samma funktion som planeringsvyn)', () => {
    const fc = teckenPunkter({
      nycklar: new Set(['marker:l1', 'omrade:z1']),
      egna: teckenEgna([{ nyckel: 'marker:l1', feature: linje }, { nyckel: 'omrade:z1', feature: zon }]),
    });
    expect(fc.features.map((f) => f.properties.id)).toEqual(['marker:l1', 'omrade:z1']);
    expect(fc.features[0].properties.ovanNamn).toBe(false);   // linjens mitt
    expect(fc.features[1].properties.ovanNamn).toBe(true);    // över ytans namn
  });
});

describe('lagren', () => {
  it('ETT hörnlager per symbolkälla — rundvyn ritar symboler ur BÅDA', () => {
    const l = kommentarHornLager();
    expect(l.map((x) => x.source)).toEqual([KONTEXT_KALLA, KONTROLL_KALLA]);
    expect(l.map((x) => x.id)).toEqual([KOMMENTAR_HORN_KONTEXT, KOMMENTAR_HORN_KONTROLL]);
  });
  it('den fristående bubblan och dess TVÅ träffytor ligger på rundvyns egen källa', () => {
    const l = kommentarFriLager();
    expect(l.every((x) => x.source === KOMMENTAR_KALLA)).toBe(true);
    expect(l.map((x) => x.id)).toEqual([KOMMENTAR_FRI_LAGER, ...KOMMENTAR_TRAFF_LAGERLISTA]);
    // Träffytorna är osynliga cirklar — en bubbla utan träffyta går inte att trycka på.
    expect(l.slice(1).every((x) => x.type === 'circle' && x.paint['circle-color'] === 'rgba(0,0,0,0)')).toBe(true);
  });
  it('planeringsvyns egna id:n och källor används ALDRIG — annars krockar de två vyerna', () => {
    const alla = [...kommentarHornLager(), ...kommentarFriLager()];
    for (const l of alla) {
      expect(l.id.startsWith('ek-')).toBe(true);
      expect(l.source.startsWith('ek-')).toBe(true);
    }
    expect(kommentarLagerIdn()).toHaveLength(alla.length);
  });
  it('MapLibre godtar varje lager (filter och uttryck är giltiga)', () => {
    const stil = {
      version: 8, sources: {
        [KONTEXT_KALLA]: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
        [KONTROLL_KALLA]: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
        [KOMMENTAR_KALLA]: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
      },
      layers: [...kommentarHornLager(), ...kommentarFriLager()],
    };
    const fel = (validateStyleMin as any)(stil).filter((f: any) => !/sprite|glyphs/.test(String(f.message)));
    expect(fel.map((f: any) => `${f.line}: ${f.message}`)).toEqual([]);
  });
  it('bildnamnen är kommentarteckens egna — rundvyn registrerar dem med laggTillTeckenBilder', () => {
    expect(KOMMENTAR_BILDER).toContain('kommentar-viktigt');
    expect(KOMMENTAR_BILDER).toContain('kommentar-fri-bada');
    expect(KOMMENTAR_BILDER).toHaveLength(10);
  });
});

describe('kortet — texten går att LÄSA på plats', () => {
  const rad = (over: Record<string, any> = {}) => ({ id: 'k1', yta_nyckel: 'marker:m1', text: 'Spara lönnen', viktigt: null, namn: 'Martin Lindqvist', skapad_at: '2026-12-01T09:40:00Z', ...over });
  const nu = new Date('2026-12-01T10:00:00Z');
  const forf = (n: string | null | undefined, iso: string | null | undefined) => forfattarText(n, iso, nu);

  it('rubriken, raderna och författaren — bara raderna för SIN nyckel', () => {
    const vy = kommentarKortVy({
      nyckel: 'marker:m1',
      kommentarer: [rad(), rad({ id: 'k2', yta_nyckel: 'marker:m2', text: 'Annan' })],
      markering: { data: { type: 'eternitytree', x: 1, y: 1 } },
      forfattare: forf,
    });
    expect(vy?.rubrik).toBe('Evighetsträd');
    expect(vy?.rader.map((r) => r.text)).toEqual(['Spara lönnen']);
    expect(vy?.rader[0].forfattare).toContain('Martin');
  });
  it('Viktigt-raden följer med, och en rad utan både text och Viktigt visas inte', () => {
    const vy = kommentarKortVy({
      nyckel: 'marker:m1',
      kommentarer: [rad({ viktigt: 'Kör inte över muren' }), rad({ id: 'k3', text: '   ', viktigt: null })],
      markering: null, forfattare: forf,
    });
    expect(vy?.rader).toHaveLength(1);
    expect(vy?.rader[0].viktigt).toBe('Kör inte över muren');
  });
  it('en kommentar med BARA en Viktigt-rad (ingen text) står kvar — den är det viktigaste som finns', () => {
    const vy = kommentarKortVy({
      nyckel: 'marker:m1',
      kommentarer: [rad({ text: '', viktigt: 'Kör inte över muren' })],
      markering: null, forfattare: forf,
    });
    expect(vy?.rader.map((r) => r.viktigt)).toEqual(['Kör inte över muren']);
    expect(vy?.rader[0].text).toBe('');
  });
  it('en rad som LÄSNINGEN märkt som äldre (lib/kartkommentar aldreKommentar) påstås aldrig ha en författare', () => {
    const vy = kommentarKortVy({
      nyckel: 'marker:m1',
      kommentarer: [rad({ id: 'aldre:marker:m1', text: 'Gammal text', namn: 'Martin Lindqvist', skapad_at: '', aldre: true })],
      markering: null, forfattare: forf,
    });
    expect(vy?.rader.map((r) => [r.text, r.forfattare, r.aldre])).toEqual([['Gammal text', null, true]]);
  });
  it('markeringens gamla kommentarfält visas SIST, utan författare ("Äldre kommentar")', () => {
    const vy = kommentarKortVy({
      nyckel: 'marker:m1', kommentarer: [rad()],
      markering: { data: { type: 'stonewall', comment: 'Gammal text' } }, forfattare: forf,
    });
    expect(vy?.rader.map((r) => [r.text, r.forfattare === null])).toEqual([['Spara lönnen', false], ['Gammal text', true]]);
  });
  it('fotot kommer med, och ett foto UTAN text öppnar ändå kortet', () => {
    const vy = kommentarKortVy({ nyckel: 'marker:m1', kommentarer: [], markering: { data: { type: 'warning', photoPath: 'a/b.jpg' } }, forfattare: forf });
    expect(vy?.photoPath).toBe('a/b.jpg');
    expect(vy?.rader).toEqual([]);
  });
  it('INGET att läsa = inget kort (ett tomt kort är värre än inget)', () => {
    expect(kommentarKortVy({ nyckel: 'marker:m1', kommentarer: [], markering: { data: { type: 'warning' } }, forfattare: forf })).toBeNull();
    expect(kommentarKortVy({ nyckel: 'hansyn:3', kommentarer: [], markering: null, forfattare: forf })).toBeNull();
  });
  it('Vidas nycklar bär sitt eget namn — ingen markering att slå upp', () => {
    expect(kommentarRubrik('hansyn:3', null)).toBe('Hänsyn 3');
    expect(kommentarRubrik('traktdel:9775:0', null)).toBe('Traktdel');
    expect(kommentarRubrik('linje:abc', null)).toBe('Linje från Vida');
    expect(kommentarRubrik('punkt:01-2', null)).toBe('Avlägg från Vida');
    expect(kommentarRubrik('omrade:m2', { lineType: 'boundary' })).toBe('Eget område');
  });
});

describe('rubriken säger SAMMA namn som resten av appen', () => {
  // `markeringNamn` (Översikten, prickarna) läser samma tre tabeller. Glider de isär heter samma evighetsträd olika
  // saker på två ställen — och då vet besiktaren inte vad han tittar på.
  it('varje symbol, yta och linje med eget namn', () => {
    const fall: { data: Record<string, unknown> }[] = [
      ...Object.keys(SYMBOL_NAMN).map((type) => ({ data: { type } })),
      ...Object.keys(YTA).map((zoneType) => ({ data: { zoneType } })),
      ...Object.keys(LINJE_NAMN).map((lineType) => ({ data: { lineType } })),
    ];
    const avviker = fall.filter((f) => kommentarRubrik('marker:x', f.data) !== markeringNamn(f.data));
    expect(avviker.map((f) => JSON.stringify(f.data))).toEqual([]);
  });
  it('en okänd typ heter något i klartext, aldrig en rå kod eller tomt', () => {
    expect(kommentarRubrik('marker:x', { type: 'nytt_slag' })).toBe('Markering');
    expect(kommentarRubrik('marker:x', { lineType: 'mainRoad' })).toBe('Basväg');
    expect(kommentarRubrik('marker:x', null)).toBe('Markering');
  });
});
