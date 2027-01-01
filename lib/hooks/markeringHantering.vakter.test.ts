// Källvakt för uppdelningen steg 4K-1: markeringshanteringen (ångra/radera med kommentarsfrågan, Ångra-raden, kommentarer utan symbol) och symbolplaceringen
// (EN väg, dubbeltrycksskyddet, odlingsrösen) bor i lib/hooks/useMarkeringHantering.ts. Sidan äger tillståndet och anropar de två hookarna där blocken stod.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { MARKERING_HANTERING_KALLA } from '../testStod/markeringHanteringKalla';

const page = readFileSync(new URL('../../components/planering/PlannerKarna.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

describe('steg 4K-1 — markeringshantering och symbolplacering ligger i hooks', () => {
  it('sidan importerar och anropar båda hookarna', () => {
    expect(page).toContain("import { useMarkeringHantering, useSymbolPlacering } from '../../lib/hooks/useMarkeringHantering'");
    expect(page).toMatch(/= useMarkeringHantering\(\{\s*markers, setMarkers, markersRef,/);
    expect(page).toMatch(/const \{ roseSatta, angraRose, placeraSymbol \} = useSymbolPlacering\(\{\s*selectedSymbol,/);
  });
  it('ordningen i sidan är oförändrad: markeringshanteringen före noteraPlus, placeringen efter den', () => {
    const iHant = page.indexOf('= useMarkeringHantering({');
    const iNotera = page.indexOf('const noteraPlus = (post: PlusPost)');
    const iPlac = page.indexOf('= useSymbolPlacering({');
    expect(iHant).toBeGreaterThan(0); expect(iNotera).toBeGreaterThan(iHant); expect(iPlac).toBeGreaterThan(iNotera);
  });
  it('ingen markerings- eller placeringslogik kvar i sidan', () => {
    for (const s of ['const saveToHistory =', 'const undo =', 'const deleteMarker =', 'const raderaMarkering =', 'const raderaJusterade =', 'const visaBorttagen =', 'const angraBorttagen =',
      'const medKommentarFraga =', 'const raderaMedKommentar =', 'const raderaOchFlytta =', 'const flyttaKommentar =', 'const aterstallForaldralos =', 'const taBortForaldralos =',
      'parkeradKommentarRef', 'kommentarStadRef', 'const placeraSymbol =', 'const angraRose =', 'senastSattRef', 'finnDubblett<any>(', 'nySymbolUtsattning(', 'foraldralosaKommentarer(']) expect(page, s).not.toContain(s);
  });
  it('tillståndet och refarna andra delar läser ligger kvar i sidan', () => {
    for (const s of ['const [markers, setMarkers]', 'const markersRef', 'const [borttagenKvitto, setBorttagenKvitto]', 'const borttagenTimerRef', 'const placeraSymbolRef']) expect(page, s).toContain(s);
  });
  it('hooken har samma effekter i samma ordning: parkerad kommentar, städning, föräldralösa; odlingsrösen', () => {
    const i = (s: string) => MARKERING_HANTERING_KALLA.indexOf(s);
    let fore = -1;
    for (const s of ['export function useMarkeringHantering', 'parkeradKommentarRef', 'const deleteMarker =', 'const raderaJusterade =', 'const visaBorttagen =', 'const angraBorttagen =', 'export function useSymbolPlacering', 'const angraRose =', 'const placeraSymbol =', 'placeraSymbolRef.current = placeraSymbol;']) {
      const n = i(s); expect(n, s).toBeGreaterThan(fore); fore = n;
    }
  });
  it('EN väg: ingen annan fil än hooken skriver markeringens id eller dubbeltrycksskyddet, och raderingen går via deleteMarkerFromDb (graven), aldrig direkt mot databasen', () => {
    expect(MARKERING_HANTERING_KALLA).toContain('finnDubblett<any>(');
    expect(MARKERING_HANTERING_KALLA).toContain('deleteMarkerFromDb(');
    expect(MARKERING_HANTERING_KALLA).not.toMatch(/supabase/i);
    expect(MARKERING_HANTERING_KALLA).not.toContain('localStorage');
    expect(MARKERING_HANTERING_KALLA).not.toContain('.from(');
  });
});
