// RITVERKTYGENS HÄNDELSEKOPPLING, del 2 (uppdelningen, steg 2B-6b): frihandens pekarhanterare, dubbelklicket, dragPan-/dubbelklickszoom-växlingen och registreringen/städningen på kartan och i dokumentet.
// Flyttat ordagrant ur components/planering/PlannerKarna.tsx (effekten "MapLibre: Ritverktyg"); beteendet är oförändrat och låst av golden inspelad i riktig Chromium (mus och touch) före flytten.
// Sidan äger tillståndet — här finns inget React. Funktionen tar kartan och sidans läge/sättare, registrerar allt och returnerar en städfunktion.
import { slutaRitning, arEmuleradMus, arDubbeltryck, type TryckPunkt } from '../ritaPunkter';
import { tillatIRitlage } from '../ritlageSparr';
import { arPolygonRitning, narFirstaPunkten, frihandsForhandsvisning } from './ritning';

type LngLat = [number, number];

/** Allt pekarkopplingen läser ur sidan: kartan, det aktuella ritläget och sidans tillståndssättare. Sidan bygger objektet på nytt vid varje körning av effekten (som hanterarna alltid läst sitt läge). */
export interface RitPekareIn {
  map: any;
  canvas: HTMLCanvasElement;
  /** Tryckhanteraren för kartans 'click' (redan märkt med tillatIRitlage av sidan, byggd av skapaRitKlick). */
  onClick: (e: any) => void;
  isDrawingMode: boolean;
  isDrawMode: boolean;
  isZoneMode: boolean;
  drawType: string | null | undefined;
  currentDrawCoords: LngLat[];
  freehandStartScreenRef: { current: { x: number; y: number } };
  freehandActiveRef: { current: boolean };
  freehandCoordsRef: { current: LngLat[] };
  senasteTryckRef: { current: TryckPunkt | null };
  senasteTouchRef: { current: number };
  simplifyCoords: (coords: LngLat[], tolerance: number) => LngLat[];
  finishLineFromCoords: (coords: LngLat[]) => void;
  finishZoneFromCoords: (coords: LngLat[]) => void;
  setIsDrawing: (b: boolean) => void;
  setRitaHistoria: (f: (h: LngLat[][]) => LngLat[][]) => void;
  setCurrentDrawCoords: (c: LngLat[]) => void;
  setDrawPaused: (b: boolean) => void;
}

/** Registrerar ritverktygens pekare: kartans click och dblclick, och (bara i ritläge) mus och touch för frihand. Returnerar städningen som tar bort allt igen och sätter på kartdragningen. */
export function kopplaRitPekare(h: RitPekareIn): () => void {
  const { map, canvas, onClick, isDrawingMode, isDrawMode, isZoneMode, drawType, currentDrawCoords, freehandStartScreenRef, freehandActiveRef, freehandCoordsRef,
    senasteTryckRef, senasteTouchRef, simplifyCoords, finishLineFromCoords, finishZoneFromCoords, setIsDrawing, setRitaHistoria, setCurrentDrawCoords, setDrawPaused } = h;

  // --- Freehand drawing via DOM events ---
  let lastScreenX = 0;
  let lastScreenY = 0;

  const screenToLngLat = (clientX: number, clientY: number): [number, number] => {
    const rect = canvas.getBoundingClientRect();
    const pt = map.unproject([clientX - rect.left, clientY - rect.top]);
    return [pt.lng, pt.lat];
  };

  const onPointerDown = (e: MouseEvent | TouchEvent) => {
    if (!isDrawingMode) return;
    // Bara vänsterklick (touch räknas alltid)
    if ('button' in e && e.button !== 0) return;

    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;

    freehandStartScreenRef.current = { x: clientX, y: clientY };
    freehandActiveRef.current = false; // Blir true om man drar > 5px
    lastScreenX = clientX;
    lastScreenY = clientY;

    // Starta freehand-koordinater med nuvarande + ny punkt
    const coord = screenToLngLat(clientX, clientY);
    freehandCoordsRef.current = [...currentDrawCoords, coord];

    // Disable map drag under ritning
    map.dragPan.disable();
    setIsDrawing(true);
  };

  const onPointerMove = (e: MouseEvent | TouchEvent) => {
    if (!freehandCoordsRef.current.length || !isDrawingMode) return;
    // Kolla att vi fortfarande håller ner (kan missa mouseup om man lämnar fönstret)
    if ('buttons' in e && e.buttons === 0) return;

    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;

    // Kolla om vi har rört oss tillräckligt för att aktivera freehand
    const startDx = Math.abs(clientX - freehandStartScreenRef.current.x);
    const startDy = Math.abs(clientY - freehandStartScreenRef.current.y);
    if (!freehandActiveRef.current && startDx < 5 && startDy < 5) return;
    freehandActiveRef.current = true;

    // Sampla var ~2px skärmavstånd
    const dx = clientX - lastScreenX;
    const dy = clientY - lastScreenY;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist < 2) return;

    lastScreenX = clientX;
    lastScreenY = clientY;
    const coord = screenToLngLat(clientX, clientY);
    freehandCoordsRef.current.push(coord);

    // Uppdatera GeoJSON preview direkt via source (snabbare än setState varje punkt)
    frihandsForhandsvisning(map, freehandCoordsRef.current, arPolygonRitning(isZoneMode, isDrawMode, drawType));
  };

  const onPointerUp = (e: MouseEvent | TouchEvent) => {
    if (!isDrawingMode) return;
    const wasFreehand = freehandActiveRef.current;
    const coords = [...freehandCoordsRef.current];
    freehandActiveRef.current = false;
    freehandCoordsRef.current = [];

    // Återaktivera map drag
    map.dragPan.enable();
    setIsDrawing(false);

    if (wasFreehand && coords.length >= 2) {
      // Freehand: ackumulera punkter i currentDrawCoords (pausa, inte avsluta)
      const simplified = simplifyCoords(coords, 0.00002);

      // Snap-to-start: auto-close om freehand slutar nära startpunkten
      const shouldClose = arPolygonRitning(isZoneMode, isDrawMode, drawType);
      if (shouldClose && simplified.length >= 3) {
        if (narFirstaPunkten((c) => map.project(c as any), simplified[0], simplified[simplified.length - 1])) {
          const closed = [...simplified.slice(0, -1), simplified[0]];
          if (isDrawMode) finishLineFromCoords(slutaRitning(closed, true));
          if (isZoneMode) finishZoneFromCoords(slutaRitning(closed, true));
          return;
        }
      }

      setRitaHistoria(h => [...h, currentDrawCoords]);   // ↩ tar bort hela draget
      setCurrentDrawCoords(simplified);
      setDrawPaused(true);
    } else if (!wasFreehand && coords.length > 0) {
      // Kort klick (ingen drag) → lägg till punkt (punkt-för-punkt-läge). Ett tryck = EXAKT en punkt.
      const lastCoord = coords[coords.length - 1];
      const tryckPx = map.project(lastCoord as any);
      const detta: TryckPunkt = { x: tryckPx.x, y: tryckPx.y, tid: Date.now() };
      if (arDubbeltryck(senasteTryckRef.current, detta)) return;   // samma tryck igen (dubbelhändelse/dubbelklick) → aldrig en andra punkt
      senasteTryckRef.current = detta;
      const shouldClose = arPolygonRitning(isZoneMode, isDrawMode, drawType);

      // Klick nära första punkten → stäng polygon (bara för polygon-typer)
      if (shouldClose && currentDrawCoords.length >= 3) {
        if (narFirstaPunkten((c) => map.project(c as any), currentDrawCoords[0], lastCoord)) {
          const closed = [...currentDrawCoords, currentDrawCoords[0]];
          if (isDrawMode) finishLineFromCoords(slutaRitning(closed, true));
          if (isZoneMode) finishZoneFromCoords(slutaRitning(closed, true));
          return;
        }
      }
      setRitaHistoria(h => [...h, currentDrawCoords]);   // ↩ tar bort just den här punkten
      setCurrentDrawCoords([...currentDrawCoords, lastCoord]);
    }
  };

  const onTouchStartRita = (e: TouchEvent) => { senasteTouchRef.current = Date.now(); onPointerDown(e); };
  const onTouchEndRita = (e: TouchEvent) => { senasteTouchRef.current = Date.now(); onPointerUp(e); };
  const onMouseDownRita = (e: MouseEvent) => { if (arEmuleradMus(Date.now(), senasteTouchRef.current)) return; onPointerDown(e); };
  const onMouseUpRita = (e: MouseEvent) => { if (arEmuleradMus(Date.now(), senasteTouchRef.current)) return; onPointerUp(e); };

  // Dubbelklick → avsluta ritning (stäng polygon-typer)
  const onDblClick = tillatIRitlage((e: any) => {
    if (!isDrawingMode) return;
    e.preventDefault();
    if (currentDrawCoords.length >= 2) {
      const shouldClose = arPolygonRitning(isZoneMode, isDrawMode, drawType);
      // Punkterna sparas exakt som tryckta: ytor sluts med första punkten, linjer lämnas som de är. Ingen utjämning.
      const finalCoords = slutaRitning(currentDrawCoords, shouldClose);
      if (isDrawMode) finishLineFromCoords(finalCoords);
      if (isZoneMode) finishZoneFromCoords(finalCoords);
    }
  });

  // Under ritning: disable double-click zoom
  if (isDrawingMode) {
    map.doubleClickZoom.disable();
  } else {
    map.doubleClickZoom.enable();
  }

  // Registrera MapLibre click för symbol/pil och menystängning
  map.on('click', onClick);
  map.on('dblclick', onDblClick);

  // Registrera DOM events för freehand drawing
  if (isDrawingMode) {
    // En pekskärm skickar touchstart/touchend OCH sedan den emulerade musen (mousedown/mouseup) för samma tryck.
    // Lyssnade vi på båda lades varje hörn till två gånger. Touch sätter tidsstämpeln; musen ignoreras strax efter.
    canvas.addEventListener('mousedown', onMouseDownRita);
    canvas.addEventListener('touchstart', onTouchStartRita, { passive: true });
    document.addEventListener('mousemove', onPointerMove);
    document.addEventListener('touchmove', onPointerMove, { passive: true });
    document.addEventListener('mouseup', onMouseUpRita);
    document.addEventListener('touchend', onTouchEndRita);
  }

  return () => {
    map.off('click', onClick);
    map.off('dblclick', onDblClick);
    canvas.removeEventListener('mousedown', onMouseDownRita);
    canvas.removeEventListener('touchstart', onTouchStartRita);
    document.removeEventListener('mousemove', onPointerMove);
    document.removeEventListener('touchmove', onPointerMove);
    document.removeEventListener('mouseup', onMouseUpRita);
    document.removeEventListener('touchend', onTouchEndRita);
    // Säkerställ att dragPan är aktiverad vid cleanup
    if (map.dragPan) map.dragPan.enable();
  };
}
