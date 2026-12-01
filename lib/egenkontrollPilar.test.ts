// PLANERARENS PILAR I EGENKONTROLLENS RUNDVY (2026-12-01).
//
// Felet: `kontextFeature` känner bara de två gamla pilsorterna (`fellingdirection`, `drivedirection`) och returnerade null för
// `fellingtree` och `koruppbacka` — TYST. Prod 2026-12-01: Bondeskog AU 2026, den trakt Martin tittade på i previewn, har SEX
// kör-upp-pilar som aldrig ritades, och fyra av dem bär skälet "blött".
//
// Facit är prod-datan (fixtur, bara SELECT). Testerna håller tre saker: att pilarna hittas, att stilen är planeringsvyns
// (ingen egen bredd, färg eller bild här) och att en pil utan koordinater hoppas över i stället för att placeras på gissad plats.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PIL_BILDER, PIL_KORUPP_KALLA, PIL_TRAD_KALLA, pilKallor, pilLager, pilLagerIdn, pilarUr } from './egenkontrollPilar';
import { TRAD_BILD, TRAD_BILD_VALD, TRAD_KALLA, TRAD_LAGER, tradLager } from './fallTrad';
import {
  KORUPP_KALLA, KORUPP_ORD_LAGER, KORUPP_SPETS_BILD, KORUPP_SPETS_LAGER, KORUPP_TRAFF_LAGER, korUppLager,
} from './korUpp';

const FIX = JSON.parse(readFileSync('lib/__fixtures__/egenkontroll_pilar_bondeskog_2026-12-01.json', 'utf8'));
const BONDESKOG: unknown[] = FIX.koruppbacka_bondeskog;
const ARVIDSTORP: unknown[] = FIX.fellingtree_arvidstorp;

// Kontextens origo-omräkning i rundvyn: x/y → lat/lon. Här en rak förskjutning — testerna mäter att den ANVÄNDS, inte matematiken.
const svg = (x: number, y: number) => ({ lat: 56.2 + y / 111320, lon: 15.3 + x / 60000 });

describe('pilarna hittas i markeringarna', () => {
  it('Bondeskogs sex kör-upp-pilar ritas — de föll tidigare bort tyst', () => {
    const p = pilarUr(BONDESKOG, svg);
    expect(p.korUpp).toHaveLength(6);
    expect(p.trad).toHaveLength(0);
    // Skälet följer med: fyra "blött" och två utan skäl (planerarens egna val i prod).
    expect(p.korUpp.filter((k) => k.skal === 'blott')).toHaveLength(4);
    expect(p.korUpp.filter((k) => k.skal === 'inget')).toHaveLength(2);
    // Vägen pilen utgår från följer med på den som har en (prod: en av sex).
    expect(p.korUpp.filter((k) => k.vagId !== null)).toHaveLength(1);
  });

  it('Arvidstorps två fällträd placeras, med sin vinkel', () => {
    const p = pilarUr(ARVIDSTORP, svg);
    expect(p.trad).toHaveLength(2);
    expect(p.trad.every((t) => t.vinkel === 135)).toBe(true);
    // Prod har BÅDE lng/lat och x/y på dem: lng/lat gäller (tradPosUr), så origot behöver inte stämma för dem.
    expect(p.trad[0].stubbe.lat).toBeCloseTo(56.288132, 6);
    expect(p.trad[0].stubbe.lon).toBeCloseTo(15.361832, 6);
  });

  it('ett fällträd med BARA x/y placeras ur origot (samma beslut som resten av kontexten)', () => {
    const p = pilarUr([{ id: 7, isArrow: true, arrowType: 'fellingtree', x: 60000, y: 111320, angle: 90 }], svg);
    expect(p.trad).toHaveLength(1);
    expect(p.trad[0].stubbe).toEqual({ lat: 57.2, lon: 16.3 });
  });

  it('en pil som inte går att placera hoppas över — aldrig en gissad plats', () => {
    const p = pilarUr([
      { id: 1, isArrow: true, arrowType: 'fellingtree' },                                   // varken lng/lat eller x/y
      { id: 2, isArrow: true, arrowType: 'koruppbacka', lng: 15.3, lat: 56.2 },              // bara ena änden
      { id: 3, isArrow: true, arrowType: 'koruppbacka', x: 10, y: 10, lng2: 15.3, lat2: 56.2 }, // kör-upp har aldrig x/y
      null, 'inte ett objekt', 7,
    ] as unknown[], svg);
    expect(p.trad).toHaveLength(0);
    expect(p.korUpp).toHaveLength(0);
  });

  it('de gamla pilsorterna rörs inte här — de ritas som förut av kontexten (PIL_STIL)', () => {
    const p = pilarUr([
      { id: 1, isArrow: true, arrowType: 'fellingdirection', lng: 15.3, lat: 56.2, angle: 10 },
      { id: 2, isArrow: true, arrowType: 'drivedirection', lng: 15.3, lat: 56.2, angle: 10 },
      { id: 3, isArrow: true, arrowType: 'nagot-nytt', lng: 15.3, lat: 56.2 },
    ], svg);
    expect(p.trad).toHaveLength(0);
    expect(p.korUpp).toHaveLength(0);
  });
});

describe('källorna är planeringsvyns egna', () => {
  it('kör-upp: linje, två spetsar och — bara med skäl — ordet', () => {
    const k = pilKallor(pilarUr(BONDESKOG, svg));
    const slag = (s: string) => k.korUpp.features.filter((f: any) => f.properties.slag === s);
    expect(slag('linje')).toHaveLength(6);
    expect(slag('spets')).toHaveLength(12);          // en i varje ände: det är en DUBBELpil
    expect(slag('ord').map((f: any) => f.properties.text)).toEqual(['Blött', 'Blött', 'Blött', 'Blött']);
  });

  it('...och full styrka: besiktaren ser alla pilar, inte bara de nära maskinen', () => {
    const k = pilKallor(pilarUr(BONDESKOG, svg));
    // `nar` tonar ned en pil längre bort i HYTTEN (lib/narStyrka). I egenkontrollen finns ingen maskin att mäta från.
    expect(k.korUpp.features.every((f: any) => f.properties.nar === 1)).toBe(true);
  });

  it('fällträdet: en punkt per träd, med vinkeln, aldrig valt och aldrig ett förslag', () => {
    const k = pilKallor(pilarUr(ARVIDSTORP, svg));
    expect(k.trad.features).toHaveLength(2);
    expect(k.trad.features.every((f: any) => f.properties.vald === false && f.properties.forslag === false)).toBe(true);
    expect(k.trad.features[0].properties.rotation).toBe(135);
    expect(k.trad.features[0].geometry.coordinates).toEqual([15.361832, 56.288132]);
  });
});

describe('lagren och bilderna är de delade', () => {
  it('pilLager = planeringsvyns lager, utom den osynliga träffytan (kontexten går inte att trycka på)', () => {
    const utan = korUppLager().filter((l) => l.id !== KORUPP_TRAFF_LAGER);
    expect(pilLager()).toEqual([...utan, ...tradLager()]);
    expect(pilLagerIdn()).not.toContain(KORUPP_TRAFF_LAGER);
    expect(pilLagerIdn()).toContain(TRAD_LAGER);
    expect(pilLagerIdn()).toContain(KORUPP_ORD_LAGER);
    expect(pilLagerIdn()).toContain(KORUPP_SPETS_LAGER);
  });

  it('...och källornas id är de delade (ingen egen rymd att glömma uppdatera)', () => {
    expect(PIL_TRAD_KALLA).toBe(TRAD_KALLA);
    expect(PIL_KORUPP_KALLA).toBe(KORUPP_KALLA);
    for (const l of pilLager()) expect([TRAD_KALLA, KORUPP_KALLA]).toContain(l.source);
  });

  it('bilderna lagren pekar på finns i listan — ett lager utan sin bild ritar ingenting', () => {
    expect(PIL_BILDER.map((b) => b.namn)).toEqual([TRAD_BILD, TRAD_BILD_VALD, KORUPP_SPETS_BILD]);
    const bilder = new Set(PIL_BILDER.map((b) => b.namn));
    for (const l of pilLager()) {
      const ikon = (l.layout as any)?.['icon-image'];
      if (typeof ikon === 'string') expect(bilder.has(ikon), `${l.id} pekar på bilden ${ikon}`).toBe(true);
    }
    expect(PIL_BILDER.every((b) => b.pixelRatio === 2)).toBe(true);
  });
});

describe('KÄLLVAKTER: inkopplingen i rundvyn (körs varken i jsdom eller i en pixelmätning)', () => {
  const KARTA = readFileSync('app/egenkontroll/RundKarta.tsx', 'utf8');

  it('pilarna byggs ur kontextmarkeringarna med origots omräkning', () => {
    expect(KARTA).toContain('const p = pilKallor(pilarUr(kontext.map((m) => m?.data), svg));');
    expect(KARTA).toContain('const svg = (x: number, y: number) => { const [lon, lat] = svgTillGeoJson(x, y, origo); return { lat, lon }; };');
    // Utan origo ritas ingenting — samma regel som kontexten (en markering på gissad plats är värre än ingen).
    expect(KARTA).toContain("if (!origo) return { trad: TOM, korUpp: TOM };");
  });

  it('lagren läggs FÖRE kontrollpunkternas nummer, och bilderna före datan', () => {
    expect(KARTA).toContain("for (const spec of pilLager()) laggTillLager(map, spec, 'ek-p-nummer');");
    const bild = KARTA.indexOf('for (const b of PIL_BILDER)');
    const lager = KARTA.indexOf('for (const spec of pilLager())');
    expect(bild).toBeGreaterThan(0);
    expect(bild, 'bilderna registreras efter lagren — lagret ritar då ingen symbol').toBeLessThan(lager);
  });

  it('källorna uppdateras när markeringarna ändras (annars står pilarna kvar som de var vid mount)', () => {
    expect(KARTA).toContain('map.getSource(PIL_KORUPP_KALLA)?.setData(pilGeo.korUpp);');
    expect(KARTA).toContain('map.getSource(PIL_TRAD_KALLA)?.setData(pilGeo.trad);');
    expect(KARTA).toMatch(/\}, \[punktGeo, nummerGeo, kontextGeo, pilGeo,/);
  });

  it('ingen egen stil i rundvyn: färg, bredd och bild kommer ur lib/fallTrad och lib/korUpp', () => {
    const PILAR = readFileSync('lib/egenkontrollPilar.ts', 'utf8');
    for (const forbjudet of ['line-color', 'line-width', 'icon-size', 'text-size', '#']) {
      expect(PILAR, `egenkontrollPilar sätter ${forbjudet} själv`).not.toContain(forbjudet);
    }
  });
});
