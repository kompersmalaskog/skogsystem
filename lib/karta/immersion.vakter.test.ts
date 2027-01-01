// Källvakt för uppdelningen steg 4E: körvyns/planeringens engångsadditioner av källor och lager bor i lib/karta/immersionLager.ts;
// effekten med `[mapLibreReady]` stannar i sidan (och ropar setHyttsparBasVersion efteråt, så hyttspårets källor ritas om).
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { IMMERSION_KALLA } from '../testStod/immersionKalla';

const page = readFileSync(new URL('../../components/planering/PlannerKarna.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

describe('steg 4E — immersion-setupen ligger i lib/karta/immersionLager', () => {
  it('sidan importerar och anropar funktionen i effekten, och ritar om hyttspåret efteråt', () => {
    expect(page).toContain("import { laggTillImmersionLager } from '../../lib/karta/immersionLager'");
    const a = page.indexOf('// === KÖRVY 3D-IMMERSION: setup engångsadditioner av sources/layers ===');
    const b = page.indexOf('}, [mapLibreReady]);', a);
    expect(a).toBeGreaterThan(0);
    const eff = page.slice(a, b);
    expect(eff).toContain('if (!map || !mapLibreReady) return;');
    expect(eff.indexOf('laggTillImmersionLager(map);')).toBeGreaterThan(0);
    expect(eff.indexOf('setHyttsparBasVersion(v => v + 1);')).toBeGreaterThan(eff.indexOf('laggTillImmersionLager(map);'));
    expect(eff.split('\n').length).toBeLessThan(15);
  });
  it('inga addSource/addLayer för körvyns lager kvar i sidan', () => {
    for (const s of ["'gps-cone-source'", "'maskin-halo'", "'bg-korvy'", "'hyttspar-hist-casing'", "'planspar-${roll}-casing'", "'lm-skuggning-source'", "'larm-ring-source'"]) expect(page, s).not.toContain(s);
  });
  it('funktionen innehåller allt och ingen React', () => {
    for (const s of ["'gps-cone-source'", "'maskin-halo'", "'bg-korvy'", "'hyttspar-hist-casing'", 'planspar-${roll}-casing', "'lm-skuggning-source'", "'larm-ring-source'", 'laggTillHogPrickar(map)', 'pulsLagerSpecar()', 'fallningLagerSpecar()']) expect(IMMERSION_KALLA, s).toContain(s);
    expect(IMMERSION_KALLA).not.toMatch(/use(State|Effect|Ref|Memo|Callback)\(/);
    expect(IMMERSION_KALLA).not.toMatch(/supabase|fetch\(/);
  });
});
