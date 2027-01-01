// Källvakt för uppdelningen steg 4B: skotarlägets avläggs-kartlager bor i lib/hooks/useAvlaggKarta.ts; sidan äger tillståndet och refarna (andra delar läser dem)
// och anropar hooken där effekterna stod. "Ringen släcks"-effekten ligger kvar i sidan.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { AVLAGG_KARTA_KALLA } from '../testStod/avlaggKartaKalla';

const page = readFileSync(new URL('../../components/planering/PlannerKarna.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

describe('steg 4B — avläggens kartlager ligger i en hook', () => {
  it('sidan anropar hooken och äger tillståndet', () => {
    expect(page).toContain("import { useAvlaggKarta } from '../../lib/hooks/useAvlaggKarta'");
    expect(page).toMatch(/useAvlaggKarta\(\{\s*mapInstanceRef, mapLibreReady, skotarLassAktiv, korvyBasKarta, avlagg: skotarLass\.avlagg, skotarValtAvlagg, traktGeo,/);
    expect(page).toContain('const [skotarValtAvlagg, setSkotarValtAvlagg] = useState<string | null>(null);');
    expect(page).toContain('const [testStallVidAvlagg, setTestStallVidAvlagg]');
  });
  it('ordningen i sidan är oförändrad: avlägg-hooken före "Ringen släcks" och efter egna avläggens numrering', () => {
    const iNum = page.indexOf('const saknas = skotarEgnaAvlagg.filter'), iHook = page.indexOf('useAvlaggKarta({'), iRing = page.indexOf('// Ringen släcks när avläggets kort stängts.');
    expect(iNum).toBeGreaterThan(0); expect(iHook).toBeGreaterThan(iNum); expect(iRing).toBeGreaterThan(iHook);
    expect(page).toContain('if (skotarValtAvlagg && !traktInfo && !markerMenuOpen) setSkotarValtAvlagg(null);');
  });
  it('ingen avläggs-kartlogik kvar i sidan', () => {
    expect(page).not.toContain('laggTillAvlaggslager');
    expect(page).not.toContain('taBortAvlaggslager');
    expect(page).not.toContain('avlaggFeatures');
    expect(page).not.toContain('skotarOrigFilterRef');
    expect(page).not.toContain("'skotar-avlagg-hit'");
    expect(page).not.toContain("'skotar-avlagg-source'");
  });
  it('effekternas ordning i hooken är oförändrad: lager, källans data, tryck', () => {
    const i = (s: string) => AVLAGG_KARTA_KALLA.indexOf(s);
    let fore = -1;
    for (const s of ['laggTillAvlaggslager(map)', 'taBortAvlaggslager(map', 'src.setData(avlaggFeatures(', "map.on('click', 'skotar-avlagg-hit'", "map.off('click', 'skotar-avlagg-hit'"]) { const n = i(s); expect(n, s).toBeGreaterThan(fore); fore = n; }
  });
  it('trycket har alla ritlägesvakter och hooken rör inte databasen', () => {
    expect(AVLAGG_KARTA_KALLA).toContain('if (skotningDrawingRef.current || omradeRitningRef.current || hornEditActiveRef.current || korvyFigurAktivRef.current || selectedSymbolRef.current || plusRadOppenRef.current || ritlageRef.current) return;');
    expect(AVLAGG_KARTA_KALLA).not.toMatch(/supabase/i);
    expect(AVLAGG_KARTA_KALLA).not.toContain('fetch(');
  });
});
