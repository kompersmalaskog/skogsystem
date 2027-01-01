// GOLDEN för markeringarnas kartlager (uppdelningen, steg 2B-3). `__fixtures__/markorLager_golden.json` spelades in ur ORIGINALKODEN (page.tsx ur git, före flytten,
// körd ordagrant) på Brokamåla 1:5 V-H -26 i planeringsvyn, körvyn (Giant, skördare och skotare) och minikartan. Flytten får inte ändra en enda byte av det som skickas till kartan.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { byggMarkorFeatures, markersLayerSpec, markersPrickSpec, markersHitSpec, markersKorvyLabelSpec } from './markorLager';
import { scenarier } from './markorLager.indata';
import { MiniStil } from '../minikarta/miniStil';
import { svgTillLatLon } from './markorLager.indata';
import { KART_SYNK_KALLA } from '../testStod/kartSynkKalla';

const G = JSON.parse(readFileSync(path.join(process.cwd(), 'lib/karta/__fixtures__/markorLager_golden.json'), 'utf8'));
const json = (v: any) => JSON.parse(JSON.stringify(v));

describe('markeringarnas källa (markers-source): exakt samma features som originalet', () => {
  for (const s of scenarier()) {
    it(s.namn, () => {
      const i = s.indata;
      const features = i.objektSaknarPosition ? [] : byggMarkorFeatures({
        markers: i.markers, korvyActive: i.korvyActive, overlays: i.overlays, korvyPos: i.korvyActive ? i.gps.pos() : null, svgToLatLon: svgTillLatLon(i.mapCenter, i.scale),
        vagSpokeSymboler: i.vagSpokeSymboler, viktigtNycklar: i.viktigtNycklar, kommentarNycklar: i.kommentarNycklar, klaraSymboler: i.klaraSymboler, dampaPa: i.dampaPa,
      });
      expect(json({ type: 'FeatureCollection', features })).toEqual(G.kallor[s.namn][0]);
      expect(JSON.stringify({ type: 'FeatureCollection', features })).toBe(JSON.stringify(G.kallor[s.namn][0]));   // också egenskapernas ordning
    });
  }
});

describe('lagrens specar: exakt som originalet', () => {
  const spec: Record<string, any> = { 'markers-layer': markersLayerSpec(), 'markers-prick': markersPrickSpec(), 'markers-hit': markersHitSpec(), 'markers-korvy-label': markersKorvyLabelSpec() };
  for (const id of Object.keys(G.lager)) it(id, () => expect(JSON.stringify(spec[id])).toBe(JSON.stringify(G.lager[id])));
  it('inga andra lager än de fyra', () => expect(Object.keys(spec).sort()).toEqual(Object.keys(G.lager).sort()));
  it('minikartan: samma stilregler ger samma lager (ikoner, träffyta, text, prickar)', () => {
    const l = Object.values(spec).map((x) => ({ layout: {}, paint: {}, filter: undefined as any, ...json(x) }));
    const h = (id: string) => l.find((x) => x.id === id)!;
    new MiniStil().tillampa({
      lagerIds: () => l.map((x) => x.id), typ: (id) => h(id)?.type ?? null,
      las: (id, s, p) => (s === 'filter' ? h(id).filter : (h(id) as any)[s][p]),
      satt: (id, s, p, v) => { if (s === 'filter') h(id).filter = v ?? undefined; else if (v === undefined) delete (h(id) as any)[s][p]; else (h(id) as any)[s][p] = v; },
    });
    expect(Object.fromEntries(l.map((x) => [x.id, json(x)]))).toEqual(G.miniLager);
  });
});

describe('källvakter: sidan har inga egna kopior', () => {
  const page = readFileSync(path.join(process.cwd(), 'components/planering/PlannerKarna.tsx'), 'utf8') + '\n' + KART_SYNK_KALLA;   // markers-source skrivs sedan 4F-4 av useKartSynk
  const grund = readFileSync(path.join(process.cwd(), 'lib/karta/kartaGrund.ts'), 'utf8');   // lagren läggs sedan steg 2B-4 av kartaGrund
  it('lagerspecarna och feature-bygget kommer ur lib/karta/markorLager', () => {
    expect(grund).toContain("map.addLayer(markersLayerSpec())");
    expect(grund).toContain("map.addLayer(markersPrickSpec())");
    expect(grund).toContain("map.addLayer(markersHitSpec())");
    expect(grund).toContain("map.addLayer(markersKorvyLabelSpec())");
    expect(page).toContain('byggMarkorFeatures({');
    expect(page).toContain('markers, korvyActive, overlays, korvyPos: korvyActive ? gps.pos() : null, svgToLatLon,');   // maskinens position från positionsbutiken, bara i körvyn
    expect(page + grund).not.toMatch(/id: 'markers-(layer|prick|hit|korvy-label)'/);
    expect(page).not.toMatch(/function haversineM\(/);
  });
  it('markeringarnas källa läser inget om vald/markerad symbol (urvalet ritas av egna lager)', () => {
    const sync = page.slice(page.indexOf('const syncMarkersToMapLibre = () => {'), page.indexOf('// Synka vid dataändringar och proximity-tick'));
    expect(sync).not.toMatch(/selectedSymbol|markerMenuOpen|framhav|valdMarker/i);
  });
});
