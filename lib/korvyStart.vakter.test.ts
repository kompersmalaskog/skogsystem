// Källvakter för 4N-0b: körvyn kan inte startas från /planering utan vald maskin. Beslutet är lib/korvyStart; sidan har EN plats som sätter
// korvyActive till true (startaKorvy), och alla vägar in (maskinstarten, ⓘ-kortets Körvy-knapp, återgången efter auto-omladdning) går genom den.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { KORVY_LAGE_KALLA } from './testStod/korvyLageKalla';

const rot = join(__dirname, '..');
const las = (rel: string) => readFileSync(join(rot, rel), 'utf8');
const sida = las('components/planering/PlannerKarna.tsx');
// Körvyns läge bor i useKorvyLage (steg 4N-2 del 3); sidan anropar hooken och har kvar återgångseffekten.
const page = sida + '\n' + KORVY_LAGE_KALLA;
const info = las('components/planering/PlaneringObjektInfo.tsx');

function kallfiler(dir: string, ut: string[] = []): string[] {
  for (const n of readdirSync(join(rot, dir))) {
    if (n === 'node_modules' || n === '.next' || n.startsWith('.')) continue;
    const rel = join(dir, n);
    const st = statSync(join(rot, rel));
    if (st.isDirectory()) kallfiler(rel, ut);
    else if (/\.(ts|tsx)$/.test(n) && !/\.test\./.test(n)) ut.push(rel);
  }
  return ut;
}

describe('körvyn startas bara via startaKorvy, som frågar fårStartaKorvy', () => {
  it('EN plats i hela appen sätter korvyActive till true — i startaKorvy i planeringssidan', () => {
    const traffar = ['app', 'components', 'lib'].flatMap((d) => kallfiler(d)).filter((f) => /setKorvyActive\(\s*true\s*\)|setKorvyActive\(\s*\(?\s*\w*\s*\)?\s*=>\s*true/.test(las(f)));
    expect(traffar).toEqual(['lib/hooks/useKorvyLage.ts']);   // EN plats: startaKorvy i useKorvyLage — sidan har ingen
    expect(page.match(/setKorvyActive\(\s*true\s*\)/g)).toHaveLength(1);
    expect(sida).not.toMatch(/setKorvyActive\(\s*true\s*\)/);
    const m = /const startaKorvy = useCallback\(\(\): boolean => \{([\s\S]*?)\n  \}, \[\]\);/.exec(page);
    expect(m).not.toBeNull();
    expect(m![1]).toContain('if (!korvyFarStartaRef.current) return false;');
    expect(m![1].indexOf('korvyFarStartaRef.current')).toBeLessThan(m![1].indexOf('setKorvyActive(true)'));
    expect(page).toContain('korvyFarStartaRef.current = fårStartaKorvy({ maskinlage, maskinSom: maskinSomParam });');
    expect(KORVY_LAGE_KALLA).toContain("import { fårStartaKorvy } from '../korvyStart'");
  });

  it('oppnaKorvyPa (maskindatorstart, maskindatorkort, "inget objekt", Välj objekt i maskin) ändrar inget när maskinläget saknas', () => {
    const m = /const oppnaKorvyPa = useCallback\(\(obj: any, roll: 'skordare' \| 'skotare'\) => \{([\s\S]*?)\n  \}, \[startaKorvy\]\);/.exec(page);
    expect(m).not.toBeNull();
    expect(m![1]).toContain('if (!obj || !korvyFarStartaRef.current) return;');
    expect(m![1].indexOf('korvyFarStartaRef.current')).toBeLessThan(m![1].indexOf('setValtObjekt'));
    expect(m![1]).toContain('startaKorvy();');
    expect(m![1]).not.toContain('setKorvyActive');
  });

  it('återgången efter auto-omladdning (pendingRestore) öppnar körvyn bara när maskinläget är känt, via startaKorvy', () => {
    // effekten som lägger återställningen (sidan) och effekten som utför den (useKorvyLage)
    const a = sida.indexOf('// Återgång efter auto-omladdning');
    const b = sida.indexOf('// HYTTSPÅR steg 2: ANDRAS spår');
    const eff = sida.slice(a, b);
    expect(eff).toContain('setKorvyAterstall({ roll: pendingRestore.korvyForceRoll })');
    // restore-effekten själv öppnar aldrig körvyn och sätter ingen körvyroll
    expect(eff).not.toContain('startaKorvy');
    expect(eff).not.toContain('setKorvyForceRoll');
    expect(eff).not.toContain('setKorvyActive(true)');
    // utföraren: bara när maskinläget är känt, och via startaKorvy
    const rest = KORVY_LAGE_KALLA.slice(KORVY_LAGE_KALLA.indexOf('const [korvyAterstall'));
    expect(rest).toContain('!fårStartaKorvy({ maskinlage, maskinSom: maskinSomParam })');
    expect(rest).toContain('startaKorvy();');
    expect(rest).not.toContain('setKorvyActive(true)');
  });

  it('ⓘ-kortets Körvy-knapp: kortKnappar får maskinläget och onKnapp går via startaKorvy', () => {
    expect(info.match(/maskinlage: fårStartaKorvy\(\{ maskinlage, maskinSom: maskinSomParam \}\) \}\)/g)).toHaveLength(2);
    expect(info).toContain("if (id === 'korvy') { if (startaKorvy()) { unlockKorvyLjud(); setKorvyForceRoll(null); stang(); } }");
    expect(info).not.toContain('setKorvyActive(true)');
    expect(page).toMatch(/PlaneringObjektInfo[\s\S]*startaKorvy/);
    expect(page).toContain('        startaKorvy,\n');
  });

  it('"Starta körning" finns inte: ingen knapp, inga handlers, ingen prop till förarlistan', () => {
    for (const f of ['components/planering/PlannerKarna.tsx', 'app/planering/ObjektValjare.tsx', 'components/planering/PlaneringObjektInfo.tsx']) {
      const k = las(f);
      expect(k).not.toContain('handleStartKorning');
      expect(k).not.toContain('startarKorning');
      expect(k).not.toContain('onStartObjekt');
      expect(k).not.toContain("aria-label=\"Starta körning\"");
    }
    expect(page).not.toMatch(/>\s*Starta körning\s*</);
    expect(page).not.toContain("'Starta körning'");
    // förarlistan i /planering finns kvar (Martin 2026-12-28)
    expect(page).toContain('forareFilter={visaForarlista(isForare, maskinlage)');
  });
});
