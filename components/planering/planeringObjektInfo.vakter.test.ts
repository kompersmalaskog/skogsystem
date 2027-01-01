// Källvakt för uppdelningen steg 4M: ⓘ-kortets indata (propväggen till ObjektInfo, den gamla IIFE:n i JSX) bor i components/planering/PlaneringObjektInfo.tsx som
// funktionen renderPlaneringObjektInfo(p). Sidan äger allt tillstånd och skickar in det i `p` (samma namn) på samma plats i JSX som IIFE:n stod; funktionen har inga hooks.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { PLANERING_OBJEKTINFO_KALLA as ny } from '../../lib/testStod/planeringObjektInfoKalla';

const page = readFileSync(new URL('../../components/planering/PlannerKarna.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

// Namnen funktionen destrukturerar ur p
function destrukturerade(): string[] {
  const m = ny.match(/export function renderPlaneringObjektInfo\(p: any\) \{\n  const \{\n([\s\S]*?)\n  \} = p\n/);
  expect(m, 'destruktureringen av p').toBeTruthy();
  return m![1].split(',').map((s) => s.trim()).filter(Boolean);
}
// Namnen sidan skickar in
function inskickade(): string[] {
  const i = page.indexOf('{renderPlaneringObjektInfo({');
  expect(i, 'anropet i sidan').toBeGreaterThan(0);
  const slut = page.indexOf('\n      })}', i);
  expect(slut).toBeGreaterThan(i);
  return page.slice(i + '{renderPlaneringObjektInfo({'.length, slut).split(',').map((s) => s.trim()).filter(Boolean);
}

describe('steg 4M — ⓘ-kortets propvägg ligger i PlaneringObjektInfo.tsx', () => {
  it('sidan importerar och anropar funktionen en gång', () => {
    expect(page).toContain("import { renderPlaneringObjektInfo } from '@/components/planering/PlaneringObjektInfo'");
    expect(page.match(/renderPlaneringObjektInfo\(\{/g)?.length).toBe(1);
  });
  it('varje namn funktionen läser skickas in — exakt samma lista, samma namn, inga omdöpta', () => {
    const d = destrukturerade(), s = inskickade();
    expect(d.length).toBeGreaterThan(150);
    expect([...s].sort()).toEqual([...d].sort());
    for (const n of s) expect(n, n).toMatch(/^[A-Za-z_$][\w$]*$/);   // bara shorthand-egenskaper (p.namn = namn i sidan)
    expect(new Set(s).size).toBe(s.length);
  });
  it('anropet står där IIFE:n stod: inne i JSX, direkt efter frågan före radering av kommentar och före markeringsmenyn', () => {
    const i = page.indexOf('{renderPlaneringObjektInfo({');
    const iFraga = page.indexOf('<RaderaKommentarFraga');
    const iMeny = page.indexOf('<MarkerMenyKort');
    expect(iFraga).toBeGreaterThan(0);
    expect(i).toBeGreaterThan(iFraga);
    expect(iMeny).toBeGreaterThan(i);
    expect(page.slice(i - 400, i)).not.toMatch(/\(\(\) => \{\s*$/);   // inte längre en IIFE
  });
  it('propväggen är borta ur sidan: ingen <ObjektInfo, ingen objektInfoSenasteRef.current = , inga ark-/panelmått', () => {
    for (const s of ['<ObjektInfo\n', 'objektInfoSenasteRef.current = {', 'const traktNycklar', 'larmVisaPunkt', 'const forarLarm =', 'const vidaTal = extractTal', 'const linjeSwatch ='])
      expect(page, s).not.toContain(s);
  });
  it('tillståndet och refarna ligger kvar i sidan (funktionen äger inget)', () => {
    for (const s of ['const objektInfoSenasteRef = useRef', 'const [infoStartVy,', 'const [traktOversiktOpen,', 'const [larmPaKartan,', 'const [infoStartVy,'])
      expect(page, s).toContain(s);
  });
  it('funktionen är ren: inga hooks, ingen databas, inget minne, ingen nätanrop, ingen egen state', () => {
    expect(ny).not.toMatch(/\buse(State|Effect|Ref|Memo|Callback|Context|LayoutEffect|Reducer|Gps\w*|Marker\w*)\(/);
    // de två skrivningarna som låg i IIFE:ns knapphanterare (Klar för maskin, Inte klar – fortsätt) följde med ordagrant — inga fler
    expect(ny.match(/\bsupabase\b[.,]/g)?.length ?? 0).toBe(2);
    expect(ny).not.toContain('localStorage');
    expect(ny).not.toContain('sessionStorage');
    expect(ny).not.toMatch(/\bfetch\(/);
  });
  it('funktionen slutar som IIFE:n: ObjektInfo ritas bara när objektInfoSenasteRef har värde, med cert och egenkontroll', () => {
    expect(ny).toContain('const op = objektInfoSenasteRef.current;');
    expect(ny).toMatch(/return op \? <ObjektInfo oppen=\{infoOppen\} startVy=\{infoStartVy\} \{\.\.\.op\} cert=\{certTyper\(valtObjekt\?\.cert\)\} egenkontroll=\{egenkontrollInfo\} \/> : null;/);
  });
  it('nyckelrader från IIFE:n finns i funktionen oförändrade', () => {
    for (const s of ['objektInfoSenasteRef.current = {', 'const forarLarm = (medList: boolean) =>', 'const larmVal = valjLarmpunkt(', 'larmVisning(larmVal, larmKontroll.rader)',
      'onKlarForMaskin: klarForMaskin,', 'larm: forarLarm(false),', 'position: gps.pos() }), larmPosFarsk)'])
      expect(ny, s).toContain(s);
  });
});
