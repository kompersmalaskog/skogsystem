// Källvakt för uppdelningen steg 4L: plus-menyn (lagerlistan, plusradens katalog, dockan, arkets tre flikar och trycken på plusraden) bor i lib/hooks/usePlusMeny.tsx.
// Sidan äger tillståndet (plusRadOppen, plusRadState, overlays …) och anropar hooken där blocket stod; hook-ordningen är oförändrad.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { PLUS_MENY_KALLA } from '../testStod/plusMenyKalla';

const page = readFileSync(new URL('../../components/planering/PlannerKarna.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

describe('steg 4L — plus-menyn och lagerpanelen ligger i en hook', () => {
  it('sidan importerar och anropar hooken en gång', () => {
    expect(page).toContain("import { usePlusMeny } from '../../lib/hooks/usePlusMeny'");
    expect(page.match(/usePlusMeny\(\{/g)?.length).toBe(1);
    expect(page).toMatch(/const \{ stangPlus, oppnaPlusArk, byggRita, plusRadVisning, sparaDockaPlatser, fastnaPlusPost, aterstallPlusDocka, trycktPlusPost, ikonPx \} = usePlusMeny\(\{/);
  });
  it('sidan skickar vidare avslutaPagaendeLage och startaFigur som anrop (de deklareras senare i sidan än hooken)', () => {
    expect(page).toContain('avslutaPagaendeLage: () => avslutaPagaendeLage(),');
    expect(page).toContain('startaFigur: (yta: boolean) => startaFigur(yta),');
    expect(page.indexOf('= usePlusMeny({')).toBeLessThan(page.indexOf('= useRitMatLage({'));
  });
  it('ordningen i sidan är oförändrad: hooken efter ångra/prick-kortet, före ritlistorna; startaMarkeraUtkort kvar i sidan direkt efter', () => {
    const iHook = page.indexOf('= usePlusMeny({');
    const iAngra = page.indexOf('const taBortPrick = () =>');
    const iUtkort = page.indexOf('const startaMarkeraUtkort = () =>');
    const iPlacera = page.indexOf('const placeraListSynlig =');
    expect(iAngra).toBeGreaterThan(0); expect(iHook).toBeGreaterThan(iAngra); expect(iUtkort).toBeGreaterThan(iHook); expect(iPlacera).toBeGreaterThan(iUtkort);
  });
  it('ingen plus- eller lagerlogik kvar i sidan', () => {
    for (const s of ['const arKorvySkydd =', 'const lagerPa =', 'const vaxlaLager =', 'const overlayLista', 'const lagerPoster', 'const postFinns =', 'const hittaPost =', 'const postEtikett =', 'const svgIkon =',
      'const postIkon =', 'const arFastNu =', 'const postVy =', 'const byggSymbolKategorier =', 'const byggRita =', 'const sparFarg =', 'const byggLager =', 'const byggPlusRad =',
      'plusRadSenasteRef', 'plusEpokRef', 'plusForraOppenRef', 'const sparaDockaPlatser =', 'const fastnaPlusPost =', 'const aterstallPlusDocka =', 'const trycktPlusPost =', 'const stangPlus =', 'const oppnaPlusArk ='])
      expect(page, s).not.toContain(s);
  });
  it('tillståndet och det andra delar läser ligger kvar i sidan', () => {
    for (const s of ['const [plusRadOppen, setPlusRadOppen]', 'const [plusArkStart, setPlusArkStart]', 'const [plusRadState, setPlusRadState]', 'const plusRadRef', 'const plusRadOppenRef', 'const uppdateraPlusRad =', 'const noteraPlus =', 'const startaMarkeraUtkort ='])
      expect(page, s).toContain(s);
  });
  it('hooken har samma delar i samma ordning', () => {
    const i = (s: string) => PLUS_MENY_KALLA.indexOf(s);
    let fore = -1;
    for (const s of ['export function usePlusMeny', 'const arKorvySkydd =', 'const lagerPa =', 'const vaxlaLager =', 'const overlayLista', 'const lagerPoster', 'const postFinns =', 'const hittaPost =', 'const postVy =',
      'const stangPlus =', 'const oppnaPlusArk =', 'const byggSymbolKategorier =', 'const byggRita =', 'const sparFarg =', 'const byggLager =', 'const byggPlusRad =', 'const plusRadSenasteRef = useRef',
      'const sparaDockaPlatser =', 'const fastnaPlusPost =', 'const aterstallPlusDocka =', 'const trycktPlusPost =', 'return { stangPlus,']) {
      const n = i(s); expect(n, s).toBeGreaterThan(fore); fore = n;
    }
  });
  it('hooken har ingen egen databas-, nät- eller lagringsåtkomst', () => {
    expect(PLUS_MENY_KALLA).not.toMatch(/supabase/i);
    expect(PLUS_MENY_KALLA).not.toContain('localStorage');
    expect(PLUS_MENY_KALLA).not.toContain('.from(');
    expect(PLUS_MENY_KALLA).not.toContain('fetch(');
  });
});
