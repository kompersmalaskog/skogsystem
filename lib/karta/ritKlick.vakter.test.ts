// Sidans koppling till ritverktygens tryckhanterare (steg 2B-6a): ingen egen kopia av hanterarens grenar kvar i effekten, och indatat är det originalet läste.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const rot = join(__dirname, '..', '..');
const page = readFileSync(join(rot, 'components/planering/PlannerKarna.tsx'), 'utf8');
const klick = readFileSync(join(rot, 'lib/karta/ritKlick.ts'), 'utf8');

describe('sidan använder skapaRitKlick', () => {
  it('trycket på kartan byggs av skapaRitKlick och märks för ritläget', () => {
    expect(page).toContain("lib/karta/ritKlick'");
    expect(page).toContain('const onClick = tillatIRitlage(skapaRitKlick({');
  });
  it('de tvåtrycks-pilarna (kör upp, fällträd) skickas in, inte hårdkodas i hanteraren', () => {
    expect(page).toContain('tvaTryckTyper: [KORUPP_TYP, TRAD_TYP]');
    expect(klick).not.toContain('KORUPP_TYP');
    expect(klick).not.toContain('TRAD_TYP');
  });
  it('de gamla literalerna ligger inte kvar i sidan', () => {
    expect(page).not.toContain('Startades flytten från kartan? Stanna kvar där så man ser märket flytta.');
    expect(page).not.toContain('EN väg för all symbolplacering (körvyns räknare, plusraden, långtryck, tryck på kartan)');
    expect(page).not.toContain('placeraSymbolRef.current?.(selectedSymbol, lngLat.lat, lngLat.lng)');
    expect(page).not.toContain('Klick-till-punkt hanteras inte här längre');
    expect(page).not.toContain('arrowType === KORUPP_TYP || arrowType === TRAD_TYP');
  });
  it('hanteraren är fortfarande märkt tillatIRitlage — annars tystas den av ritlägesspärren', () => {
    expect(page).toMatch(/const onClick = tillatIRitlage\(skapaRitKlick\(/);
    expect(page).toContain("map.on('click', onClick)");
  });
  it('hanteraren är ren: inget React, ingen egen kartinstans, inget som skriver direkt mot databasen', () => {
    expect(klick).not.toMatch(/from 'react'|useState|useEffect|useRef/);
    expect(klick).not.toMatch(/mapInstanceRef|supabase/);
  });
});
