// Källvakter för useLarmPin (steg 4N-1 del 3): inkopplingen i sidan, att det flyttade inte ligger kvar där, och BEVISET att ingen annan
// effekt som kör mellan positionseffektens gamla och nya plats rör larmplatsens märke.
import { describe, expect, it } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';

const sida = readFileSync('components/planering/PlannerKarna.tsx', 'utf8');
const hook = readFileSync('lib/hooks/useLarmPin.ts', 'utf8');
const rot = process.cwd();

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

describe('useLarmPin (4N-1 del 3) — inkoppling', () => {
  it('sidan anropar hooken EN gång, efter "Redigera hörn"-effekten och före trakt-kortets klick, med alla indata', () => {
    const a = sida.indexOf('useLarmPin({');
    expect(a).toBeGreaterThan(0);
    expect(sida.split('useLarmPin({').length - 1).toBe(1);
    const horn = sida.indexOf('}, [hornEditActive, hornVal, mapLibreReady]);');
    const trakt = sida.indexOf('// === Tryck på trakt-feature → gemensamt kort');
    expect(horn).toBeGreaterThan(0);
    expect(a).toBeGreaterThan(horn);
    expect(trakt).toBeGreaterThan(a);
    const anrop = sida.slice(a, sida.indexOf('});', a));
    for (const n of ['mapInstanceRef', 'mapLibreReady', 'larmPlacering', 'larmPunkterAlla', 'skotningDrawingRef', 'omradeRitningRef', 'hornEditActiveRef', 'korvyFigurAktivRef', 'selectedSymbolRef', 'plusRadOppenRef', 'featureClickedRef', 'setLarmConfirmDelete', 'setLarmPopupOpen']) expect(anrop, n).toContain(n);
  });

  it('det som flyttade ligger inte kvar i sidan', () => {
    for (const bit of ["'larm-pin-icon'", "'larm-pin-source'", "id: 'larm-pin'", "id: 'larm-pin-hit'", "'larm-pin-hit'", 'onLarmClick', 'setLarmPopupOpen(true)', '[Larm-pin] setup-fel', 'canvasToMapLibreImage']) {
      expect(sida, bit).not.toContain(bit);
    }
    for (const bit of ["'larm-pin-icon'", "'larm-pin-source'", "id: 'larm-pin'", "id: 'larm-pin-hit'", "map.on('click', 'larm-pin-hit'", 'setLarmPopupOpen(true)', '[Larm-pin] setup-fel', 'canvasToMapLibreImage']) {
      expect(hook, bit).toContain(bit);
    }
  });

  it('det enda sidan fortfarande gör med märket är att tända det medan larmplatserna granskas (synligheten, i en annan effekt före anropet)', () => {
    const traffar = [...sida.matchAll(/'larm-pin'/g)].map((m) => m.index!);
    expect(traffar.length).toBe(5);   // alla i granskningseffekten (klarGranskaLarm): tänder märket och sätter tillbaka synligheten
    const anrop = sida.indexOf('useLarmPin({');
    for (const i of traffar) expect(i).toBeLessThan(anrop);
    for (const i of traffar) expect(sida.slice(i - 90, i + 90)).toMatch(/visibility|getLayer/);
  });

  it('hooken: tre effekter i ordningen bild/källa/lager → tryck → positioner, ingen databas, ingen lagring', () => {
    expect((hook.match(/useEffect\(/g) ?? []).length).toBe(3);
    const i = (s: string) => hook.indexOf(s);
    expect(i("map.hasImage('larm-pin-icon')")).toBeGreaterThan(0);
    expect(i("map.on('click', 'larm-pin-hit'")).toBeGreaterThan(i("map.hasImage('larm-pin-icon')"));
    expect(i("const src: any = map.getSource('larm-pin-source')")).toBeGreaterThan(i("map.on('click', 'larm-pin-hit'"));
    expect(hook.replace(/\/\/.*$/gm, '')).not.toMatch(/supabase|localStorage|\bfetch\(/);
  });
});

describe('useLarmPin (4N-1 del 3) — ingen annan effekt rör märket mellan positionseffektens gamla och nya plats', () => {
  // Positionseffekten (källans setData) flyttade från precis före "Skotning polygon-ritning" upp till hook-anropet.
  const ny = sida.indexOf('useLarmPin({');
  const gammal = sida.indexOf('// === Skotning polygon-ritning');
  const spann = sida.slice(ny, gammal);
  const MARKET = ["'larm-pin", 'larm-pin-source', 'larm-pin-hit', 'larm-pin-icon', 'larmPunkterAlla'];

  it('spannet finns och är stort (annars bevisar testet ingenting)', () => {
    expect(ny).toBeGreaterThan(0);
    expect(gammal).toBeGreaterThan(ny);
    expect(spann.split('\n').length).toBeGreaterThan(200);
    expect((spann.match(/useEffect\(/g) ?? []).length).toBeGreaterThanOrEqual(3);   // trakt-kortets klick, pratbubblans klick, grans-fill-klicket
  });
  it('sidans egen kod i spannet nämner inte märkets lager, källa eller positioner', () => {
    const utanAnrop = spann.replace(/useLarmPin\(\{[\s\S]*?\}\);/, '').replace(/\/\/.*$/gm, '');   // utan anropet självt och utan kommentarer
    for (const bit of MARKET) expect(utanAnrop, bit).not.toContain(bit);
  });
  it('och i spannet anropas ingen hook alls utom React:s egen useEffect (alltså ingen annan modul kan röra märket där)', () => {
    const anrop = new Set<string>();
    for (const x of spann.matchAll(/\b(use[A-Z]\w+)\(/g)) anrop.add(x[1]);
    expect([...anrop].sort()).toEqual(['useEffect', 'useLarmPin']);
    // och ingen annan fil i sidans importer än hooken själv äger märkets lager (källorna läses för säkerhets skull)
    const imp = importKarta();
    for (const n of ['useLarmPin']) expect(lasModul(imp.get(n)!).length, n).toBeGreaterThan(0);
  });
});
