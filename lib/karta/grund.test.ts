// @vitest-environment jsdom
// Pinnar det som flyttades ur components/planering/PlannerKarna.tsx i uppdelningens steg 2A: samma värden, samma beteende som före flytten.
// Förväntningarna är hämtade ur koden FÖRE flytten (origin/maskinvyn-egen-sida), inte ur de nya filerna.
import { describe, expect, it, vi } from 'vitest';
import { ZONE_LAGER, arZonYta } from './zonLager';
import { openExternal } from './extern';
import { FALLNINGSRADIE_M, KORVY_CARD_HYST_M, KORVY_FARO_TYPER, KORVY_DOT_PAD_FRAC, KORVY_HANSYN_FYLLNING, KORVY_HANSYN_STRECK, PLAN_HANSYN_FYLLNING, KORVY_HANSYN_KANT, PLAN_HANSYN_KANT, KORVY_OVERSIKT_ZOOM, korvyProximityZoom, TESTBANNER_HOJD_PX } from './korvyKonstanter';
import { markerInnehallHash, isIOSStandalonePWA } from './hjalpare';
import { HYTTSPAR_MAX_GAP_MS, HYTTSPAR_MAX_RESUME_M, rdpThin } from './hyttsparGallring';
import { POLYGON_LINE_TYPES, MERGE_ANDPUNKT_M } from './linjer';
import { vinnandeKategoriForKarta } from './klickKarta';
import { HOGAR_FRAN_ZOOM, BLOTT_ORD_FRAN_ZOOM, laggTillHogPrickar } from './hogLager';
import { harXY } from './typer';
import { narhetsZoom } from '../korvyZoom';

describe('konstanterna har samma värden som före flytten', () => {
  it('körvyns konstanter', () => {
    expect([FALLNINGSRADIE_M, KORVY_CARD_HYST_M, KORVY_DOT_PAD_FRAC, KORVY_HANSYN_FYLLNING, KORVY_HANSYN_STRECK, PLAN_HANSYN_FYLLNING, KORVY_HANSYN_KANT, PLAN_HANSYN_KANT, KORVY_OVERSIKT_ZOOM, TESTBANNER_HOJD_PX])
      .toEqual([40, 10, 0.4, 0.06, 0.5, 0.18, 2.5, 1.5, 14.5, 36]);
    expect([HYTTSPAR_MAX_GAP_MS, HYTTSPAR_MAX_RESUME_M, MERGE_ANDPUNKT_M, HOGAR_FRAN_ZOOM, BLOTT_ORD_FRAN_ZOOM]).toEqual([1_200_000, 1500, 18, 15, 16]);
    expect([...POLYGON_LINE_TYPES]).toEqual(['boundary', 'nature']);
    expect([...KORVY_FARO_TYPER].sort()).toEqual(['groundcable', 'powerline', 'steep', 'warning']);
  });
  it('zonlagren och närhets-zoomen', () => {
    expect(ZONE_LAGER()).toEqual(['zone-fill', 'zone-hatch-natur', 'zone-hatch-fara', 'zone-hatch-kultur', 'zone-outline-casing', 'zone-outline']);
    expect(arZonYta('zone-fill')).toBe(true); expect(arZonYta('zone-hatch-fara')).toBe(true); expect(arZonYta('zone-outline')).toBe(false);
    for (const d of [null, 0, 20, 40, 55, 70, 100, 150]) for (const g of [16, 17.5, 18.2]) expect(korvyProximityZoom(d, g), `${d}/${g}`).toBe(narhetsZoom(d, g, 40));
  });
});

describe('rena funktioner ger samma svar som före flytten', () => {
  it('markerInnehallHash (djb2 → base36)', () => {
    const h = (type?: string, comment?: string) => markerInnehallHash({ type, comment });
    expect([h(), h('a', 'b'), h('warning', 'Kör inte här'), h('highstump'), h('x', 'åäö')]).toEqual(['3t41', '3773dw', '3hpgxk', '2qlfp6', '4nekuw']);
  });
  it('rdpThin gallrar ett körspår till samma punkter', () => {
    const pts = Array.from({ length: 30 }, (_, i) => ({ lat: 56.3 + i * 0.00004 + Math.sin(i / 3) * 0.0003, lng: 14.47 + i * 0.00006 + Math.cos(i / 4) * 0.0002, tid: `t${i}` }));
    expect(rdpThin(pts, 3).map((p) => p.tid)).toEqual(['t0', 't6', 't11', 't13', 't14', 't23', 't24', 't26', 't29']);
    expect(rdpThin(pts, 25).map((p) => p.tid)).toEqual(['t0', 't6', 't14', 't29']);
    expect(rdpThin(pts.slice(0, 2), 3)).toHaveLength(2);
  });
  it('harXY', () => {
    expect(harXY({ id: 1, x: 0, y: 0 })).toBe(true); expect(harXY({ id: 1, x: 1 })).toBe(false); expect(harXY({ id: 1, path: [] })).toBe(false);
  });
  it('openExternal öppnar en ny flik utan opener — och inget alls för en tom adress', () => {
    const open = vi.fn(); vi.stubGlobal('open', open);
    openExternal('https://skogsstyrelsen.se'); openExternal('');
    expect(open).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenCalledWith('https://skogsstyrelsen.se', '_blank', 'noopener,noreferrer');
    vi.unstubAllGlobals();
  });
  it('isIOSStandalonePWA: bara iOS + installerad app', () => {
    const med = (ua: string, standalone: boolean, platform = 'Linux', touch = 0) => {
      vi.stubGlobal('navigator', { userAgent: ua, platform, maxTouchPoints: touch, standalone });
      vi.stubGlobal('matchMedia', () => ({ matches: false }));
      const r = isIOSStandalonePWA(); vi.unstubAllGlobals(); return r;
    };
    expect(med('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)', true)).toBe(true);
    expect(med('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)', false)).toBe(false);
    expect(med('Mozilla/5.0 (Windows NT 10.0)', true)).toBe(false);
    expect(med('Mozilla/5.0 (Macintosh)', true, 'MacIntel', 5)).toBe(true);   // iPad i skrivbordsläge
  });
});

describe('kartlager och klick', () => {
  it('laggTillHogPrickar lägger samma källor och lager i samma ordning, och två gånger ger inga dubbletter', () => {
    const kallor = new Set<string>(); const lager: { id: string; type: string; minzoom?: number }[] = []; const loggade: string[] = [];
    const map: any = {
      getSource: (id: string) => (kallor.has(id) ? {} : undefined), addSource: (id: string) => { kallor.add(id); loggade.push('källa ' + id); },
      getLayer: (id: string) => lager.find((l) => l.id === id), addLayer: (l: any) => { lager.push(l); loggade.push('lager ' + l.id); },
      hasImage: (id: string) => loggade.includes('bild ' + id), addImage: (id: string) => { loggade.push('bild ' + id); },
    };
    laggTillHogPrickar(map);
    const forsta = [...loggade];
    expect(forsta.filter((x) => x.startsWith('källa'))).toEqual(['källa skotar-hogar-vald-source', 'källa skotar-hogomrade-source', 'källa skotar-hogar-source']);
    expect(lager.map((l) => `${l.id}:${l.type}`)).toEqual(['drawing-hogomrade-fill:fill', 'drawing-hogomrade-kant:line', 'drawing-hogomrade-line:line', 'drawing-hogomrade-punkt:circle', 'skotar-hogar-dots:circle', 'skotar-hogar-halv:symbol', 'skotar-hogar-vald:circle']);
    expect(lager.find((l) => l.id === 'skotar-hogar-dots')!.minzoom).toBe(15);
    expect(lager.find((l) => l.id === 'skotar-hogar-halv')!.minzoom).toBe(15);
    laggTillHogPrickar(map);
    expect(loggade).toEqual(forsta);
  });
  it('vinnandeKategoriForKarta: ingen karta eller inga klicklager ger null — och frågar bara lager som finns', () => {
    expect(vinnandeKategoriForKarta(null, { x: 1, y: 1 })).toBeNull();
    const fraga = vi.fn(() => []);
    expect(vinnandeKategoriForKarta({ getLayer: () => undefined, queryRenderedFeatures: fraga }, { x: 1, y: 1 })).toBeNull();
    expect(fraga).not.toHaveBeenCalled();
    const map: any = { getLayer: (id: string) => (id === 'markers-hit' ? {} : undefined), queryRenderedFeatures: vi.fn(() => []), project: () => ({ x: 0, y: 0 }) };
    vinnandeKategoriForKarta(map, { x: 5, y: 6 });
    expect(map.queryRenderedFeatures).toHaveBeenCalledWith({ x: 5, y: 6 }, { layers: ['markers-hit'] });
  });
});
