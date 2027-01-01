// Källvakter för produktionshögarnas hook (steg 4F-3): inkopplingen i sidan, att de flyttade effekterna inte ligger kvar där och att klickordningen på kartan är oförändrad.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { PRODUKTIONSHOGAR_KALLA } from '../testStod/produktionshogarKalla';

const sida = readFileSync('components/planering/PlannerKarna.tsx', 'utf8');

describe('produktionshögarnas hook (4F-3)', () => {
  it('sidan anropar hooken EN gång, direkt efter trakt-geometrin, och tar emot angraSenasteUttag', () => {
    const a = sida.indexOf('} = useTraktGeometri({');
    const b = sida.indexOf('} = useProduktionshogar({');
    expect(a).toBeGreaterThan(0);
    expect(b).toBeGreaterThan(a);
    expect((sida.match(/useProduktionshogar\(/g) ?? []).length).toBe(1);
    expect(sida).toMatch(/const \{ angraSenasteUttag \} = useProduktionshogar\(/);
    // inget annat hook-anrop mellan de två (hook-ordningen: hooken står där första effekten stod)
    const mellan = sida.slice(sida.indexOf('\n', a), b);
    expect(mellan.match(/\buse[A-Z]\w*\(/g) ?? []).toEqual([]);
  });

  it('effekterna och minnena som flyttades ligger inte kvar i sidan', () => {
    for (const bit of [
      "map.on('click', 'hogar-hit'", "map.on('click', 'hogar-cluster'", "map.on('click', 'grot-circle'", "map.on('click', 'markers-hit'", "map.on('click', 'arrows-hit'",
      'const loadHogar = async', 'const multiPulseRef', 'const hogarVisadForRef', "supabase.channel('skotning-uttag-'", "table: 'skotning_uttag'", ".from('skotning_uttag').select('tradslag, volym')", "from('hpr_stammar')",
      'const angraSenasteUttag = async', "getSource('pulse-source')", 'const findFeatureIdx', 'draAvUttagFranHogar(hogar',
    ]) expect(sida, bit).not.toContain(bit);
  });

  it('tillstånden och refarna som andra delar läser ägs kvar av sidan och skickas in', () => {
    for (const bit of [
      'const [valdHog, setValdHog] = useState', 'const [selectedHogarIdx, setSelectedHogarIdx] = useState', 'const [sistaUttag, setSistaUttag] = useState', 'const hogarFeaturesRef = useRef',
      'const grotFeaturesRef = useRef', 'const featureClickedRef = useRef', 'const hogKortRef = useRef',
    ]) expect(sida, bit).toContain(bit);
    const kall = sida.slice(sida.indexOf('} = useProduktionshogar({'));
    for (const bit of ['hogarFeaturesRef', 'grotFeaturesRef', 'hogKortRef', 'featureClickedRef', 'markersRef', 'setKvarData', 'hogarReload', 'skotningReload']) expect(kall.slice(0, 2400), bit).toContain(bit);
    expect(PRODUKTIONSHOGAR_KALLA).not.toMatch(/const hogarFeaturesRef = useRef/);
    expect(PRODUKTIONSHOGAR_KALLA).not.toMatch(/const \[valdHog, setValdHog\]/);
  });

  it('klickordningen på kartan är oförändrad: hög, kluster, tom karta, symbol, pil, fällträd, kör upp — i SAMMA effekt', () => {
    const ordning = [
      "map.on('click', 'hogar-hit', handleHogarClick)", "map.on('click', 'hogar-cluster', handleClusterClick)", "map.on('click', handleMapClick)",
      "map.on('click', 'markers-hit', handleMarkerFeatureClick)", "map.on('click', 'arrows-hit', handleMarkerFeatureClick)", "map.on('click', TRAD_LAGER, handleMarkerFeatureClick)",
      "map.on('click', KORUPP_TRAFF_LAGER, handleMarkerFeatureClick)",
    ].map((s) => PRODUKTIONSHOGAR_KALLA.indexOf(s));
    for (const i of ordning) expect(i).toBeGreaterThan(0);
    expect([...ordning].sort((a, b) => a - b)).toEqual(ordning);
    expect(PRODUKTIONSHOGAR_KALLA.indexOf("map.on('click', 'grot-circle'")).toBeGreaterThan(ordning[6]);
  });

  it('klickhanterarna avstår i ritlägen och när en högre kategori vinner (säkerhet: larm och ytnummer går före)', () => {
    const avstar = "skotningDrawingRef.current || omradeRitningRef.current || hornEditActiveRef.current || korvyFigurAktivRef.current || selectedSymbolRef.current || plusRadOppenRef.current";
    expect((PRODUKTIONSHOGAR_KALLA.match(new RegExp(avstar.replace(/[.|]/g, '\\$&'), 'g')) ?? []).length).toBe(4);   // exakt som i det flyttade blocket (4 av sidans 11; de 7 andra bor kvar)
    expect(PRODUKTIONSHOGAR_KALLA).toContain("vinnandeKategoriForKarta(map, e.point) !== 'punkt'");
    expect(PRODUKTIONSHOGAR_KALLA).toContain("vinnandeKategoriForKarta(map, e.point) !== 'symbol'");
  });

  it('uttag-realtime: DELETE är OFILTRERAD (en DELETE-händelse bär bara radens PK)', () => {
    const del = PRODUKTIONSHOGAR_KALLA.slice(PRODUKTIONSHOGAR_KALLA.indexOf("event: 'DELETE'"), PRODUKTIONSHOGAR_KALLA.indexOf("event: 'DELETE'") + 160);
    expect(del).not.toContain('filter');
  });

  it('hooken skriver aldrig skotning_uttag utom Ångra (delete) — inga insert/upsert/update', () => {
    expect(PRODUKTIONSHOGAR_KALLA).not.toMatch(/skotning_uttag'\)\s*\.(insert|upsert|update)/);
    expect((PRODUKTIONSHOGAR_KALLA.match(/\.delete\(\)/g) ?? []).length).toBe(1);
  });
});
