// @vitest-environment jsdom
// GOLDEN för kartans init (uppdelningen, steg 2B-4). `__fixtures__/kartaGrund_golden.json` spelades in ur ORIGINALKODEN (page.tsx ur git före flytten, körd ordagrant) och
// innehåller: kartans stil per kartlager (källor, baslager, initial synlighet), ALLA anrop mot kartan när grunden läggs (källor, lager i ordning med före-id, bilder, synlighet),
// vad minikartans stilregler gör med lagren, och kartans skapande (alternativ, kamera, terräng, kontroller). Flytten får inte ändra en byte.
// Init är samma i planeringsvyn, körvyn och minikartan (lägena växlar sedan lagrens synlighet/data via egna effekter — täcks av steg 2B-3:s golden för markeringarna).
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createRoot } from 'react-dom/client';
import { act, createElement } from 'react';
import { laggTillKartaGrund } from './kartaGrund';
import { byggKartaStil } from './kartaStil';
import { KARTBAS_STATE_KALLA } from '../testStod/kartBasKalla';
import { korGrund, miniAvLager } from './kartaGrund.indata';
import { MiniStil } from '../minikarta/miniStil';

vi.mock('../marker-icons', async (orig) => ({ ...(await orig<any>()), loadMarkerImageForMaplibre: async () => ({ width: 64, height: 64, data: new Uint8Array(4) }) }));
const SKAPANDE: any[] = []; const KARTOR: any[] = [];
vi.mock('maplibre-gl', () => {
  class FakeMap {
    handlers: Record<string, Function[]> = {}; opts: any;
    constructor(o: any) { this.opts = o; KARTOR.push(this); SKAPANDE.push(['new Map', JSON.parse(JSON.stringify({ ...o, container: '[div]' }))]); }
    on(ev: string, fn: Function) { (this.handlers[ev] ??= []).push(fn); SKAPANDE.push(['on', ev]); return this; }
    addSource(...a: any[]) { SKAPANDE.push(['addSource', ...JSON.parse(JSON.stringify(a))]); }
    setTerrain(...a: any[]) { SKAPANDE.push(['setTerrain', ...JSON.parse(JSON.stringify(a))]); }
    getCanvas() { return { width: 800, height: 600, addEventListener() {}, removeEventListener() {} }; }
    resize() { SKAPANDE.push(['resize']); }
    remove() { SKAPANDE.push(['remove']); }
    addControl() { SKAPANDE.push(['addControl']); }
  }
  return { Map: FakeMap, config: {}, default: { Map: FakeMap, config: {} } };
});
vi.mock('@/lib/fart/kartForstaBild', () => ({ mataForstaKartbild: (o: any) => { SKAPANDE.push(['mataForstaKartbild', { vy: o.vy }]); return () => {}; } }));
vi.mock('maplibre-gl/dist/maplibre-gl.css', () => ({}));

const G = JSON.parse(readFileSync(path.join(process.cwd(), 'lib/karta/__fixtures__/kartaGrund_golden.json'), 'utf8'));
const json = (v: any) => JSON.parse(JSON.stringify(v));
const lika = (a: any, b: any) => { expect(JSON.stringify(json(a))).toBe(JSON.stringify(b)); };

describe('kartans stil: exakt som originalet, per kartlager', () => {
  for (const mt of Object.keys(G.stil)) it(mt, () => lika(byggKartaStil(mt), G.stil[mt]));
  it('bara det valda baslagret är synligt', () => {
    for (const mt of ['satellite', 'osm', 'terrain', 'lantmateriet']) {
      const synliga = byggKartaStil(mt).layers.filter((l: any) => l.layout?.visibility === 'visible').map((l: any) => l.id);
      expect(synliga).toHaveLength(1);
    }
  });
});

describe('kartans grund: alla anrop mot kartan är desamma och i samma ordning', () => {
  for (const mt of Object.keys(G.grund)) {
    it(`${mt}: källor, lager (ordning och före-id), bilder och synlighet`, async () => {
      const logg = await korGrund(laggTillKartaGrund, mt);
      expect(logg.length).toBe(G.grund[mt].length);
      lika(logg, G.grund[mt]);
    });
    it(`${mt}: minikartans stilregler ger samma lager`, async () => {
      const logg = await korGrund(laggTillKartaGrund, mt);
      lika(miniAvLager(logg, byggKartaStil(mt).layers, MiniStil), G.mini[mt]);
    });
  }
  it('lagerordningen (id i den ordning de läggs) är identisk', async () => {
    const ids = (l: any[]) => l.filter((x) => x[0] === 'addLayer').map((x) => x[1].id);
    expect(ids(await korGrund(laggTillKartaGrund, 'satellite'))).toEqual(ids(G.grund.satellite));
  });
});

describe('kartans skapande (components/MapLibreMap, orörd): alternativ, kamera, terräng och kontroller', () => {
  it('samma anrop som originalet', async () => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    (globalThis as any).fetch = async () => ({ ok: false, json: async () => null });
    SKAPANDE.length = 0; KARTOR.length = 0;
    const { default: MapLibreMap } = await import('../../components/MapLibreMap');
    const el = document.createElement('div'); document.body.appendChild(el);
    const root = createRoot(el);
    await act(async () => { root.render(createElement(MapLibreMap, { onMapReady: () => SKAPANDE.push(['onMapReady']), initialCenter: [14.47, 56.3], initialZoom: 16, initialPitch: 45, initialBearing: 0, mapStyle: byggKartaStil('satellite') as any })); });
    await act(async () => { for (const f of KARTOR[0].handlers.load ?? []) f(); await new Promise((r) => setTimeout(r, 50)); });
    lika(SKAPANDE, G.skapande);
    expect(SKAPANDE.find((x) => x[0] === 'new Map')![1]).toMatchObject({ maxPitch: 60, minZoom: 8, maxZoom: 18, attributionControl: false, fadeDuration: 0, pitch: 45 });
  });
});

describe('källvakter: sidan har inga egna kopior', () => {
  const page = readFileSync(path.join(process.cwd(), 'components/planering/PlannerKarna.tsx'), 'utf8');
  it('sidan anropar grunden och stilen i lib/karta', () => {
    expect(page).toContain('laggTillKartaGrund(map, mapType);');
    expect(page + '\n' + KARTBAS_STATE_KALLA).toContain('useRef(byggKartaStil(mapType))');
    expect(page).not.toContain("map.addSource('lines-source'");
    expect(page).not.toContain("'https://tile.openstreetmap.org/{z}/{x}/{y}.png'");
  });
  it('kartinstansen, lagerordningen och ritlägesspärren sätts fortfarande av sidan före grunden (ordningen är en del av beteendet)', () => {
    const a = page.indexOf('const handleMapReady = useCallback((map: any) => {');
    const kropp = page.slice(a, page.indexOf('}, []); // eslint-disable-line', a));
    const i = (s: string) => kropp.indexOf(s);
    expect(i('mapInstanceRef.current = map;')).toBeGreaterThan(-1);
    expect(i('mapInstanceRef.current = map;')).toBeLessThan(i('installeraLagerOrdning(map);'));
    expect(i('installeraLagerOrdning(map);')).toBeLessThan(i('installeraRitlageSparr('));
    expect(i('installeraRitlageSparr(')).toBeLessThan(i('laggTillKartaGrund(map, mapType);'));
    expect(i('laggTillKartaGrund(map, mapType);')).toBeLessThan(i('setMapLibreReady(true);'));
  });
});
