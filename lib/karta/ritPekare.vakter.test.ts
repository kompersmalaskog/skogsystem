// Sidans koppling till ritverktygens pekare (steg 2B-6b): ingen egen kopia av frihand/dubbelklick/registrering kvar i effekten, och indatat är det originalet läste.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const rot = join(__dirname, '..', '..');
const page = readFileSync(join(rot, 'components/planering/PlannerKarna.tsx'), 'utf8');
const pekare = readFileSync(join(rot, 'lib/karta/ritPekare.ts'), 'utf8');

describe('sidan använder kopplaRitPekare', () => {
  it('registreringen går via kopplaRitPekare och städningen anropas i effektens cleanup', () => {
    expect(page).toContain("lib/karta/ritPekare'");
    expect(page).toContain('const avkoppla = kopplaRitPekare({');
    expect(page).toMatch(/return \(\) => \{\n\s+avkoppla\(\);\n\s+canvasContainer\.style\.removeProperty\('cursor'\);/);
  });
  it('tryckhanteraren skickas in märkt för ritläget (annars tystas den av spärren)', () => {
    expect(page).toMatch(/const onClick = tillatIRitlage\(skapaRitKlick\(/);
    expect(page).toMatch(/kopplaRitPekare\(\{\n\s+map, canvas, onClick,/);
    expect(page).toContain('isDrawingMode, isDrawMode, isZoneMode, drawType, currentDrawCoords,\n');
  });
  it('de gamla literalerna ligger inte kvar i sidan', () => {
    for (const lit of ['const onPointerDown = (e: MouseEvent | TouchEvent) =>', 'const onTouchStartRita', 'const onDblClick = tillatIRitlage', "map.on('dblclick'", "canvas.addEventListener('mousedown'", "document.addEventListener('touchend', onTouchEndRita", 'if (isDrawingMode) {\n    map.doubleClickZoom.disable();', 'Säkerställ att dragPan är aktiverad vid cleanup', 'freehandCoordsRef.current.push(coord)']) {
      expect(page, lit).not.toContain(lit);
    }
  });
  it('effektens beroendelista är oförändrad', () => {
    expect(page).toContain('}, [isDrawMode, isZoneMode, selectedSymbol, isArrowMode, arrowType, mapLibreReady, markerMenuOpen, currentDrawCoords, larmPlacering]); // eslint-disable-line react-hooks/exhaustive-deps');
  });
});

describe('pekarkopplingen är ren', () => {
  it('inget React, ingen egen kartinstans, inget som skriver direkt mot databasen', () => {
    expect(pekare).not.toMatch(/from 'react'|useState|useEffect|useRef/);
    expect(pekare).not.toMatch(/mapInstanceRef|supabase/);
  });
  it('registreringen och städningen är varandras spegelbild', () => {
    for (const par of [["map.on('click', onClick)", "map.off('click', onClick)"], ["map.on('dblclick', onDblClick)", "map.off('dblclick', onDblClick)"],
      ["canvas.addEventListener('mousedown', onMouseDownRita)", "canvas.removeEventListener('mousedown', onMouseDownRita)"], ["canvas.addEventListener('touchstart', onTouchStartRita, { passive: true })", "canvas.removeEventListener('touchstart', onTouchStartRita)"],
      ["document.addEventListener('mousemove', onPointerMove)", "document.removeEventListener('mousemove', onPointerMove)"], ["document.addEventListener('touchmove', onPointerMove, { passive: true })", "document.removeEventListener('touchmove', onPointerMove)"],
      ["document.addEventListener('mouseup', onMouseUpRita)", "document.removeEventListener('mouseup', onMouseUpRita)"], ["document.addEventListener('touchend', onTouchEndRita)", "document.removeEventListener('touchend', onTouchEndRita)"]]) {
      expect(pekare, par[0]).toContain(par[0]);
      expect(pekare, par[1]).toContain(par[1]);
    }
  });
});
