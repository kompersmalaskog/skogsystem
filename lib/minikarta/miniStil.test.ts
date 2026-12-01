import { describe, it, expect } from 'vitest';
import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { MiniStil, skalaUttryck, skalaTal, reglerFor, MINI_IKON_FAKTOR, MINI_SPAR_BREDD, MINI_SPAR_MITT_BREDD, MINI_HANSYN_STRECK, MINI_VAG_FAKTOR, MINI_LINJE_FAKTOR, type KartaLas, type Slag } from './miniStil';

/** En låtsaskarta: lager med layout/paint/filter, och samma regler som MapLibre i det som spelar roll (värden går att läsa och sätta). */
function falskKarta(lager: { id: string; type: string; layout?: any; paint?: any; filter?: any }[]) {
  const l = lager.map((x) => ({ layout: {}, paint: {}, filter: undefined as any, ...x, layout_: undefined }));
  const hitta = (id: string) => l.find((x) => x.id === id)!;
  const k: KartaLas = {
    lagerIds: () => l.map((x) => x.id),
    typ: (id) => hitta(id)?.type ?? null,
    las: (id, slag: Slag, prop) => (slag === 'filter' ? hitta(id).filter : (hitta(id) as any)[slag][prop]),
    satt: (id, slag, prop, v) => { if (slag === 'filter') hitta(id).filter = v ?? undefined; else if (v === undefined) delete (hitta(id) as any)[slag][prop]; else (hitta(id) as any)[slag][prop] = v; },
  };
  return { k, l, hitta };
}

const ZOOM: any = ['interpolate', ['linear'], ['zoom'], 10, 0.15, 15, 0.5, 19, 1];

describe('skalaUttryck — faktorn ligger i stoppen, zoom blir aldrig inbäddad', () => {
  it('tal och zoom-interpolate', () => {
    expect(skalaUttryck(1, 0.8)).toBe(0.8);
    expect(skalaUttryck(ZOOM, 0.5)).toEqual(['interpolate', ['linear'], ['zoom'], 10, 0.075, 15, 0.25, 19, 0.5]);
  });
  it('case inuti stoppen och step', () => {
    const e: any = ['interpolate', ['linear'], ['zoom'], 10, ['case', ['==', ['get', 'liten'], true], 0.2, 0.4], 19, 1];
    expect(skalaUttryck(e, 0.5)).toEqual(['interpolate', ['linear'], ['zoom'], 10, ['case', ['==', ['get', 'liten'], true], 0.1, 0.2], 19, 0.5]);
    expect(skalaUttryck(['step', ['zoom'], 1, 12, 2], 2)).toEqual(['step', ['zoom'], 2, 12, 4]);
  });
  it('okänt uttryck lämnas orört', () => {
    const e: any = ['get', 'storlek'];
    expect(skalaUttryck(e, 0.5)).toBe(e);
  });
  it('resultatet är ett giltigt MapLibre-uttryck (zoom bara högst upp)', () => {
    const lager = [{ id: 'a', type: 'symbol', source: 's', layout: { 'icon-image': 'x', 'icon-size': skalaUttryck(ZOOM, MINI_IKON_FAKTOR) } }];
    const fel = validateStyleMin({ version: 8, sources: { s: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } } }, layers: lager } as any);
    expect(fel).toEqual([]);
  });
});

describe('vägar: bredden i uttryck skalas, kanten med', () => {
  const vag: any = ['interpolate', ['linear'], ['zoom'], 15, ['*', 6, ['case', ['in', ['get', 'kor'], ['literal', ['nu']]], 1.5, 1]], 17, ['*', 7, ['case', ['in', ['get', 'kor'], ['literal', ['nu']]], 1.5, 1]]];
  it('basvägens bas och kant (uttryck med ["*", n, case]) skalas med vägfaktorn — nu-vägens ×1,5 behålls', () => {
    for (const id of ['line-mainRoad-base', 'line-mainRoad-casing', 'line-mainRoad-stripe', 'line-sideRoadRed-casing', 'line-trail-base']) {
      const r = reglerFor(id, 'line', false, false)[0];
      expect(r).toMatchObject({ slag: 'paint', prop: 'line-width' });
      const ut: any = r.mini(vag);
      expect(ut[4][1]).toBeCloseTo(6 * MINI_VAG_FAKTOR, 3);
      expect(ut[6][1]).toBeCloseTo(7 * MINI_VAG_FAKTOR, 3);
      expect(ut[4][2]).toEqual(vag[4][2]);   // 1,5-faktorn för nu-vägen rörs inte
    }
  });
  it('vägarna är tunnare än övriga linjer (faktor 0,3 mot 0,5)', () => {
    expect(MINI_VAG_FAKTOR).toBeLessThan(MINI_LINJE_FAKTOR);
  });
});

describe('reglerFor', () => {
  it('rör aldrig maskinens position, larmet eller fällningscirkeln', () => {
    for (const id of ['gps-dot', 'larm-pin', 'larm-puls-fyll', 'maskin-andra-ring', 'fall-linje']) expect(reglerFor(id, 'symbol', true, true)).toEqual([]);
  });
  it('symbol med text: texten bort och ikonen mindre', () => {
    expect(reglerFor('trakt-punkt-label', 'symbol', true, true).map((r) => r.prop)).toEqual(['text-field', 'icon-size']);
  });
  it('bubblorna filtreras till orange Viktigt, träffytan likaså', () => {
    expect(reglerFor('markers-kommentar', 'symbol', false, true).some((r) => r.slag === 'filter')).toBe(true);
    expect(reglerFor('markers-kommentar-traff', 'circle', false, false)[0].slag).toBe('filter');
  });
  it('körspår: kanten göms, bandet blir en tunn linje, mittlinjen tunnare', () => {
    expect(reglerFor('hyttspar-egen-casing', 'line', false, false)[0]).toMatchObject({ slag: 'layout', prop: 'visibility' });
    expect(reglerFor('hyttspar-egen-line', 'line', false, false)[0].mini(1)).toBe(MINI_SPAR_BREDD);
    expect(reglerFor('planspar-skordare-mitt', 'line', false, false)[0].mini(1)).not.toBe(MINI_SPAR_BREDD);
  });
  it('vägar och linjer blir tunnare, men traktgräns, ledning och kultur rörs inte', () => {
    expect(reglerFor('line-mainroad-base', 'line', false, false)[0]).toMatchObject({ slag: 'paint', prop: 'line-width' });
    expect(reglerFor('line-mainroad-base', 'line', false, false)[0].mini(6)).toBe(3);
    expect(reglerFor('line-sideroad-base', 'line', false, false)).toHaveLength(1);
    expect(reglerFor('trakt-gr-line', 'line', false, false)[0].mini(5)).toBe(3);
    expect(reglerFor('trakt-gr-fill', 'fill', false, false)).toEqual([]);
    for (const id of ['trakt-kraftledning-line', 'line-powerline-line', 'line-stonewall-base', 'line-kor-sken', 'line-hitbox', 'trakt-linje-hit']) {
      expect(reglerFor(id, 'line', false, false), id).toEqual([]);
    }
  });
  it('hänsynsytor: svag fyllning, svagare streck, tunnare kant — fornlämning och fara tonas inte', () => {
    expect(reglerFor('trakt-hansyn-fill', 'fill', false, false)[0].mini(0.3)).toBeCloseTo(0.12, 5);
    expect(reglerFor('trakt-hansyn-hatch', 'fill', false, false)[0].mini(1)).toBeCloseTo(MINI_HANSYN_STRECK, 5);
    const kant = reglerFor('trakt-hansyn-line', 'line', false, false);
    expect(kant.map((r) => r.prop).sort()).toEqual(['line-opacity', 'line-width']);
    expect(reglerFor('trakt-raa-fill', 'fill', false, false)).toEqual([]);
    expect(reglerFor('trakt-raa-hatch', 'fill', false, false)).toEqual([]);
    expect(reglerFor('trakt-raa-line', 'line', false, false)).toEqual([]);
  });
  it('skalaTal: tal, zoom-uttryck stopp för stopp, annat uttryck med faktor, zoom inuti ett okänt uttryck lämnas', () => {
    expect(skalaTal(4, 0.5)).toBe(2);
    expect(skalaTal(['interpolate', ['linear'], ['zoom'], 13, 2, 18, 8], 0.5)).toEqual(['interpolate', ['linear'], ['zoom'], 13, 1, 18, 4]);
    expect(skalaTal(['get', 'b'], 0.5)).toEqual(['*', 0.5, ['get', 'b']]);
    const farlig = ['*', 2, ['interpolate', ['linear'], ['zoom'], 1, 1, 2, 2]];
    expect(skalaTal(farlig, 0.5)).toEqual(farlig);
  });
});

describe('MiniStil — lägger på, ser när sidan satt om, och sätter tillbaka exakt', () => {
  const lager = () => [
    { id: 'markers-layer', type: 'symbol', layout: { 'icon-image': 'm', 'icon-size': ZOOM } },
    { id: 'zone-label', type: 'symbol', layout: { 'text-field': ['get', 'namn'] } },
    { id: 'markers-kommentar', type: 'symbol', layout: { 'icon-image': ['concat', 'kommentar-', ['get', 'kommentar']], 'icon-size': 1 }, filter: ['has', 'kommentar'] },
    { id: 'hyttspar-egen-line', type: 'line', paint: { 'line-width': 6 } },
    { id: 'hyttspar-egen-casing', type: 'line', layout: { visibility: 'visible' } },
    { id: 'gps-dot', type: 'circle' },
  ];
  it('ändrar bara det som ska ändras', () => {
    const { k, hitta } = falskKarta(lager());
    const s = new MiniStil();
    expect(s.tillampa(k)).toBeGreaterThan(0);
    expect(hitta('zone-label').layout['text-field']).toBe('');
    expect(hitta('markers-layer').layout['icon-size']).toEqual(skalaUttryck(ZOOM, MINI_IKON_FAKTOR));
    expect(hitta('markers-kommentar').filter).toEqual(['all', ['has', 'kommentar'], ['in', ['get', 'kommentar'], ['literal', ['viktigt', 'viktigtfoto']]]]);
    expect(hitta('hyttspar-egen-line').paint['line-width']).toBe(MINI_SPAR_BREDD);
    expect(hitta('hyttspar-egen-casing').layout.visibility).toBe('none');
    expect(hitta('gps-dot').layout).toEqual({});
  });
  it('en andra körning ändrar ingenting (idempotent)', () => {
    const { k } = falskKarta(lager());
    const s = new MiniStil(); s.tillampa(k);
    expect(s.tillampa(k)).toBe(0);
  });
  it('återställer exakt det sidan hade', () => {
    const ur = lager();
    const { k, l } = falskKarta(ur);
    const fore = JSON.stringify(l);
    const s = new MiniStil(); s.tillampa(k); expect(JSON.stringify(l)).not.toBe(fore);
    s.aterstall(k);
    expect(JSON.stringify(l)).toBe(fore);
  });
  it('sidan sätter om ikonstorleken: vi tar det som nytt original och skalar det, och återställer till SIDANS värde', () => {
    const { k, hitta } = falskKarta(lager());
    const s = new MiniStil(); s.tillampa(k);
    hitta('markers-layer').layout['icon-size'] = 2;   // sidan (körvyn) sätter om
    expect(s.tillampa(k)).toBe(1);
    expect(hitta('markers-layer').layout['icon-size']).toBe(1.6);
    s.aterstall(k);
    expect(hitta('markers-layer').layout['icon-size']).toBe(2);
  });
  it('sidan sätter om texten: den göms igen', () => {
    const { k, hitta } = falskKarta(lager());
    const s = new MiniStil(); s.tillampa(k);
    hitta('zone-label').layout['text-field'] = ['get', 'nytt'];
    s.tillampa(k);
    expect(hitta('zone-label').layout['text-field']).toBe('');
  });
  it('återställning rör inte en egenskap sidan hunnit ändra själv', () => {
    const { k, hitta } = falskKarta(lager());
    const s = new MiniStil(); s.tillampa(k);
    hitta('hyttspar-egen-casing').layout.visibility = 'visible';   // sidan släcker/tänder själv
    s.aterstall(k);
    expect(hitta('hyttspar-egen-casing').layout.visibility).toBe('visible');
  });
  it('ett lager som försvunnit mellan körningarna kraschar inte', () => {
    const { k, l } = falskKarta(lager());
    const s = new MiniStil(); s.tillampa(k);
    l.splice(0, l.length);
    expect(() => s.aterstall(k)).not.toThrow();
  });
});

describe('MiniStil — förarens spårtjocklek (2026-12-01)', () => {
  const spar = () => [
    { id: 'hyttspar-egen-line', type: 'line', paint: { 'line-width': 6 } },
    { id: 'hyttspar-egen-mitt', type: 'line', paint: { 'line-width': 2 } },
    { id: 'hyttspar-egen-casing', type: 'line', layout: { visibility: 'visible' } },
  ];
  it('utan val (standard) är minikartans spår som förut', () => {
    const { k, hitta } = falskKarta(spar());
    new MiniStil(() => null).tillampa(k);
    expect(hitta('hyttspar-egen-line').paint['line-width']).toBe(MINI_SPAR_BREDD);
  });
  it('med val ritas skördarens och skotarens band med var sin tjocklek, tunnare än stora kartan', () => {
    const { k, hitta } = falskKarta(spar());
    new MiniStil(() => ({ skordare: 'tunn', skotare: 'bred' })).tillampa(k);
    const w: any = hitta('hyttspar-egen-line').paint['line-width'];
    expect(w).not.toBe(MINI_SPAR_BREDD);
    expect(JSON.stringify(w)).toContain('"ute"');
    const mitt: any = hitta('hyttspar-egen-mitt').paint['line-width'];
    expect(mitt[4]).toBeGreaterThan((MINI_SPAR_MITT_BREDD as any)[4]);   // skotarens "bred": mittlinjen är bredare än förut
    expect(hitta('hyttspar-egen-casing').layout.visibility).toBe('none');
  });
  it('ändrar föraren valet medan fönstret är öppet läggs den nya bredden på nästa tillämpning — och återställningen ger sidans värde', () => {
    const { k, hitta } = falskKarta(spar());
    let tj: any = null;
    const s = new MiniStil(() => tj);
    s.tillampa(k);
    expect(hitta('hyttspar-egen-line').paint['line-width']).toBe(MINI_SPAR_BREDD);
    tj = { skordare: 'bred', skotare: 'mellan' };
    expect(s.tillampa(k)).toBeGreaterThan(0);
    expect(JSON.stringify(hitta('hyttspar-egen-line').paint['line-width'])).toContain('"ute"');
    expect(s.tillampa(k)).toBe(0);   // idempotent
    s.aterstall(k);
    expect(hitta('hyttspar-egen-line').paint['line-width']).toBe(6);
  });
});
