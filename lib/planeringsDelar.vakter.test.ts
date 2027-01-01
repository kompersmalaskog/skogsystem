// Källvakter för steg 4N-3d: /planering = PlaneringsVy, /maskin = MaskinVy, kärnan gemensam (components/planering/PlannerKarna.tsx).
// Läser källan (ingen rendering): vem som äger vad, vad som laddas lazy och att /maskin aldrig drar in planeringens delar.
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const rot = join(__dirname, '..');
const las = (s: string) => readFileSync(join(rot, s), 'utf8');

const KARNA = las('components/planering/PlannerKarna.tsx');
const PLAN_VY = las('components/planering/PlaneringsVy.tsx');
const MASKIN_VY = las('components/maskin/MaskinVy.tsx');
const DELAR = las('lib/planeringsDelar.ts');

const LAZY = [
  ['VolymPanel', '@/app/planering/volym-panel'],
  ['LinjeRedList', 'components/planering/LinjeRedList'],
] as const;

describe('4N-3d: routerna är skal och kärnan är gemensam', () => {
  it('app/planering/page.tsx och app/maskin/page.tsx är bara skal med default-export', () => {
    const p = las('app/planering/page.tsx');
    const m = las('app/maskin/page.tsx');
    expect(p).toMatch(/import PlaneringsVy from '@\/components\/planering\/PlaneringsVy'/);
    expect(p).toMatch(/return <PlaneringsVy \/>/);
    expect(m).toMatch(/import MaskinVy from '@\/components\/maskin\/MaskinVy'/);
    expect(m).toMatch(/return <MaskinVy \/>/);
    for (const k of [p, m]) {
      expect(k.split('\n').length).toBeLessThan(15);
      expect(k).not.toMatch(/^export (const|function|async|type|interface)/m);   // Next tillåter bara default-export i en page-fil
    }
  });

  it('kärnan bor i PlannerKarna och båda vyerna renderar den', () => {
    expect(KARNA).toMatch(/export default function PlannerPage\(/);
    expect(PLAN_VY).toMatch(/from '@\/components\/planering\/PlannerKarna'/);
    expect(PLAN_VY).toMatch(/<PlannerPage \/>/);
    expect(MASKIN_VY).toMatch(/from '@\/components\/planering\/PlannerKarna'/);
    expect(existsSync(join(rot, 'app/planering/layout.tsx'))).toBe(false);   // vakten flyttade in i PlaneringsVy
  });

  it('PlaneringsVy bär sin SidaVakt och MaskinVy sin (testläget ?som= går förbi den)', () => {
    expect(PLAN_VY).toMatch(/<SidaVakt sokvag=\{PLANERING_SIDA\}>/);
    expect(MASKIN_VY).toMatch(/som \? sida : <SidaVakt sokvag=\{MASKIN_SIDA\}>/);
  });
});

describe('4N-3d: planeringens delar laddas lazy av kärnan och aldrig av MaskinVy', () => {
  for (const [namn, sokvag] of LAZY) {
    it(`${namn}: next/dynamic i kärnan, ingen statisk import, med i förladdningslistan`, () => {
      expect(KARNA).toMatch(new RegExp(`const ${namn} = dynamic\\(`));
      // ingen statisk värde-import av komponenten (typimport av RedVal är tillåten: den försvinner vid kompilering)
      expect(KARNA).not.toMatch(new RegExp(`^import ${namn}\\b`, 'm'));
      expect(KARNA).not.toMatch(new RegExp(`^import \\{[^}]*\\b${namn}\\b[^}]*\\} from`, 'm'));
      expect(DELAR).toContain(sokvag);
    });
  }

  it('förladdningslistan har exakt de två delarna', () => {
    expect((DELAR.match(/\(\) => import\(/g) ?? []).length).toBe(LAZY.length);
  });

  it('PlaneringsVy förladdar efter montering och städar timern; MaskinVy förladdar inget', () => {
    expect(PLAN_VY).toMatch(/setTimeout\(forladdaPlaneringsDelar, FORLADDA_EFTER_MS\)/);
    expect(PLAN_VY).toMatch(/clearTimeout\(t\)/);
    expect(MASKIN_VY).not.toMatch(/planeringsDelar|forladdaPlaneringsDelar/);
  });

  it('MaskinVy importerar inga av planeringens lazy delar', () => {
    for (const [, sokvag] of LAZY) expect(MASKIN_VY).not.toContain(sokvag.replace('@/', ''));
    expect(MASKIN_VY).not.toMatch(/volym-panel|LinjeRedList/);
  });

  it('ObjektValjare är STATISK i kärnan och inte i förladdningslistan (/maskin visar den innan maskinläget startat; lazy går inte att öppna utan täckning)', () => {
    expect(KARNA).toMatch(/^import ObjektValjare from '@\/app\/planering\/ObjektValjare'/m);
    expect(KARNA).not.toMatch(/const ObjektValjare = dynamic\(/);
    expect(DELAR).not.toContain("import('@/app/planering/ObjektValjare')");
  });

  it('delar som nås från körvy/maskinläge är medvetet statiska (annars laddas de först när föraren behöver dem)', () => {
    for (const namn of ['BrandriskPanel', 'KorordningPanel', 'SnitselPanel', 'YtaSparLista', 'AvvikelseFlode']) {
      expect(KARNA).not.toMatch(new RegExp(`const ${namn} = dynamic\\(`));
    }
  });
});
