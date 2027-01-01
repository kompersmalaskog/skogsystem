import { readFileSync } from 'node:fs';
import { KARTA_GRUND_KALLA } from './testStod/kartaGrundKalla';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import fixtur from './__fixtures__/brokamala_raa_2026-11-29.json';
import {
  RAA_LAGER_ALLTID, RAA_LINJE, RAA_LINJE_R_LAGER, RAA_FORNLAMNING_MENING, RAA_OVRIG_MENING, RAA_PUNKT_BILD, RAA_TRAFF_PX, RAA_PUNKT_STORLEK, delaText, raaKort, raaLank, raaLinjeLager, raaPunktLager,
} from './raaStil';
import { byggTraktKort, klassaTraktFeature } from './traktGeometri';
import { medFokus } from './fokusTrakt';
import { FARG_KULTUR } from './larm/grupper';
import { KORVY_SKYDDSLAGER } from './korvySkyddslager';
import { TRAKT_GEOMETRI_KALLA } from './testStod/traktGeometriKalla';

const rot = join(__dirname, '..');
const las = (rel: string) => readFileSync(join(rot, rel), 'utf8');
const feats = (fixtur as any).features as any[];
const linje = feats.find((f) => f.geometry.type === 'LineString');
const punkter = feats.filter((f) => f.geometry.type === 'Point');

describe('kortet ur Brokamålas riktiga RAÄ-egenskaper (kvarnrännan och de åtta punkterna)', () => {
  it('fixturen är Brokamåla 1:5 V-H -26: 8 punkter och 1 linje', () => {
    expect(punkter).toHaveLength(8);
    expect(linje.properties._lager).toBe('L_RAA_LINE_101');
  });
  it('kvarnrännan: lämningstyp som rubrik, RAÄ-numret som nr, och raderna i den ordning Martin bad om', () => {
    const k = raaKort(linje.properties);
    expect(k.rubrik).toBe('Kvarn');
    expect(k.nr).toBe('Jämshög 1125');
    expect(k.rader.map((r) => r.etikett)).toEqual(['Beskrivning', 'Orientering', 'Terräng', 'Skadestatus', 'Antikvarisk bedömning']);
    expect(k.rader[3].text).toBe('Åverkan');
    expect(k.rader[4].text).toBe('Övrig kulturhistorisk lämning');
    expect(k.lank).toBe('https://pub.raa.se/visa/objekt/lamning/75a382f6-8278-48b3-9550-20ab0017a243');
  });
  it('en lång beskrivning visas kort med resten bakom "Visa mer" — och kort + mer är hela texten', () => {
    const k = raaKort(linje.properties);
    const bes = k.rader[0];
    expect(bes.mer).toBeTruthy();
    expect(bes.text.length).toBeLessThanOrEqual(170);
    expect(`${bes.text} ${bes.mer}`.replace(/\s+/g, ' ')).toBe(String(linje.properties.beskrivnin).replace(/\s+/g, ' ').trim());
  });
  it('en kort beskrivning har inget "Visa mer"; ett tomt fält ger ingen rad (aldrig "saknas")', () => {
    const k = raaKort(punkter.find((f) => f.properties.FLID === 4)!.properties);   // husgrund, ingen orientering
    expect(k.rader.map((r) => r.etikett)).toEqual(['Beskrivning', 'Terräng', 'Skadestatus', 'Antikvarisk bedömning']);
    expect(k.rader[0].mer).toBeUndefined();
    const utanTerrang = raaKort(punkter.find((f) => f.properties.FLID === 5)!.properties);
    expect(utanTerrang.rader.map((r) => r.etikett)).not.toContain('Terräng');
    expect(utanTerrang.rader.map((r) => r.etikett)).not.toContain('Orientering');
  });
  it('varje punkt ger ett kort med rubrik, nr och länk', () => {
    for (const f of punkter) {
      const k = raaKort(f.properties);
      expect(k.rubrik, String(f.properties.FLID)).not.toBe('Lämning');
      expect(k.nr).toMatch(/^Jämshög \d+$/);
      expect(k.lank).toMatch(/^https:\/\/pub\.raa\.se\/visa\/objekt\/lamning\//);
    }
  });
  it('trakt-kortet (byggTraktKort) använder samma kort och bär länken', () => {
    expect(klassaTraktFeature(linje.properties).kategori).toBe('lamning');
    const kort = byggTraktKort(linje.properties);
    expect(kort.rubrik).toBe('Kvarn');
    expect(kort.nr).toBe('Jämshög 1125');
    expect(kort.lank).toContain('pub.raa.se');
    expect(kort.rader.map((r) => r.etikett)[0]).toBe('Beskrivning');
  });
  it('saknade egenskaper: rubriken "Lämning", ingen länk, inga rader', () => {
    expect(raaKort({})).toEqual({ rubrik: 'Lämning', nr: '', rader: [], lank: null, fornlamning: false });
    expect(raaKort(null).lank).toBeNull();
  });
});

describe('delaText', () => {
  it('kort text delas aldrig', () => { expect(delaText('Kort text.')).toEqual({ kort: 'Kort text.', mer: '' }); });
  it('lång text delas vid en meningsgräns när det går, annars vid ett ord — ingen text tappas', () => {
    const t = 'Första meningen är ganska lång och beskriver en grund. Andra meningen kommer efter och är också ganska lång så att texten blir över gränsen och måste delas någonstans här. Tredje.';
    const d = delaText(t, 100);
    expect(d.kort.length).toBeLessThanOrEqual(100);
    expect(d.mer).not.toBe('');
    expect(`${d.kort} ${d.mer}`).toBe(t);
    const ord = delaText('ord '.repeat(80).trim(), 100);
    expect(ord.kort.endsWith('ord')).toBe(true);
    expect(`${ord.kort} ${ord.mer}`).toBe('ord '.repeat(80).trim());
  });
});

describe('raaLank: bara https mot raa.se', () => {
  it('godkänner RAÄ:s sida', () => { expect(raaLank('https://pub.raa.se/visa/objekt/lamning/abc')).toBe('https://pub.raa.se/visa/objekt/lamning/abc'); });
  it('avvisar http, andra sajter, falska subdomäner, javascript: och tomt', () => {
    for (const u of ['http://pub.raa.se/x', 'https://evil.example/raa.se', 'https://raa.se.evil.com/x', 'https://notraa.se/x', 'javascript:alert(1)', '', null, undefined, 'raa.se/x']) expect(raaLank(u as any), String(u)).toBeNull();
  });
});

describe('lagren: tydliga, alltid synliga, aldrig tonade', () => {
  const punkt = raaPunktLager('k');
  const linjer = raaLinjeLager('k', ['literal', 0.33]);
  const alla = [...punkt, ...linjer];
  it('punkten är appens kultursymbol i samma storlekstrappa som övriga symboler, med en 44 px träffyta', () => {
    const sym = punkt.find((l) => l.type === 'symbol')!;
    expect(sym.layout['icon-image']).toBe(RAA_PUNKT_BILD);
    // bilden väljs per punkt: fornlämning (antikva_11 = "Fornlämning") i ring, övriga RAÄ-lämningar med R-märke (lib/raaIkon)
    expect(RAA_PUNKT_BILD).toEqual(['case', ['==', ['get', 'antikva_11'], 'Fornlämning'], 'raa-fornlamning', 'raa-lamning']);
    expect(sym.layout['icon-allow-overlap']).toBe(true);
    expect(sym.layout['icon-size']).toEqual(['interpolate', ['linear'], ['zoom'], ...RAA_PUNKT_STORLEK.flatMap(([z, s]) => [z, s])]);
    // samma trappa som Vidas avlägg och egna symboler (markers-layer): 0,3 vid zoom 13, 0,5 vid 15, 0,75 vid 17
    const trappa = Object.fromEntries(RAA_PUNKT_STORLEK.map(([z, s]) => [z, s]));
    expect([trappa[13], trappa[15], trappa[17]]).toEqual([0.3, 0.5, 0.75]);
    const traff = punkt.find((l) => l.type === 'circle')!;
    expect(traff.paint['circle-radius'] * 2).toBeGreaterThanOrEqual(44);
    expect(RAA_TRAFF_PX).toBeGreaterThanOrEqual(44);
  });
  it('linjen är kulturfärgen med VIT kant under, och en träfflinje på minst 44 px', () => {
    const kant = linjer.find((l) => l.id === 'trakt-raa-line-kant')!;
    const lin = linjer.find((l) => l.id === 'trakt-raa-line')!;
    const hit = linjer.find((l) => l.id === 'trakt-raa-line-hit')!;
    expect(lin.paint['line-color']).toBe(FARG_KULTUR);
    expect(RAA_LINJE.farg).toBe(FARG_KULTUR);
    expect(kant.paint['line-color']).toBe('#ffffff');
    expect(kant.paint['line-width']).toBeGreaterThan(lin.paint['line-width']);
    expect(lin.paint['line-width']).toBeGreaterThanOrEqual(3);
    expect(hit.paint['line-width']).toBeGreaterThanOrEqual(44);
    expect(linjer.indexOf(kant)).toBeLessThan(linjer.indexOf(lin));   // kanten ligger under linjen
  });
  it('alla lager är synliga från start, och alla finns i listan som aldrig släcks', () => {
    for (const l of alla) {
      expect(l.layout.visibility, l.id).toBe('visible');
      expect(RAA_LAGER_ALLTID as readonly string[], l.id).toContain(l.id);
    }
  });
  it('punkt och linje är i full styrka; bara ytans kontur följer fokusuttrycket', () => {
    expect(punkt.find((l) => l.type === 'symbol')!.paint['icon-opacity']).toBe(1);
    const lin = linjer.find((l) => l.id === 'trakt-raa-line')!;
    // linjen (L_RAA_LINE_101) har alltid opacitet 1; fokus gäller bara det andra grenvärdet (ytans kontur)
    expect(lin.paint['line-opacity']).toEqual(['case', ['==', ['get', '_lager'], 'L_RAA_LINE_101'], 1, ['literal', 0.33]]);
  });
  it('lagren är giltiga enligt MapLibres stilspecifikation', () => {
    const fel = validateStyleMin({ version: 8, sources: { k: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } } }, layers: alla } as any);
    expect(fel).toEqual([]);
  });
});

describe('aldrig dämpad eller släckt', () => {
  const sida = las('components/planering/PlannerKarna.tsx') + '\n' + KARTA_GRUND_KALLA + '\n' + TRAKT_GEOMETRI_KALLA;
  it('fokus på trakten sätter ingen _fokus på RAÄ-punkt och -linje, men på ytan', () => {
    const traktdel = { type: 'Feature', geometry: { type: 'Polygon', coordinates: [[[14.4, 56.2], [14.401, 56.2], [14.401, 56.201], [14.4, 56.201], [14.4, 56.2]]] }, properties: { _lager: 'L_TRAKTDEL' } };
    const langt = (f: any) => ({ ...f, geometry: f.geometry.type === 'Point' ? { type: 'Point', coordinates: [14.5, 56.3] } : { type: 'LineString', coordinates: [[14.5, 56.3], [14.5005, 56.3]] } });
    const yta = { type: 'Feature', geometry: { type: 'Polygon', coordinates: [[[14.5, 56.3], [14.5005, 56.3], [14.5005, 56.3005], [14.5, 56.3005], [14.5, 56.3]]] }, properties: { _lager: 'L_RAA_POLY_101' } };
    const ut = medFokus({ features: [traktdel, langt(punkter[0]), langt(linje), yta] } as any).features!;
    expect(ut[1].properties._fokus).toBeUndefined();   // punkt långt utanför trakten: ändå full styrka
    expect(ut[2].properties._fokus).toBeUndefined();   // linje
    expect(ut[3].properties._fokus).toBe('ute');        // ytan följer fokus som förut
  });
  it('lagerknappen och reglaget finns inte längre: ingen overlay traktLamning någonstans', () => {
    expect(sida).not.toMatch(/overlays\.traktLamning/);
    expect(sida).not.toMatch(/id: 'traktLamning'/);
    expect(las('lib/lagerOpacitet.ts')).not.toMatch(/traktLamning|trakt-raa/);
    expect(las('lib/hooks/useMapLayers.ts')).not.toMatch(/traktLamning/);
  });
  it('lagren tänds av en slinga över RAA_LAGER_ALLTID (aldrig av en overlay), och skapas synliga', () => {
    expect(sida).toMatch(/for \(const id of RAA_LAGER_ALLTID\) set\(id, true\);/);
    for (const id of ['trakt-raa-fill', 'trakt-raa-hatch', 'trakt-raa-label']) {
      const rad = sida.split('\n').find((r) => r.includes(`id: '${id}'`))!;
      expect(rad, id).toContain("visibility: 'visible'");
    }
    expect(sida).toContain("raaLinjeLager('trakt-geo-source', fokusOpacitet(1))");
    expect(sida).toContain("raaPunktLager('trakt-geo-source')");
  });
  it('körvyns skyddslager-av gäller bara de sju WMS-lagren — aldrig RAÄ-lämningarna', () => {
    for (const id of Array.from(KORVY_SKYDDSLAGER)) expect(id).not.toMatch(/raa|lamning|trakt/i);
    for (const f of ['lib/korvySkyddslager.ts', 'lib/korvyKlar.ts', 'lib/korvyText.ts']) {
      const k = las(f).replace(/\/\/[^\n]*/g, '');
      // kommentarer får nämna dem; koden får inte släcka, dämpa eller klippa punkt/linje
      expect(k, f).not.toMatch(/'trakt-raa-(point|line)[^']*'/);
    }
  });
  it('lagerordningen, klickkategorierna och symbolklippet känner de nya lagren', () => {
    const ordn = las('lib/lagerOrdning.ts');
    expect(ordn).toMatch(/trakt-raa-line\(-kant\|-hit\)\?\$/);
    expect(las('lib/klickPrioritet.ts')).toContain("'trakt-raa-point-hit'");
    expect(las('lib/klickPrioritet.ts')).toContain("'trakt-raa-line-hit'");
    expect(las('lib/symbolZoom.ts')).toMatch(/SYMBOL_UNDANTAG[^\n]*'trakt-raa-point'/);   // symbolen klipps aldrig på zoom
    expect(sida).toMatch(/'trakt-raa-point', 'trakt-raa-point-hit'/);
    expect(sida).toMatch(/'trakt-raa-line', 'trakt-raa-line-hit'/);
  });
});

describe('R-märket och fornlämningsringen (Martin 2026-11-29)', () => {
  it('bara antikva_11 = exakt "Fornlämning" är en fornlämning; Övrig kulturhistorisk lämning och Möjlig fornlämning är det inte', () => {
    expect(raaKort({ antikva_11: 'Fornlämning' }).fornlamning).toBe(true);
    expect(raaKort({ antikva_11: ' Fornlämning ' }).fornlamning).toBe(true);
    expect(raaKort({ antikva_11: 'Övrig kulturhistorisk lämning' }).fornlamning).toBe(false);
    expect(raaKort({ antikva_11: 'Möjlig fornlämning' }).fornlamning).toBe(false);
    expect(raaKort({}).fornlamning).toBe(false);
    expect(RAA_FORNLAMNING_MENING).toBe('Fornlämning – skyddad enligt lag');
    expect(RAA_OVRIG_MENING).not.toMatch(/skyddad enligt lag|lagskydd/i);
  });
  it('linjen har ett R-märke mitt på linjen, alltid synligt', () => {
    const l = raaLinjeLager('trakt-geo-source', 0.5).find((x) => x.id === RAA_LINJE_R_LAGER)!;
    expect(l.type).toBe('symbol');
    expect(l.layout['symbol-placement']).toBe('line-center');
    expect(l.layout['icon-image']).toBe('raa-r');
    expect(l.layout.visibility).toBe('visible');
    expect(l.filter).toEqual(['==', ['get', '_lager'], 'L_RAA_LINE_101']);
    expect(RAA_LAGER_ALLTID as readonly string[]).toContain(RAA_LINJE_R_LAGER);
  });
});
