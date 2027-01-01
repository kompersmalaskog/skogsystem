// Källvakter för useKartBas (steg 4N-1 del 1): inkopplingen i sidan, att det flyttade inte ligger kvar där, och BEVISET att ingen annan
// effekt som kör mellan useKartBasSynk-effekternas gamla och nya plats skriver det de skriver.
import { describe, expect, it } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { KARTBAS_STATE_KALLA, KARTBAS_SYNK_KALLA } from '../testStod/kartBasKalla';

const sida = readFileSync('components/planering/PlannerKarna.tsx', 'utf8');
const rot = process.cwd();

/** Importerade namn → fil (bara lokala moduler), ur sidans importrader. */
function importKarta(): Map<string, string> {
  const m = new Map<string, string>();
  for (const rad of sida.split('\n')) {
    const x = /^import\s+\{([^}]*)\}\s+from\s+['"]([^'"]+)['"]/.exec(rad);
    if (!x) continue;
    const spec = x[2];
    let fil: string | null = null;
    if (spec.startsWith('@/')) fil = spec.slice(2);
    else if (spec.startsWith('../../')) fil = spec.slice(6);
    else if (spec.startsWith('./')) fil = 'app/planering/' + spec.slice(2);
    if (!fil) continue;
    for (const namn of x[1].split(',').map((n) => n.trim().replace(/^type\s+/, '').split(/\s+as\s+/).pop()!).filter(Boolean)) m.set(namn, fil);
  }
  return m;
}
function lasModul(fil: string): string {
  for (const ext of ['.ts', '.tsx', '/index.ts']) { const p = path.join(rot, fil + ext); if (existsSync(p)) return readFileSync(p, 'utf8'); }
  return '';
}

describe('useKartBas (4N-1 del 1) — inkoppling', () => {
  it('sidan anropar hooken EN gång, mellan fartmätarens effekt och skärmstorlekens effekt, och före handleMapReady', () => {
    const a = sida.indexOf('} = useKartBas({ valtObjekt });');
    expect(a).toBeGreaterThan(0);
    expect(sida.split('useKartBas({').length - 1).toBe(1);
    const fart = sida.indexOf("setFartMatarePa(fartPa(window.location.search, window.localStorage))");
    const skarm = sida.indexOf('setScreenSize({ width: window.innerWidth, height: window.innerHeight });');
    const klar = sida.indexOf('const handleMapReady = useCallback(');
    expect(fart).toBeGreaterThan(0);
    expect(a).toBeGreaterThan(fart);
    expect(skarm).toBeGreaterThan(a);
    expect(klar).toBeGreaterThan(skarm);
  });

  it('det som flyttade ligger inte kvar i sidan', () => {
    for (const bit of [
      'const [mapCenter, setMapCenter] = useState', 'const [mapZoom, setMapZoom] = useState', 'const [showMap, setShowMap] = useState',
      'useKartlager()', 'useKartReglage()', 'useMapLayers()', 'const [lagerTick, setLagerTick] = useState', 'const [brandriskData, setBrandriskData]',
      'fwif1g', 'const [mapLibreReady, setMapLibreReady] = useState', 'const [geoTyper, setGeoTyper] = useState', 'const [geoKategorier, setGeoKategorier] = useState',
      'const [traktGeo, setTraktGeo] = useState', 'byggRagang(traktGeo)', 'vidaEtikettPunkter(traktGeo)', 'byggKartaStil(mapType)',
      'const mapInstanceRef = useRef', 'useKartBasSynk(',
    ]) expect(sida, bit).not.toContain(bit);
    expect(sida).not.toMatch(/const mapInstance\w*\s*=\s*useRef/);   // kartinstansen finns på EN plats: i hooken
    for (const bit of ['useKartlager()', 'useKartReglage()', 'useMapLayers()', 'fwif1g', 'byggRagang(traktGeo)', 'vidaEtikettPunkter(traktGeo)', 'byggKartaStil(mapType)', 'const mapInstanceRef = useRef', 'useKartBasSynk({ mapInstanceRef, mapLibreReady, mapType, valtObjekt, overlays })']) {
      expect(KARTBAS_STATE_KALLA, bit).toContain(bit);
    }
  });

  it('hookarna inne i useKartBas anropas i samma ordning som förut: useKartlager → useKartReglage → useMapLayers → brandrisk-effekten → useKartBasSynk', () => {
    const i = (s: string) => KARTBAS_STATE_KALLA.indexOf(s);
    expect(i('useKartlager()')).toBeGreaterThan(0);
    expect(i('useKartReglage()')).toBeGreaterThan(i('useKartlager()'));
    expect(i('useMapLayers()')).toBeGreaterThan(i('useKartReglage()'));
    expect(i('fwif1g')).toBeGreaterThan(i('useMapLayers()'));
    expect(i('useKartBasSynk({')).toBeGreaterThan(i('fwif1g'));
  });

  it('hooken rör bara kartans bas: ingen databas, inga markeringar, och bara EN egen effekt (brandrisken)', () => {
    const utanKommentarer = KARTBAS_STATE_KALLA.replace(/\/\/.*$/gm, '');
    expect(utanKommentarer).not.toMatch(/supabase|\bmarkers\b|korvyActive|maskinSom|enhetMaskin/);
    expect((KARTBAS_STATE_KALLA.match(/useEffect\(/g) ?? []).length).toBe(1);
  });
});

describe('useKartBas (4N-1 del 1) — ingen annan effekt skriver det useKartBasSynk-effekterna skriver', () => {
  // useKartBasSynk-effekterna flyttade från precis före useKorvySkyddslager upp till useKartBas-anropet. Det de kan krocka med är alltså
  // effekter i sidan MELLAN de två platserna (och hooks som anropas där). Beviset: ingen kod i det spannet nämner det de skriver.
  const nyPlats = sida.indexOf('} = useKartBas({ valtObjekt });');
  const gammalPlats = sida.indexOf('} = useKartLagerVal({');
  const spann = sida.slice(nyPlats, gammalPlats);
  const SKRIVER = ["'osm-layer'", "'satellite-layer'", "'terrain-layer'", "'lm-layer'", 'vida-layer', 'vida-overlay', "on('move'", "off('move'", 'setMapMoveCounter', 'mapMoveCounterRef', 'rafIdRef', 'KARTLAGER_LAGER_ID', 'GRUNDKARTA_LAGER', 'OVERSIKT_KARTA'];

  it('spannet finns och är stort (annars bevisar testet ingenting)', () => {
    expect(nyPlats).toBeGreaterThan(0);
    expect(gammalPlats).toBeGreaterThan(nyPlats);
    expect(spann.split('\n').length).toBeGreaterThan(1500);
    expect((spann.match(/useEffect\(/g) ?? []).length).toBeGreaterThan(40);
  });

  it('sidans egen kod i spannet nämner inget av det som skrivs', () => {
    for (const bit of SKRIVER) expect(spann, bit).not.toContain(bit);
  });

  it('inte heller någon hook som anropas i spannet (källan läses ur importerna)', () => {
    const imp = importKarta();
    const anrop = new Set<string>();
    for (const x of spann.matchAll(/\b(use[A-Z]\w+)\(/g)) anrop.add(x[1]);
    const lokala = [...anrop].filter((n) => imp.has(n));
    expect(lokala.length).toBeGreaterThan(5);   // minst några hooks läses (annars är beviset tomt)
    for (const n of lokala) {
      const kalla = lasModul(imp.get(n)!);
      expect(kalla.length, n).toBeGreaterThan(0);
      for (const bit of SKRIVER) expect(kalla, `${n} (${imp.get(n)}) skriver ${bit}`).not.toContain(bit);
    }
  });

  it('varje fil som skriver det useKartBasSynk skriver är känd — och ligger EFTER useKartBas-anropet i sidan (körordningen mot dem är oförändrad)', () => {
    // Filerna ur lib/ som nämner baslagren eller Vidas kartbild (utanför tester); de hooks bland dem som sidan anropar listas med var.
    const kanda: Record<string, string> = {
      'useKartBasSynk': 'useKartBasSynk({',           // hooken själv (nu inuti useKartBas)
      'useTraktGeometri': '} = useTraktGeometri({',    // paint (styrkan) på baslagren
      'useKorvyIkonerOchWhitelist': 'useKorvyIkonerOchWhitelist({',   // körvyns whitelist (visibility)
    };
    for (const [namn, marker] of Object.entries(kanda)) {
      if (namn === 'useKartBasSynk') continue;
      const p = sida.indexOf(marker);
      expect(p, namn).toBeGreaterThan(nyPlats);
      expect(p, namn).toBeGreaterThan(gammalPlats);   // och alltså efter gamla platsen: ordningen mot dem är densamma
    }
    expect(KARTBAS_SYNK_KALLA).toContain("setVis('osm-layer'");
  });
});
