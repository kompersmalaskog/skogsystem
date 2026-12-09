// Mutationskontroll för ritverktygens pekarkoppling (uppdelningens steg 2B-6b): varje skydd ska bli RÖTT när EN sak ändras. Motorn: scripts/mutationsmotor.mjs.
//
// Kör:  node scripts/mutationskontroll-ritpekare.mjs   (EN tung körning åt gången)
import { kor } from "./mutationsmotor.mjs";

const PEK = "lib/karta/ritPekare.ts";
const SIDA = "app/planering/page.tsx";
const TESTER = ["lib/karta/ritPekare.test.ts", "lib/karta/ritPekare.vakter.test.ts", "lib/ritaPunkter.test.ts", "lib/ritlageSparr.vakter.test.ts", "lib/karta/ritning.vakter.test.ts"];

const M = [
  // ── nedtryck ──
  ["högerklick startar ritning", "if ('button' in e && e.button !== 0) return;", "", PEK],
  ["nedtryck utanför ritläge startar ritning", "const onPointerDown = (e: MouseEvent | TouchEvent) => {\n    if (!isDrawingMode) return;", "const onPointerDown = (e: MouseEvent | TouchEvent) => {", PEK],
  ["kartdragningen stängs inte under ritning", "map.dragPan.disable();", "", PEK],
  ["ritar-läget sätts inte vid nedtryck", "map.dragPan.disable();\n    setIsDrawing(true);", "map.dragPan.disable();", PEK],
  ["första fingret byts mot musens koordinat", "const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;\n    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;\n\n    freehandStartScreenRef", "const clientX = (e as any).clientX;\n    const clientY = (e as any).clientY;\n\n    freehandStartScreenRef", PEK],
  ["frihandens start tar inte med redan ritade punkter", "freehandCoordsRef.current = [...currentDrawCoords, coord];", "freehandCoordsRef.current = [coord];", PEK],
  ["canvas-förskjutningen glöms", "map.unproject([clientX - rect.left, clientY - rect.top])", "map.unproject([clientX, clientY])", PEK],

  // ── rörelse ──
  ["frihand aktiveras redan vid 1 px", "if (!freehandActiveRef.current && startDx < 5 && startDy < 5) return;", "if (!freehandActiveRef.current && startDx < 1 && startDy < 1) return;", PEK],
  ["rörelse utan nedtryckt knapp räknas", "if ('buttons' in e && e.buttons === 0) return;", "", PEK],
  ["samplingen sker inte var 2:a px", "if (dist < 2) return;", "if (dist < 0) return;", PEK],
  ["förhandsvisningen uppdateras inte under draget", "frihandsForhandsvisning(map, freehandCoordsRef.current, arPolygonRitning(isZoneMode, isDrawMode, drawType));", "", PEK],
  ["rörelse utan startad ritning räknas", "if (!freehandCoordsRef.current.length || !isDrawingMode) return;", "if (!isDrawingMode) return;", PEK],

  // ── släpp ──
  ["kartdragningen sätts inte på igen vid släpp", "// Återaktivera map drag\n    map.dragPan.enable();", "", PEK],
  ["frihanden förenklas med fel tolerans", "simplifyCoords(coords, 0.00002)", "simplifyCoords(coords, 0.0002)", PEK],
  ["frihand pausar inte ritningen", "setDrawPaused(true);", "", PEK],
  ["frihandens historik saknas (↩)", "setRitaHistoria(h => [...h, currentDrawCoords]);   // ↩ tar bort hela draget", "", PEK],
  ["autostängning gäller även linjer", "const shouldClose = arPolygonRitning(isZoneMode, isDrawMode, drawType);\n      if (shouldClose && simplified.length >= 3) {", "const shouldClose = true;\n      if (shouldClose && simplified.length >= 3) {", PEK],
  ["autostängningen kräver inte tre punkter", "if (shouldClose && simplified.length >= 3) {", "if (shouldClose && simplified.length >= 1) {", PEK],
  ["kort tryck lägger inte till punkten", "setCurrentDrawCoords([...currentDrawCoords, lastCoord]);", "", PEK],
  ["dubbelhändelsen ger en andra punkt", "if (arDubbeltryck(senasteTryckRef.current, detta)) return;", "", PEK],
  ["senaste tryck sparas inte", "senasteTryckRef.current = detta;", "", PEK],
  ["tryck nära första punkten stänger inte ytan", "const closed = [...currentDrawCoords, currentDrawCoords[0]];", "const closed = [...currentDrawCoords];", PEK],
  ["släpp utanför ritläge räknas", "const onPointerUp = (e: MouseEvent | TouchEvent) => {\n    if (!isDrawingMode) return;", "const onPointerUp = (e: MouseEvent | TouchEvent) => {", PEK],

  // ── mus/touch ──
  ["emulerad mus släpps igenom vid nedtryck", "const onMouseDownRita = (e: MouseEvent) => { if (arEmuleradMus(Date.now(), senasteTouchRef.current)) return; onPointerDown(e); };", "const onMouseDownRita = (e: MouseEvent) => { onPointerDown(e); };", PEK],
  ["emulerad mus släpps igenom vid släpp", "const onMouseUpRita = (e: MouseEvent) => { if (arEmuleradMus(Date.now(), senasteTouchRef.current)) return; onPointerUp(e); };", "const onMouseUpRita = (e: MouseEvent) => { onPointerUp(e); };", PEK],
  ["touch sätter inte tidsstämpeln vid start", "const onTouchStartRita = (e: TouchEvent) => { senasteTouchRef.current = Date.now(); onPointerDown(e); };", "const onTouchStartRita = (e: TouchEvent) => { onPointerDown(e); };", PEK],
  ["touch sätter inte tidsstämpeln vid slut", "const onTouchEndRita = (e: TouchEvent) => { senasteTouchRef.current = Date.now(); onPointerUp(e); };", "const onTouchEndRita = (e: TouchEvent) => { onPointerUp(e); };", PEK],

  // ── dubbelklick ──
  ["dubbelklick stoppar inte standardåtgärden", "e.preventDefault();\n    if (currentDrawCoords.length >= 2) {", "if (currentDrawCoords.length >= 2) {", PEK],
  ["dubbelklick avslutar med en enda punkt", "if (currentDrawCoords.length >= 2) {\n      const shouldClose", "if (currentDrawCoords.length >= 1) {\n      const shouldClose", PEK],
  ["dubbelklick sluter även linjer", "const finalCoords = slutaRitning(currentDrawCoords, shouldClose);", "const finalCoords = slutaRitning(currentDrawCoords, true);", PEK],
  ["dubbelklick räknas utanför ritläge", "const onDblClick = tillatIRitlage((e: any) => {\n    if (!isDrawingMode) return;", "const onDblClick = tillatIRitlage((e: any) => {", PEK],
  ["dubbelklicket är inte märkt för ritläget", "const onDblClick = tillatIRitlage((e: any) => {", "const onDblClick = ((e: any) => {", PEK],

  // ── dubbelklickszoom och registrering ──
  ["dubbelklickszoomen stängs inte av under ritning", "map.doubleClickZoom.disable();", "", PEK],
  ["dubbelklickszoomen slås inte på utanför ritning", "map.doubleClickZoom.enable();", "", PEK],
  ["DOM-lyssnare registreras även utanför ritläge", "  // Registrera DOM events för freehand drawing\n  if (isDrawingMode) {", "  // Registrera DOM events för freehand drawing\n  if (true) {", PEK],
  ["touchstart är inte passiv", "canvas.addEventListener('touchstart', onTouchStartRita, { passive: true });", "canvas.addEventListener('touchstart', onTouchStartRita);", PEK],
  ["städningen tar inte bort musens släpp-lyssnare", "document.removeEventListener('mouseup', onMouseUpRita);", "", PEK],
  ["städningen tar inte bort kartans dblclick", "map.off('dblclick', onDblClick);", "", PEK],
  ["städningen sätter inte på kartdragningen", "if (map.dragPan) map.dragPan.enable();", "", PEK],

  // ── sidans koppling ──
  ["sidan städar inte pekarkopplingen", "      avkoppla();\n      canvasContainer.style.removeProperty('cursor');", "      canvasContainer.style.removeProperty('cursor');", SIDA],
  ["sidan skickar inte in tryckhanteraren", "map, canvas, onClick, isDrawingMode,", "map, canvas, onClick: () => {}, isDrawingMode,", SIDA],
  ["sidan skickar inte in aktuella punkter", "isDrawingMode, isDrawMode, isZoneMode, drawType, currentDrawCoords,\n      freehandStartScreenRef", "isDrawingMode, isDrawMode, isZoneMode, drawType, currentDrawCoords: [],\n      freehandStartScreenRef", SIDA],
];

kor({ filer: [PEK, SIDA], tester: TESTER, standardFil: PEK, mutationer: M });
