// Källvakter för markerings-, linje- och zonsynken (steg 4F-4): inkopplingen i sidan, att de flyttade effekterna inte ligger kvar där och att hook-ordningen är oförändrad.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { KART_SYNK_KALLA } from '../testStod/kartSynkKalla';

const sida = readFileSync('components/planering/PlannerKarna.tsx', 'utf8');
const HOOKS = ['useLinjeSynk', 'useBasvagNumrering', 'useZonGransSynk', 'useMarkorSynk', 'usePilSynk', 'useTradKorUppSynk'] as const;

describe('kartsynkens hooks (4F-4)', () => {
  it('sidan anropar varje hook EN gång, och de står i samma ordning som effekterna gjorde', () => {
    const platser = HOOKS.map((h) => {
      expect((sida.match(new RegExp(`\\b${h}\\(`, 'g')) ?? []).length, h).toBe(1);
      return sida.indexOf(`${h}(`);
    });
    for (const p of platser) expect(p).toBeGreaterThan(0);
    expect([...platser].sort((a, b) => a - b)).toEqual(platser);
  });

  it('importen kommer från hook-filen och filen exporterar exakt de sex hooks', () => {
    expect(sida).toContain("from '../../lib/hooks/useKartSynk'");
    expect([...KART_SYNK_KALLA.matchAll(/^export function (use\w+)\(/gm)].map((m) => m[1])).toEqual([...HOOKS]);
  });

  it('effekterna och minnena som flyttades ligger inte kvar i sidan', () => {
    for (const bit of [
      "map.getSource('lines-source')", "map.getSource('zones-source')", "map.getSource('grans-source')", "map.getSource('yta-nr-source')", "map.getSource('markers-source')", "map.getSource('arrows-source')",
      "map.getSource(TRAD_KALLA)", "map.getSource(KORUPP_KALLA)", "map.getSource('backvag-source')", "map.getSource('zones-etikett-source')",
      'const linjeLatLon = useMemo', 'const linjerNaraNyckel = useGpsAvledd', 'const syncMarkersToMapLibre = ', 'byggMarkorFeatures(', 'zonEtikettPunkter(', 'backvagFeature(',
      "const mainRoads = markers.filter((m: any) => m.isLine && m.lineType === 'mainRoad')",
    ]) expect(sida, bit).not.toContain(bit);
  });

  it('det som andra delar läser ägs kvar av sidan och skickas in (refarna, förslaget, numreringen)', () => {
    for (const bit of ['const korUppPilarRef = useRef', 'const tradRitadeRef = useRef', 'const tradForslag = useMemo', 'const numreraOmBasvagar = ']) expect(sida, bit).toContain(bit);
    const kall = sida.slice(sida.indexOf('useTradKorUppSynk({'), sida.indexOf('useTradKorUppSynk({') + 400);
    for (const bit of ['korUppPilarRef', 'tradRitadeRef', 'tradForslag', 'markerMenuOpen']) expect(kall, bit).toContain(bit);
    for (const bit of ['const korUppPilarRef = useRef', 'const tradRitadeRef = useRef', 'const tradForslag = useMemo']) expect(KART_SYNK_KALLA, bit).not.toContain(bit);
  });

  it('hookarna skriver aldrig markeringar annat än via de inskickade sättarna, och rör inte databasen', () => {
    expect(KART_SYNK_KALLA).not.toMatch(/supabase|\.from\(/);
    expect(KART_SYNK_KALLA).not.toMatch(/localStorage|sessionStorage/);
    // numreringen är det enda som skriver: via setMarkers + saveMarkerToDb som sidan skickar in
    expect((KART_SYNK_KALLA.match(/saveMarkerToDb\(/g) ?? []).length).toBe(1);
  });

  it('positionen läses alltid live ur gps-butiken (inget render-värde fryser avstånden)', () => {
    expect(KART_SYNK_KALLA).toContain('gps.pos()');
    expect(KART_SYNK_KALLA).not.toMatch(/currentPosition/);
    expect((KART_SYNK_KALLA.match(/useGpsEffekt\(/g) ?? []).length).toBe(2);   // markers-source och trad/kör upp — de enda som följer varje fix
  });
});
