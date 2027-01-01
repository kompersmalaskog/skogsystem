// Källvakt för uppdelningen steg 4C: körordningens kartkod bor i lib/hooks/useKorordningKarta.ts; sidan äger markeringarna, kartan och GPS-butiken och anropar hooken där effekterna stod.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { KORORDNING_KARTA_KALLA } from '../testStod/korordningKartaKalla';

const page = readFileSync(new URL('../../components/planering/PlannerKarna.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

describe('steg 4C — körordningen på kartan ligger i en hook', () => {
  it('sidan anropar hooken med sina refar och sin GPS-butik', () => {
    expect(page).toContain("import { useKorordningKarta } from '../../lib/hooks/useKorordningKarta'");
    expect(page).toMatch(/useKorordningKarta\(\{\s*mapInstanceRef, mapLibreReady, korvyActive, korVagar, objektSaknarPosition, gps, testlageAktivRef, markersRef, setMarkers, saveMarkerToDb\s*\}\);/);
  });
  it('hooken anropas efter att korVagar finns och före avläggens/spårens hooks som läser kartan', () => {
    const iVagar = page.indexOf('const korVagar = useMemo<KorVag[]>'), iHook = page.indexOf('useKorordningKarta({');
    expect(iVagar).toBeGreaterThan(0); expect(iHook).toBeGreaterThan(iVagar);
  });
  it('ingen körordnings-kartlogik kvar i sidan', () => {
    for (const s of ['korTackningRef', 'korNuRef', 'korStatiskSkrivenRef', 'new KorPilAnim(', 'korPunkter(', 'laggTillFix(', 'tackningStatus(', 'nyTackning(', 'KOR_KALLA']) expect(page, s).not.toContain(s);
  });
  it('effekternas ordning i hooken är oförändrad: källan, klockan, GPS-täckningen', () => {
    const i = (s: string) => KORORDNING_KARTA_KALLA.indexOf(s);
    let fore = -1;
    for (const s of ['src.setData(data)', 'new KorPilAnim(', 'useGpsEffekt(gps', 'medKor(m, { korKlar:']) { const n = i(s); expect(n, s).toBeGreaterThan(fore); fore = n; }
  });
  it('testläget sparar aldrig, och hooken rör inte databasen själv', () => {
    expect(KORORDNING_KARTA_KALLA).toContain('if (!korvyActive || testlageAktivRef.current || !pos) return;');
    expect(KORORDNING_KARTA_KALLA).not.toMatch(/supabase/i);
    expect(KORORDNING_KARTA_KALLA).not.toContain('fetch(');
  });
});
