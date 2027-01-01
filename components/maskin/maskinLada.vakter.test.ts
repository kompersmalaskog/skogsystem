// Steg 3D (uppdelningen av components/planering/PlannerKarna.tsx): maskinlådan. Tillstånd och effekter bor i lib/hooks/useMaskinLada, själva lådan i
// components/maskin/MaskinLada.tsx (ren komponent), "Byt objekt" (tillObjektlistan) och hem-knappen ligger kvar i sidan.
// Bara flytt — sidan äger tillståndet och minikartan och skickar in dem som props.
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const las = (f: string) => fs.readFileSync(path.join(process.cwd(), f), 'utf8');
const sida = las('components/planering/PlannerKarna.tsx');
const lada = las('components/maskin/MaskinLada.tsx');
const hook = las('lib/hooks/useMaskinLada.ts');

describe('MaskinLada — bara flytt', () => {
  it('sidan monterar lådan mellan "Öppna minikartan igen" och huvudet, där den alltid legat i DOM', () => {
    const igen = sida.indexOf('data-testid="oppna-minikartan-igen"');
    const l = sida.indexOf('<MaskinLada');
    const huvud = sida.indexOf('{/* === MINIMAL HEADER === */}');
    expect(igen).toBeGreaterThan(0);
    expect(l).toBeGreaterThan(igen);
    expect(huvud).toBeGreaterThan(l);
    expect(sida).toContain("from '@/components/maskin/MaskinLada'");
    expect(sida).toContain("from '@/lib/hooks/useMaskinLada'");
  });

  it('menyn ritas inte längre direkt i sidan, och sidan har inget kvar av lådans tillstånd eller minne', () => {
    expect(sida).not.toContain('<MaskinMeny');
    expect(lada).toContain('<MaskinMeny');
    expect(sida).not.toContain('sattPlaneringLage');
    expect(sida).not.toContain('setMaskinMenyBegard');
    expect(sida).not.toContain("searchParams.get('maskinmeny')");
  });

  it('kvar i sidan med flit: hem-knappen som öppnar lådan och tillObjektlistan (nollar sidans eget tillstånd)', () => {
    expect(sida).toContain('data-testid="hem-maskinmeny"');
    expect(sida).toContain('const tillObjektlistan = useCallback(() => {');
    expect(sida).toMatch(/useMaskinLada\(maskinlage\)/);
  });

  it('komponenten är ren: inga hooks, ingen databas', () => {
    expect(lada).not.toMatch(/\buse(State|Effect|Ref|Memo|Callback)\(/);
    expect(lada).not.toMatch(/supabase|fetch\(/);
  });

  it('hooken äger ?maskinmeny=1 (läst synkront i useState), minnet av läget och pagehide-städningen', () => {
    expect(hook).toMatch(/useState\(\(\) => \{[^}]*searchParams\.get\('maskinmeny'\) === '1'/);
    expect(hook).toMatch(/if \(maskinlage\) sattPlaneringLage\(maskinMenyOppen \|\| maskinMenyBegard\)/);
    expect(hook).toMatch(/addEventListener\('pagehide', glom\)/);
    expect(hook).not.toMatch(/supabase|fetch\(/);
  });
});
