// Källvakt för uppdelningen steg 4J: Rita/Mät (figuren, mätlagret, klick- och korspekar-effekterna, "ett läge i taget") bor i lib/hooks/useRitMatLage.ts;
// sidan äger tillståndet (figur, measureMode …) och anropar hooken där refarna och klickeffekten stod. Mätlagrets ritningseffekt ligger kvar i sidan, efter risa-effekterna.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { RIT_MAT_KALLA } from '../testStod/ritMatKalla';

const page = readFileSync(new URL('../../components/planering/PlannerKarna.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

describe('steg 4J — Rita/Mät ligger i en hook', () => {
  it('sidan anropar hooken och äger tillståndet', () => {
    expect(page).toContain("import { useRitMatLage } from '../../lib/hooks/useRitMatLage'");
    expect(page).toMatch(/const \{ uppdateraMatlager, startaFigur, avslutaFigur, lasMatning, angraMatning, avslutaPagaendeLage \} = useRitMatLage\(\{\s*mapInstanceRef, mapLibreReady, figur, setFigur,/);
    expect(page).toContain('const [measureLocked, setMeasureLocked] = useState<{ yta: boolean } | null>(null);');
    expect(page).toContain('const [figur, setFigur] = useState<{ yta: boolean } | null>(null);');
    expect(page).toContain('const [measureGeo, setMeasureGeo] = useState<[number, number][]>([]);');
  });
  it('ordningen i sidan är oförändrad: hooken efter markeringseffekten och före risa-effekterna, mätlagrets ritning kvar efter dem', () => {
    const iMark = page.indexOf('}, [markers, markersLoaded, valtObjekt?.id, mergePrompt]);');
    const iHook = page.indexOf('= useRitMatLage({');
    const iRisa = page.indexOf('// RISA-DEL via KLICK:');
    const iRita = page.indexOf('uppdateraMatlager(measureGeo, yta);');
    expect(iMark).toBeGreaterThan(0); expect(iHook).toBeGreaterThan(iMark); expect(iRisa).toBeGreaterThan(iHook); expect(iRita).toBeGreaterThan(iRisa);
  });
  it('ingen figur-, mät- eller läges-logik kvar i sidan', () => {
    for (const s of ['const startaFigur =', 'const avslutaFigur =', 'const lasMatning =', 'const angraMatning =', 'const avslutaPagaendeLage =', 'const uppdateraMatlager =', 'const rensaMatning =', 'const angraSista =',
      'const startaMatning =', 'const measureGeoRef', 'const figurKlarRef', "classList.add('mat-kors')", 'TRYCK_RADIE_PX', 'DUBBELTRYCK_MS']) expect(page, s).not.toContain(s);
  });
  it('effekternas ordning i hooken är oförändrad: klick, sedan korset', () => {
    const i = (s: string) => RIT_MAT_KALLA.indexOf(s);
    let fore = -1;
    for (const s of ["map.on('click', onClick);", "map.off('click', onClick);", "c.classList.add('mat-kors')", "c.classList.remove('mat-kors')"]) { const n = i(s); expect(n, s).toBeGreaterThan(fore); fore = n; }
  });
  it('klicken är märkt för ritläget och hooken rör inte databasen', () => {
    expect(RIT_MAT_KALLA).toContain('const onClick = tillatIRitlage((e: any) => {');
    expect(RIT_MAT_KALLA).not.toMatch(/supabase/i);
    expect(RIT_MAT_KALLA).not.toContain('fetch(');
    expect(RIT_MAT_KALLA).not.toContain('localStorage');
  });
});
