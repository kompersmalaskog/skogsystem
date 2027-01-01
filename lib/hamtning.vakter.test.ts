// Källvakter för "markeringar får aldrig utebli tyst" (2026-12-03). De faller om någon tar bort återförsöken, loggningen eller raden — det som
// hamnade i prod som tomma kartor när auth-låset avbröt första hämtningen.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { KORVY_KORT_KALLA } from '@/lib/testStod/korvyKortKalla';

const las = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');
const sida = las('components/planering/PlannerKarna.tsx') + '\n' + KORVY_KORT_KALLA;
const hook = las('lib/hooks/useMarkeringarSynk.ts');
const ko = las('lib/markeringSynkKo.ts');
const kon = las('lib/markeringSynk.ts');

describe('markeringshämtningen', () => {
  it('sidans läsning tar om en abort direkt och KASTAR resten (hooken försöker igen) — aldrig ett tyst null', () => {
    const i = sida.indexOf("from('planering_markeringar').select('marker_id, data')");
    expect(i).toBeGreaterThan(0);
    const bit = sida.slice(i - 200, i + 400);
    expect(bit).toContain('medAbortRetry');
    expect(bit).toContain('throw error');
    expect(bit).not.toMatch(/return null/);
  });
  it('hooken har återförsök med backoff, loggar och exponerar laddarInte efter 10 s', () => {
    expect(hook).toContain('hamtningBackoffMs');
    expect(hook).toContain("'markeringar:fel'");
    expect(hook).toContain("'markeringar:ok'");
    expect(hook).toContain("'markeringar:ok-efter-retry'");
    expect(hook).toContain("'markeringar:saknas-10s'");
    expect(hook).toContain('MARKERINGAR_LADDAR_INTE_MS = 10_000');
    expect(hook).toContain('laddarInte');
  });
  it('sidan visar raden när markeringarna inte laddats (och flyttar korten under den)', () => {
    expect(sida).toContain('markeringarLaddarInte');
    expect(sida).toContain('markeringar-saknas-rad');
    expect(sida).toContain('markeringarSaknasText(');
    expect(sida).not.toContain('${vidaFel.fel ? VIDA_RAD_HOJD_PX + AVSTAND.s : 0}px');   // alla fyra ställen använder radOverstPx
    // Själva inkopplingen: raden visas när körvyn är på och markeringarna inte laddats, och alla kort under flyttas ner med radens höjd.
    expect(sida).toContain('const markSaknasVisas = korvyActive && markeringarLaddarInte;');
    expect(sida).toContain('const radOverstPx = vidaRadH + (markSaknasVisas ? VIDA_RAD_HOJD_PX + AVSTAND.s : 0);');
    expect(sida).toContain('{markSaknasVisas && (');
  });
});

describe('skickandet', () => {
  it('serverns tider, upsert och delete tar om en abort direkt och loggar fel och lyckad sändning', () => {
    expect((ko.match(/medAbortRetry\(/g) ?? []).length).toBeGreaterThanOrEqual(3);
    expect(ko).toContain("'skicka-markering:fel'");
    expect(ko).toContain("'skicka-markering:ok'");
  });
  it('kön väcker sig själv efter backoff (en ny symbol väntar inte på nästa 20 s-trigger)', () => {
    expect(kon).toContain('planeraNasta');
    expect(kon).toContain('.then(() => planeraNasta())');
    expect(kon).toMatch(/synkBackoffMs = .*2_000/);
  });
});

describe('övriga hämtningar som träffades av samma abort', () => {
  it('planspår, klar-ytor och förslag går genom hamtaMedBackoff', () => {
    expect(sida).toContain("hamtaMedBackoff('planspar'");
    expect(sida).toContain("hamtaMedBackoff('klart-ytor'");
    expect(las('lib/skordarForslag.ts')).toContain("hamtaMedBackoff('foresla_skordarobjekt'");
  });
});
