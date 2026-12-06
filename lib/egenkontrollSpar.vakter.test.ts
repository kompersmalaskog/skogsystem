// KÄLLVAKTER för egenkontrollens hyttspår (2026-12-01, Martin: "det ska se ut som i planeringsvyn inget annat är du med").
//
// Varför källvakter: inkopplingen bor i `RundKarta.tsx` och `hamtaHyttspar`, och körs varken i jsdom (sidans render-tester stubbar
// kartan) eller i pixelmätningen (den ritar lagren, inte komponenten). Det som kan gå sönder TYST är precis det som var fel före:
// en egen stil i rundvyn, en egen utjämning som kortar spåret, en källa byggd per roll (då blir det ingen mittlinje och skotarens
// band läggs ovanpå skördarens), eller en mittlinje som tänds med skördaren ensam.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const las = (p: string) => readFileSync(p, 'utf8');
const KARTA = las('app/egenkontroll/RundKarta.tsx');
const KLIENT = las('lib/egenkontroll.ts');
const STIL = las('lib/egenkontrollkarta.ts');
const SIDA = las('app/egenkontroll/[objektId]/page.tsx');

describe('linjerna kommer ur körspårskedjan, inte ur den gamla utjämningen', () => {
  it('hamtaHyttspar ritar med korsparLinjer — SAMMA kedja som planeringen, körvyn och maskinläget', () => {
    expect(KLIENT).toContain('for (const linje of korsparLinjer(punkter)) {');
    expect(KLIENT).toContain("import { korsparLinjer } from './korspar';");
    // Den gamla kortade spåret 40–47 % (lib/korspar: "LÅS: talet räknas på rådata").
    expect(KLIENT, 'den gamla utjämningen är tillbaka i egenkontrollens läsning').not.toMatch(/hyttsparRitadeLinjer\(/);
    expect(KLIENT, 'den gamla utjämningen importeras igen').not.toMatch(/import \{[^}]*hyttsparRitadeLinjer/);
  });
});

describe('stilen är planeringsvyns — ingen egen i egenkontrollen', () => {
  it('sparLager delegerar till den delade byggaren (lib/korsparLager)', () => {
    expect(STIL).toContain("return korsparLager(SPAR_PREFIX, roll, SPAR_KALLA[roll], false);");
    // Ingen egen paint för spåret: färg, bredd och kant bor i lib/sparStil (kartSpar).
    const kropp = STIL.slice(STIL.indexOf('export function sparLager('), STIL.indexOf('export function sparLagerIdn('));
    for (const forbjudet of ['line-color', 'line-width', 'line-dasharray', 'sparStil(']) {
      expect(kropp, `sparLager sätter ${forbjudet} själv — stilen ska komma från lib/sparStil`).not.toContain(forbjudet);
    }
  });

  it('lagermenyns prick är den färg kartan FAKTISKT ritar — skotarens eget band är ljust, inte grönt', () => {
    expect(SIDA).toContain('rollFarg: { skordare: STRAK_FARG, skotare: UTE_FARG },');
    expect(SIDA).not.toMatch(/rollFarg: \{[^}]*ROLLFARG_SKOTARE/);
  });
});

describe('källorna och mittlinjen', () => {
  it('BÅDA rollerna byggs i ETT svep (sparKallor): delningen klar/ute kräver den andra rollens linjer', () => {
    expect(KARTA).toContain('const k = sparKallor(spar);');
    // Per roll med sparFeatures ger ingen mittlinje, och skotarens hela spår läggs ovanpå skördarens.
    expect(KARTA, 'sparGeo byggs per roll igen').not.toContain('sparFeatures(');
  });

  it('mittlinjen syns bara när BÅDA spåren är på — den säger "skotaren har kört i skördarens band"', () => {
    // (och inte medan förarlagret är tänt — det ersätter rollspåren)
    expect(KARTA).toContain("satt(SPAR_MITT_LAGER_ID, egnaVarden.ekSparSkordare === true && egnaVarden.ekSparSkotare === true && !forarePa);");
    // …och den ligger därför INTE i rollens egen radlista (annars tändes den med skördaren ensam).
    const idn = STIL.slice(STIL.indexOf('export function sparLagerIdn('), STIL.indexOf('export const VIDA_GRANS_KALLA'));
    expect(idn).toContain('return [id.kant, id.band];');
    expect(idn).not.toContain('id.mitt');
  });

  it('spåren läggs FÖRE kontrollpunkternas nummer — ett spår man tryckt fram döljer aldrig en punkt', () => {
    expect(KARTA).toContain("for (const spec of sparLager(roll)) laggTillLager(map, spec, 'ek-p-nummer');");
  });
});
