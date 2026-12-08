// RITVERKTYGEN — de rena delarna (uppdelningen, steg 2B-5). Flyttat ordagrant ur app/planering/page.tsx; beteendet är oförändrat och låst av ritning.golden.test.ts
// (golden inspelad ur originalkoden före flytten).
//
//  • nyLinje / nyZon / nyPil / nyGransOmrade bygger objektet som SPARAS (samma nycklar i samma ordning som förut — JSON:en är identisk),
//  • stangRitning avgör om en ritning är en yta (zon, eller linjetyp i POLYGON_LINE_TYPES) och tryck nära första punkten stänger den (FANG_PX),
//  • uppdateraRitForhandsvisning / frihandsForhandsvisning / tomRitForhandsvisning skriver förhandsvisningen till kartans ritkällor.
// Sidan äger tillståndet (setMarkers, historik, kartinstansen) — här finns inget React och ingen egen kartinstans.
import { POLYGON_LINE_TYPES } from './linjer';
import { slutaRitning } from '../ritaPunkter';

type LngLat = [number, number];

/** Tryck/slut närmare än så här (skärmpixlar) första punkten stänger en yta. */
export const FANG_PX = 15;

/** Är det som ritas en YTA (zon, eller en linjetyp som sluts till polygon)? */
export function arPolygonRitning(isZoneMode: boolean, isDrawMode: boolean, drawType: string | null | undefined): boolean {
  return isZoneMode || (isDrawMode && POLYGON_LINE_TYPES.has(drawType || ''));
}

/** Ligger två skärmpunkter så nära varandra att det räknas som ett tryck på första punkten? (project = kartans map.project) */
export function narFirstaPunkten(project: (c: LngLat) => { x: number; y: number }, forsta: LngLat, annan: LngLat): boolean {
  const a = project(forsta);
  const b = project(annan);
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy) < FANG_PX;
}

/** Den ritade linjen som markering. Ordningen på nycklarna är den som alltid sparats. */
export function nyLinje(id: number, lineType: string, path: any[], opt: { farg?: string | null; gpsRecorded?: boolean } = {}): any {
  return {
    id,
    lineType,
    path,
    isLine: true,
    ...(opt.gpsRecorded ? { gpsRecorded: true } : {}),
    ...(lineType === 'mainRoad' && opt.farg ? { farg: opt.farg } : {}),
  };
}

/** Den ritade ytan (zonen) som markering. Gallringszonen bär trädslaget. */
export function nyZon(id: number, zoneType: string, path: any[], opt: { gallringTradslag?: string | null; gpsRecorded?: boolean } = {}): any {
  return {
    id,
    zoneType,
    ...(zoneType === 'gallring' && opt.gallringTradslag ? { tradslag: opt.gallringTradslag } : {}),
    path,
    isZone: true,
    ...(opt.gpsRecorded ? { gpsRecorded: true } : {}),
  };
}

/** Den enkla pilen (körriktning, fällriktning …) som sätts med ett tryck: geo sparas direkt, x/y behålls för bakåtkompatibilitet. */
export function nyPil(id: number, arrowType: string, svg: { x: number; y: number }, ll: { lat: number; lon: number }): any {
  return {
    id,
    arrowType,
    x: svg.x,
    y: svg.y,
    lng: ll.lon,
    lat: ll.lat,
    rotation: 0,
    angle: 0,
    isArrow: true,
  };
}

/** Eget område (traktgräns) med nummer, ritat eller gått med GPS. */
export function nyGransOmrade(id: number, nummer: any, path: any[], opt: { gpsRecorded?: boolean } = {}): any {
  return { id, isLine: true, lineType: 'boundary', nummer, path, ...(opt.gpsRecorded ? { gpsRecorded: true } : {}) };
}

/** Tömmer ritkällorna (förhandsvisningen). */
export function tomRitForhandsvisning(map: any): void {
  try {
    const s1 = map.getSource('drawing-source') as any;
    const s2 = map.getSource('drawing-points-source') as any;
    const s3 = map.getSource('drawing-close-source') as any;
    if (s1) s1.setData({ type: 'FeatureCollection', features: [] });
    if (s2) s2.setData({ type: 'FeatureCollection', features: [] });
    if (s3) s3.setData({ type: 'FeatureCollection', features: [] });
  } catch { /* ok */ }
}

/** Ritar förhandsvisningen av det som ritas: linje/yta, den streckade stängningslinjen och hörnpunkterna. polygon = arPolygonRitning(...). */
export function uppdateraRitForhandsvisning(map: any, currentDrawCoords: LngLat[], isPolygonType: boolean): void {
  try {
    const drawSrc = map.getSource('drawing-source') as any;
    const ptsSrc = map.getSource('drawing-points-source') as any;
    const closeSrc = map.getSource('drawing-close-source') as any;
    if (!drawSrc || !ptsSrc) return;

    if (currentDrawCoords.length < 2) {
      drawSrc.setData({ type: 'FeatureCollection', features: [] });
      if (closeSrc) closeSrc.setData({ type: 'FeatureCollection', features: [] });
      // Visa enskilda punkter
      if (currentDrawCoords.length === 1) {
        ptsSrc.setData({
          type: 'FeatureCollection',
          features: [{
            type: 'Feature',
            properties: {},
            geometry: { type: 'Point', coordinates: currentDrawCoords[0] }
          }]
        });
      } else {
        ptsSrc.setData({ type: 'FeatureCollection', features: [] });
      }
      return;
    }

    // Visa som polygon BARA för polygon-typer (boundary, nature, zoner)
    const showAsPolygon = isPolygonType && currentDrawCoords.length >= 3;
    const feature = {
      type: 'Feature' as const,
      properties: {},
      geometry: showAsPolygon ? {
        type: 'Polygon' as const,
        coordinates: [[...currentDrawCoords, currentDrawCoords[0]]]
      } : {
        type: 'LineString' as const,
        coordinates: currentDrawCoords
      }
    };
    drawSrc.setData({ type: 'FeatureCollection', features: [feature] });

    // Streckad stängningslinje (sista → första punkt) — bara för polygon-typer
    if (closeSrc && isPolygonType && currentDrawCoords.length >= 2) {
      closeSrc.setData({
        type: 'FeatureCollection',
        features: [{
          type: 'Feature',
          properties: {},
          geometry: {
            type: 'LineString',
            coordinates: [currentDrawCoords[currentDrawCoords.length - 1], currentDrawCoords[0]]
          }
        }]
      });
    } else if (closeSrc) {
      closeSrc.setData({ type: 'FeatureCollection', features: [] });
    }

    // Ritpunkter (vertices)
    const pointFeatures = currentDrawCoords.map((coord, i) => ({
      type: 'Feature' as const,
      properties: { index: i },
      geometry: { type: 'Point' as const, coordinates: coord }
    }));
    ptsSrc.setData({ type: 'FeatureCollection', features: pointFeatures });
  } catch (e) { console.error('[MapLibre] drawing preview error:', e); }
}

/** Förhandsvisningen medan man drar med fingret (frihand): uppdaterar bara själva linjen, direkt via källan (snabbare än setState per punkt). */
export function frihandsForhandsvisning(map: any, coords: LngLat[], isPolygonType: boolean): void {
  try {
    const drawSrc = map.getSource('drawing-source') as any;
    if (drawSrc && coords.length >= 2) {
      // Visa som polygon BARA för polygon-typer (boundary, nature, zoner)
      const showAsPolygon = isPolygonType && coords.length >= 3;
      drawSrc.setData({
        type: 'FeatureCollection',
        features: [{
          type: 'Feature',
          properties: {},
          geometry: showAsPolygon
            ? { type: 'Polygon', coordinates: [[...coords, coords[0]]] }
            : { type: 'LineString', coordinates: coords },
        }],
      });
    }
  } catch { /* source not ready */ }
}

/** Allt `skapaRitAvslut` läser ur sidan: det aktuella ritläget och sidans tillståndssättare. Sidan bygger objektet om vid varje rendering (som funktionerna alltid gjort). */
export interface RitAvslutIn {
  drawType: string | null; drawFarg: string | null; zoneType: string | null; gallringTradslag: string | null;
  currentDrawCoords: LngLat[]; currentPath: any[]; markers: any[];
  latLonToSvg: (lat: number, lon: number) => any;
  saveToHistory: (m: any[]) => void; setMarkers: (fn: (prev: any[]) => any[]) => void;
  clearDrawingPreview: () => void; setCurrentDrawCoords: (c: LngLat[]) => void; setCurrentPath: (p: any[]) => void;
  setIsDrawMode: (b: boolean) => void; setDrawType: (t: string | null) => void; setIsDrawing: (b: boolean) => void; setDrawPaused: (b: boolean) => void;
  setIsZoneMode: (b: boolean) => void; setZoneType: (t: string | null) => void; setGallringTradslag: (t: string | null) => void;
}

/** Avslutar en ritning: linjen/ytan sparas som markering och ritläget nollställs. Ordagrant det sidan hade (finishLineFromCoords, finishZoneFromCoords, finishLine, finishZone). */
export function skapaRitAvslut(h: RitAvslutIn) {
  const { drawType, drawFarg, zoneType, gallringTradslag, currentDrawCoords, currentPath, markers, latLonToSvg, saveToHistory, setMarkers, clearDrawingPreview,
    setCurrentDrawCoords, setCurrentPath, setIsDrawMode, setDrawType, setIsDrawing, setDrawPaused, setIsZoneMode, setZoneType, setGallringTradslag } = h;

  const finishLineFromCoords = (coords: [number, number][]) => {
    if (coords.length > 1 && drawType) {
      saveToHistory([...markers]);
      const svgPath = coords.map(([lng, lat]) => latLonToSvg(lat, lng));
      const newLine = nyLinje(Date.now(), drawType, svgPath, { farg: drawFarg });
      setMarkers((prev: any[]) => [...prev, newLine]);
    }
    clearDrawingPreview();
    setCurrentDrawCoords([]);
    setCurrentPath([]);
    setIsDrawMode(false);
    setDrawType(null);
    setIsDrawing(false);
    setDrawPaused(false);
  };

  const finishZoneFromCoords = (coords: [number, number][]) => {
    if (coords.length > 2 && zoneType) {
      saveToHistory([...markers]);
      const svgPath = coords.map(([lng, lat]) => latLonToSvg(lat, lng));
      const newZone = nyZon(Date.now(), zoneType, svgPath, { gallringTradslag });
      setMarkers((prev: any[]) => [...prev, newZone]);
    }
    clearDrawingPreview();
    setCurrentDrawCoords([]);
    setCurrentPath([]);
    setIsZoneMode(false);
    setZoneType(null);
    setGallringTradslag(null);
    setIsDrawing(false);
    setDrawPaused(false);
  };

  const finishLine = () => {
    // Använd MapLibre-coords om de finns, annars SVG-coords
    if (currentDrawCoords.length > 1 && drawType) {
      const shouldClose = POLYGON_LINE_TYPES.has(drawType) && currentDrawCoords.length >= 3;
      finishLineFromCoords(slutaRitning(currentDrawCoords, shouldClose));   // exakt de tryckta punkterna — ingen utjämning
      return;
    }
    if (currentPath.length > 1 && drawType) {
      saveToHistory([...markers]);
      const newLine = nyLinje(Date.now(), drawType, [...currentPath], { farg: drawFarg });
      setMarkers((prev: any[]) => [...prev, newLine]);
    }
    setCurrentPath([]);
    setCurrentDrawCoords([]);
    setIsDrawMode(false);
    setDrawType(null);
    setIsDrawing(false);
    setDrawPaused(false);
  };

  const finishZone = () => {
    // Använd MapLibre-coords om de finns, annars SVG-coords
    if (currentDrawCoords.length > 2 && zoneType) {
      finishZoneFromCoords(slutaRitning(currentDrawCoords, true));   // hörn exakt där man tryckte + första punkten sist — ingen utjämning, för alla zontyper
      return;
    }
    if (currentPath.length > 2 && zoneType) {
      saveToHistory([...markers]);
      const newZone = nyZon(Date.now(), zoneType, [...currentPath], { gallringTradslag });
      setMarkers((prev: any[]) => [...prev, newZone]);
    }
    setCurrentPath([]);
    setCurrentDrawCoords([]);
    setIsZoneMode(false);
    setZoneType(null);
    setGallringTradslag(null);
    setIsDrawing(false);
    setDrawPaused(false);
  };

  return { finishLineFromCoords, finishZoneFromCoords, finishLine, finishZone };
}
