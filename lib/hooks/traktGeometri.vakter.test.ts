// Källvakter för trakt-geometrins hook (steg 4F-2): inkopplingen i sidan och att de flyttade effekterna inte ligger kvar där.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { TRAKT_GEOMETRI_KALLA } from '../testStod/traktGeometriKalla';
import { KARTBAS_STATE_KALLA } from '../testStod/kartBasKalla';

const sida = readFileSync('components/planering/PlannerKarna.tsx', 'utf8');

describe('trakt-geometrins hook (4F-2)', () => {
  it('sidan anropar hooken EN gång, efter lagervisningen och före produktionshögarnas hook, och tar emot de fem värdena andra delar läser', () => {
    const a = sida.indexOf('} = useKartLagerVal({');
    const b = sida.indexOf('} = useTraktGeometri({');
    const c = sida.indexOf('} = useProduktionshogar({');
    expect(a).toBeGreaterThan(0);
    expect(b).toBeGreaterThan(a);
    expect(c).toBeGreaterThan(b);
    expect((sida.match(/useTraktGeometri\(/g) ?? []).length).toBe(1);
    expect(sida).toMatch(/const \{ traktdelDelar, traktdelDelarRef, objektNumrering, numreringRef, justeradeTraktdelar \} = useTraktGeometri\(/);
  });

  it('effekterna och minnena som flyttades ligger inte kvar i sidan', () => {
    for (const bit of [
      "map.getSource('trakt-geo-source')", "'traktdel-parts-source'", 'const tonYta = useMemo', 'const objektNumrering = useMemo', 'const traktdelDelar = useMemo',
      'const justeradeTraktdelar = useMemo', 'const fastighetsSyn = fastighetsSynlighet(', 'const skalaMinneRef', 'const [geoOmTick', 'const geoRitadRef', 'const traktGeoVisadForRef',
      "set('trakt-nb-fill'", "set('trakt-basvag-line'", "setOverlays(prev => prev.korFara ? prev", 'const fornyaSessionVida',
    ]) expect(sida, bit).not.toContain(bit);
  });

  it('tillstånden som andra delar läser ägs kvar av sidan och skickas in; refen som deklareras tidigt (traktTonatForRef) likaså — hook-ordningen ändras inte', () => {
    for (const bit of ['const [traktGeoHamtadFor, setTraktGeoHamtadFor] = useState', 'const traktTonatForRef = useRef']) {
      expect(sida, bit).toContain(bit);
    }
    // traktGeo och geoTyper ägs sedan 4N-1 del 1 av useKartBas (som returnerar dem); sidan tar emot dem därifrån och skickar in dem.
    for (const bit of ['const [traktGeo, setTraktGeo] = useState', 'const [geoTyper, setGeoTyper] = useState']) {
      expect(KARTBAS_STATE_KALLA, bit).toContain(bit);
      expect(sida, bit).not.toContain(bit);
    }
    for (const bit of ['traktGeoHamtadFor, setTraktGeoHamtadFor', 'traktTonatForRef', 'startKameraLasRef', 'korvyOppenRef']) expect(sida.slice(sida.indexOf('} = useTraktGeometri({'))).toContain(bit);
    expect(TRAKT_GEOMETRI_KALLA).not.toMatch(/const traktTonatForRef = useRef/);
    expect(TRAKT_GEOMETRI_KALLA).not.toMatch(/const \[traktGeo, setTraktGeo\]/);
  });

  it('hämtningen går genom lasVidaLager (tre svar, aldrig två) och det sparade först (lasSparadGeometri) — oförändrat', () => {
    expect(TRAKT_GEOMETRI_KALLA).toContain('await lasSparadGeometri(geoObjektId)');
    expect(TRAKT_GEOMETRI_KALLA).toContain('await lasVidaLager(');
    expect(TRAKT_GEOMETRI_KALLA).toContain('forvantas: arVidaVo((valtObjekt as any).vo_nummer), forny: fornyaSessionVida');
    expect(TRAKT_GEOMETRI_KALLA).not.toMatch(/\.from\(['"]objekt_geometri['"]\)/);   // aldrig en egen läsning av tabellen: bara via cachen
  });

  it('fornyaSessionVida skapas en gång per modul i hooken (inte per rendering)', () => {
    expect(TRAKT_GEOMETRI_KALLA).toMatch(/^const fornyaSessionVida = skapaFornyare\(/m);
  });
});
