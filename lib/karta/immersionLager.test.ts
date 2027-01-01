// @vitest-environment jsdom
// Steg 4E: immersion-setupen (källor och lager som körvyn/planeringen behöver, flyttad ur components/planering/PlannerKarna.tsx) mot en låtsaskarta.
import { describe, expect, it, vi } from 'vitest';
import { laggTillImmersionLager } from './immersionLager';
import { KORVY_BAKGRUND } from '../kartBas';
import { BASVAG_SKEN_ID } from '../kartstil';
import { MASKIN_PIL_BILD, MASKIN_PIL_BILD_GRA, MASKIN_PIL_BILD_ORANGE } from '../maskinPil';


function skapaKarta(opts: { terrangKalla?: boolean } = {}) {
  const kallor = new Map<string, any>();
  const lager: any[] = [{ id: 'osm-layer', type: 'raster' }, { id: 'line-mainRoad-base', type: 'line' }, { id: 'line-sideRoad-base', type: 'line' }];
  const bilder = new Set<string>();
  const flytt: Array<[string, string | undefined]> = [];
  if (opts.terrangKalla) kallor.set('terrain-dem', { type: 'raster-dem' });
  kallor.set('lines-source', { type: 'geojson' });
  const map: any = {
    getSource: (id: string) => kallor.get(id),
    addSource: (id: string, s: any) => { if (kallor.has(id)) throw new Error('finns: ' + id); kallor.set(id, s); },
    getLayer: (id: string) => lager.find((l) => l.id === id),
    addLayer: (l: any, fore?: string) => {
      if (lager.some((x) => x.id === l.id)) throw new Error('finns: ' + l.id);
      if (fore) { const i = lager.findIndex((x) => x.id === fore); lager.splice(i < 0 ? lager.length : i, 0, l); } else lager.push(l);
    },
    moveLayer: (id: string, fore?: string) => { flytt.push([id, fore]); },
    getStyle: () => ({ layers: lager }),
    hasImage: (n: string) => bilder.has(n),
    addImage: (n: string) => { bilder.add(n); },
  };
  return { map, kallor, lager, flytt, bilder };
}
const ids = (l: any[]) => l.map((x) => x.id);

describe('laggTillImmersionLager', () => {
  it('lägger till alla källor och lager körvyn behöver', () => {
    const { map, kallor, lager } = skapaKarta({ terrangKalla: true });
    laggTillImmersionLager(map);
    for (const k of ['lm-skuggning-source', 'sks-markfuktighet-source', 'gps-cone-source', 'gps-radie-source', 'larm-ring-source', 'maskin-source', 'hyttspar-hist-source', 'hyttspar-egen-source', 'hyttspar-andras-source', 'planspar-skordare-source', 'planspar-skotare-source']) expect(kallor.has(k), k).toBe(true);
    for (const l of ['lm-skuggning-layer', 'sks-markfuktighet-layer', 'gps-cone-fill', 'gps-radie-line', 'larm-linje-kant', 'larm-linje', 'larm-ring', 'maskin-halo', 'maskin-ring', 'maskin-symbol', 'bg-korvy', 'hillshade-korvy',
      'hyttspar-hist-casing', 'hyttspar-hist-line', 'hyttspar-egen-casing', 'hyttspar-egen-line', 'hyttspar-andras-casing', 'hyttspar-andras-line',
      'planspar-skordare-casing', 'planspar-skordare-line', 'planspar-skotare-casing', 'planspar-skotare-line',
      'planspar-skordare-mitt', 'hyttspar-egen-mitt', 'hyttspar-hist-mitt', 'hyttspar-andras-mitt']) expect(ids(lager), l).toContain(l);
  });

  it('är idempotent: ett andra anrop lägger inte till något och kastar inte', () => {
    const { map, kallor, lager } = skapaKarta({ terrangKalla: true });
    laggTillImmersionLager(map);
    const antalL = lager.length, antalK = kallor.size;
    expect(() => laggTillImmersionLager(map)).not.toThrow();
    expect(lager.length).toBe(antalL);
    expect(kallor.size).toBe(antalK);
  });

  it('alla körvylager startar dolda (visibility none) utom ringar/linjer som styrs av larm och fällning', () => {
    const { map, lager } = skapaKarta({ terrangKalla: true });
    laggTillImmersionLager(map);
    for (const id of ['lm-skuggning-layer', 'sks-markfuktighet-layer', 'maskin-halo', 'maskin-ring', 'maskin-symbol', 'bg-korvy', 'hillshade-korvy', 'hyttspar-egen-line', 'hyttspar-hist-line', 'hyttspar-andras-line', 'planspar-skordare-line', 'planspar-skotare-line']) {
      expect(lager.find((l) => l.id === id).layout?.visibility, id).toBe('none');
    }
  });

  it('körvyns bakgrund har den dämpade skogstonen, historikens spår-lager ligger före egen-lagren', () => {
    const { map, lager } = skapaKarta({ terrangKalla: true });
    laggTillImmersionLager(map);
    expect(lager.find((l) => l.id === 'bg-korvy').paint['background-color']).toBe(KORVY_BAKGRUND);
    const i = ids(lager);
    expect(i.indexOf('hyttspar-hist-line')).toBeLessThan(i.indexOf('hyttspar-egen-line'));
  });

  it('hillshade-korvy läggs bara när terräng-källan finns', () => {
    const utan = skapaKarta();
    laggTillImmersionLager(utan.map);
    expect(ids(utan.lager)).not.toContain('hillshade-korvy');
    const med = skapaKarta({ terrangKalla: true });
    laggTillImmersionLager(med.map);
    expect(ids(med.lager)).toContain('hillshade-korvy');
  });

  it('mittlinjerna läggs bara för källor som finns', () => {
    const { map, lager } = skapaKarta();
    laggTillImmersionLager(map);
    expect(ids(lager).filter((i) => i.endsWith('-mitt')).sort()).toEqual(['hyttspar-andras-mitt', 'hyttspar-egen-mitt', 'hyttspar-hist-mitt', 'planspar-skordare-mitt']);
  });

  it('basvägens sken läggs under det första väglagret, bakgrunden flyttas under allt, rasterlagren ovanför osm-layer', () => {
    const { map, lager, flytt } = skapaKarta({ terrangKalla: true });
    laggTillImmersionLager(map);
    const i = ids(lager);
    expect(i.indexOf(BASVAG_SKEN_ID), 'skenet ligger precis före det första väglagret').toBe(i.indexOf('line-mainRoad-base') - 1);
    expect(flytt.some(([id, fore]) => id === 'lm-skuggning-layer' && fore === 'osm-layer')).toBe(true);
    expect(flytt.some(([id, fore]) => id === 'sks-markfuktighet-layer' && fore === 'osm-layer')).toBe(true);
    expect(flytt.some(([id, fore]) => id === 'hillshade-korvy' && fore === 'osm-layer')).toBe(true);
    expect(flytt.some(([id]) => id === 'bg-korvy')).toBe(true);
  });

  it('maskinpilens tre bilder begärs en gång vardera, och inga alls när de redan finns', () => {
    const skapade: string[] = [];
    const Orig = (globalThis as any).Image;
    (globalThis as any).Image = class { set src(v: string) { skapade.push(v); } onload: any; onerror: any; };
    try {
      const { map } = skapaKarta();
      laggTillImmersionLager(map);
      expect(skapade).toHaveLength(3);
      for (const s of skapade) expect(s.startsWith('data:image/svg+xml;utf8,')).toBe(true);
      const { map: m2, bilder } = skapaKarta();
      for (const n of [MASKIN_PIL_BILD, MASKIN_PIL_BILD_ORANGE, MASKIN_PIL_BILD_GRA]) bilder.add(n);
      skapade.length = 0;
      laggTillImmersionLager(m2);
      expect(skapade).toHaveLength(0);
    } finally { (globalThis as any).Image = Orig; }
  });

  it('ett fel i en addLayer fäller inte resten (loggas)', () => {
    const { map, lager } = skapaKarta({ terrangKalla: true });
    const orig = map.addLayer;
    map.addLayer = (l: any, f?: string) => { if (l.id === 'gps-cone-fill') throw new Error('x'); return orig(l, f); };
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => laggTillImmersionLager(map)).not.toThrow();
    expect(ids(lager)).toContain('maskin-symbol');
    expect(err).toHaveBeenCalled();
    err.mockRestore();
  });
});
