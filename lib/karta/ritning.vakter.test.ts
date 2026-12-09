// Ritverktygens rena delar (steg 2B-5): sidan äger inga egna kopior, och stängningsregeln (tryck nära första punkten) räknar som originalet.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FANG_PX, arPolygonRitning, narFirstaPunkten, skapaRitAvslut } from './ritning';

const rot = join(__dirname, '..', '..');
const page = readFileSync(join(rot, 'app/planering/page.tsx'), 'utf8');
const ritning = readFileSync(join(rot, 'lib/karta/ritning.ts'), 'utf8');

describe('sidan har inga egna kopior av ritverktygens rena delar', () => {
  it('byggarna och förhandsvisningen kommer från lib/karta/ritning', () => {
    expect(page).toContain("lib/karta/ritning'");
    for (const namn of ['skapaRitAvslut(', 'nyLinje(', 'nyZon(', 'nyGransOmrade(', 'arPolygonRitning(', 'narFirstaPunkten(', 'tomRitForhandsvisning(', 'uppdateraRitForhandsvisning(', 'frihandsForhandsvisning(']) {
      // narFirstaPunkten och frihandsForhandsvisning används av frihandens pekare, som sedan 2B-6b bor i lib/karta/ritPekare.ts
      expect(page + '\n' + readFileSync(join(rot, 'lib/karta/ritPekare.ts'), 'utf8'), namn).toContain(namn);
    }
  });
  it('de gamla literalerna ligger inte kvar i sidan', () => {
    expect(page).not.toMatch(/\nconst finishLineFromCoords\b/);
    expect(page).not.toMatch(/\nconst finishZoneFromCoords\b/);
    expect(page).not.toMatch(/\nconst finishLine\b/);
    expect(page).not.toMatch(/\nconst finishZone\b/);
    expect(page).not.toContain("getSource('drawing-source')");
    expect(page).not.toContain("getSource('drawing-points-source')");
    expect(page).not.toContain("getSource('drawing-close-source')");
    expect(page).not.toContain("lineType: 'boundary', nummer");
    expect(page).not.toContain('POLYGON_LINE_TYPES');
    expect(page).not.toMatch(/Math\.sqrt\(dx \* dx \+ dy \* dy\) < 15/);
    // ritade pilar byggs av nyPil — den enkla pilen (isArrow + arrowType + rotation 0) skrivs inte för hand i ritningen
    expect(page).not.toMatch(/arrowType, x: svgPos\.x/);
  });
  it('byggarna ligger i ritning.ts och sparar samma nycklar som förut', () => {
    expect(ritning).toContain("return { id, isLine: true, lineType: 'boundary', nummer, path,");
    expect(ritning).toContain("...(lineType === 'mainRoad' && opt.farg ? { farg: opt.farg } : {})");
    expect(ritning).toContain('isArrow: true,');
    expect(ritning).toContain('isZone: true');
  });
  it('sidans anrop är de som golden/originalet bygger på (fel parameter ger fel sparad JSON eller fel förhandsvisning)', () => {
    expect(page).toContain('uppdateraRitForhandsvisning(map, currentDrawCoords, arPolygonRitning(isZoneMode, isDrawMode, drawType));');
    const pekare = readFileSync(join(rot, 'lib/karta/ritPekare.ts'), 'utf8');   // frihandens pekare bor sedan 2B-6b i ritPekare.ts
    expect(pekare).toContain('frihandsForhandsvisning(map, freehandCoordsRef.current, arPolygonRitning(isZoneMode, isDrawMode, drawType));');
    expect(pekare).toContain('narFirstaPunkten((c) => map.project(c as any), simplified[0], simplified[simplified.length - 1])');
    expect(pekare).toContain('narFirstaPunkten((c) => map.project(c as any), currentDrawCoords[0], lastCoord)');
    expect(page).toContain('nyGransOmrade(Date.now(), numreringRef.current.nastaGransNr, r.ring, { gpsRecorded: true })');
    expect(page).toContain('nyZon(Date.now(), zt, r.ring, { gpsRecorded: true })');
    expect(readFileSync(join(rot, 'lib/karta/ritKlick.ts'), 'utf8')).toContain('nyPil(Date.now(), arrowType, svgPos, arrowLL)');
    expect(page).toContain('nyLinje(Date.now(), gpsLineType, [...gpsPathRef.current], { gpsRecorded: true, farg: gpsFargRef.current })');
    expect(page).toContain('nyLinje(Date.now(), currentLineType, [...gpsPathRef.current], { gpsRecorded: true, farg: gpsFargRef.current })');
    expect(page).toContain('tomRitForhandsvisning(map);');
  });
  it('avsluten går via slutaRitning (inga avslut utan dubblett-/stängningsregeln)', () => {
    expect((ritning.match(/slutaRitning\(/g) || []).length).toBeGreaterThanOrEqual(2);
  });
});

describe('narFirstaPunkten räknar som originalets avståndsregel', () => {
  const rak = (c: [number, number]) => ({ x: c[0], y: c[1] });
  // originalet: Math.sqrt(dx*dx + dy*dy) < 15 på kartans projekterade pixlar
  const original = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2) < 15;
  it('gränsen går vid 15 px (14,999 stänger, 15 gör det inte)', () => {
    expect(FANG_PX).toBe(15);
    expect(narFirstaPunkten(rak, [0, 0], [14.999, 0])).toBe(true);
    expect(narFirstaPunkten(rak, [0, 0], [15, 0])).toBe(false);
    expect(narFirstaPunkten(rak, [0, 0], [0, -14.999])).toBe(true);
    expect(narFirstaPunkten(rak, [0, 0], [10.6, 10.6])).toBe(true);    // diagonal 14,99
    expect(narFirstaPunkten(rak, [0, 0], [10.7, 10.7])).toBe(false);   // diagonal 15,13
  });
  it('ger samma svar som originalformeln över 20 000 slumpade par', () => {
    let s = 12345;
    const slump = () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
    for (let i = 0; i < 20000; i++) {
      const a: [number, number] = [slump() * 800, slump() * 800];
      const b: [number, number] = [a[0] + (slump() - 0.5) * 40, a[1] + (slump() - 0.5) * 40];
      expect(narFirstaPunkten(rak, a, b)).toBe(original(rak(a), rak(b)));
    }
  });
});

describe('arPolygonRitning', () => {
  it('zon är alltid yta; linje bara för boundary och nature', () => {
    expect(arPolygonRitning(true, false, null)).toBe(true);
    expect(arPolygonRitning(false, true, 'boundary')).toBe(true);
    expect(arPolygonRitning(false, true, 'nature')).toBe(true);
    expect(arPolygonRitning(false, true, 'mainRoad')).toBe(false);
    expect(arPolygonRitning(false, false, 'boundary')).toBe(false);
    expect(arPolygonRitning(false, true, undefined)).toBe(false);
  });
});

describe('avsluten sparar inget för för få punkter (som originalet)', () => {
  const bygg = (drawType: string | null, zoneType: string | null) => {
    const sparade: any[] = [];
    let historik = 0;
    const av = skapaRitAvslut({
      drawType, drawFarg: null, zoneType, gallringTradslag: null, currentDrawCoords: [], currentPath: [], markers: [],
      latLonToSvg: (lat: number, lng: number) => ({ x: lng, y: lat }), saveToHistory: () => { historik++; },
      setMarkers: (f: any) => { sparade.push(...f([])); }, clearDrawingPreview: () => {},
      setCurrentDrawCoords: () => {}, setCurrentPath: () => {}, setIsDrawMode: () => {}, setDrawType: () => {}, setIsDrawing: () => {}, setDrawPaused: () => {},
      setIsZoneMode: () => {}, setZoneType: () => {}, setGallringTradslag: () => {},
    } as any);
    return { av, sparade, historik: () => historik };
  };
  it('en linje kräver minst två punkter', () => {
    const a = bygg('mainRoad', null);
    a.av.finishLineFromCoords([[1, 1]]);
    expect(a.sparade).toEqual([]);
    expect(a.historik()).toBe(0);
    a.av.finishLineFromCoords([[1, 1], [2, 2]]);
    expect(a.sparade.length).toBe(1);
    expect(a.historik()).toBe(1);
  });
  it('en yta kräver minst tre punkter', () => {
    const a = bygg(null, 'wet');
    a.av.finishZoneFromCoords([[1, 1], [2, 2]]);
    expect(a.sparade).toEqual([]);
    a.av.finishZoneFromCoords([[1, 1], [2, 2], [1, 1]]);
    expect(a.sparade.length).toBe(1);
  });
});
