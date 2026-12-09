// RITVERKTYGENS HÄNDELSEKOPPLING, del 1 (uppdelningen, steg 2B-6a): vad ett tryck på kartan gör när ett ritläge (larmplats, symbol, pil) eller ingenting är på.
// Flyttat ordagrant ur app/planering/page.tsx (effekten "MapLibre: Ritverktyg"); beteendet är oförändrat och låst av golden inspelad i riktig Chromium före flytten.
// Sidan äger tillståndet — här finns inget React och ingen egen kartinstans. Funktionen bygger tryckhanteraren; sidan märker den med tillatIRitlage och lägger den på kartan.
import { nyPil } from './ritning';

type SvgPos = { x: number; y: number };

/** Allt tryckhanteraren läser ur sidan: det aktuella läget och sidans tillståndssättare. Sidan bygger objektet på nytt vid varje körning av effekten (som hanteraren alltid gjort). */
export interface RitKlickIn {
  larmPlacering: boolean;
  isDrawingMode: boolean;
  selectedSymbol: string | null;
  isArrowMode: boolean;
  arrowType: string | null;
  /** Pilar som sätts med TVÅ tryck (kör upp och backa, fällträd) tas inte här. */
  tvaTryckTyper: string[];
  markers: any[];
  markerMenuOpen: any;
  justEndedDrag: { current: boolean };
  larmPlaceringFromRef: { current: 'trakt' | 'karta' };
  placeraSymbolRef: { current: ((typ: string, lat: number, lon: number) => void) | null };
  latLonToSvg: (lat: number, lon: number) => SvgPos;
  svgToLatLon: (x: number, y: number) => { lat: number; lon: number };
  saveToHistory: (m: any[]) => void;
  setMarkers: (f: (prev: any[]) => any[]) => void;
  setInfoLarmLat: (s: string) => void;
  setInfoLarmLng: (s: string) => void;
  setInfoLarmKalla: (s: any) => void;
  setLarmPlacering: (b: boolean) => void;
  setTraktOpen: (b: boolean) => void;
  setIsArrowMode: (b: boolean) => void;
  setArrowType: (t: string | null) => void;
  setMarkerMenuOpen: (m: any) => void;
}

/** Tryckhanteraren för kartans 'click' i ritlägena. Sidan skickar den genom tillatIRitlage(...) innan den läggs på kartan. */
export function skapaRitKlick(h: RitKlickIn): (e: any) => void {
  const { larmPlacering, isDrawingMode, selectedSymbol, isArrowMode, arrowType, tvaTryckTyper, markers, markerMenuOpen, justEndedDrag, larmPlaceringFromRef, placeraSymbolRef,
    latLonToSvg, svgToLatLon, saveToHistory, setMarkers, setInfoLarmLat, setInfoLarmLng, setInfoLarmKalla, setLarmPlacering, setTraktOpen, setIsArrowMode, setArrowType, setMarkerMenuOpen } = h;
  return (e: any) => {
    if (larmPlacering) {
      const { lat, lng } = e.lngLat;
      setInfoLarmLat(lat.toFixed(6));
      setInfoLarmLng(lng.toFixed(6));
      setInfoLarmKalla('egen');
      setLarmPlacering(false);
      // Startades flytten från kartan? Stanna kvar där så man ser märket flytta.
      if (larmPlaceringFromRef.current === 'trakt') setTraktOpen(true);
      if (navigator.vibrate) navigator.vibrate(30);
      return;
    }
    if (!isDrawingMode && (selectedSymbol || (isArrowMode && arrowType))) {
      const lngLat = e.lngLat;
      const svgPos = latLonToSvg(lngLat.lat, lngLat.lng);

      if (selectedSymbol) {
        // EN väg för all symbolplacering (körvyns räknare, plusraden, långtryck, tryck på kartan): placeraSymbol i handlers-blocket.
        // Den lägger markören där trycket träffade (exakt — inget förskjutet över fingret), ger kvitto i körvyn / antal-frågan i planeringen.
        placeraSymbolRef.current?.(selectedSymbol, lngLat.lat, lngLat.lng);
        return;
      }

      if (isArrowMode && arrowType && tvaTryckTyper.includes(arrowType)) return;   // kör upp och fällträd sätts med TVÅ tryck (useTvaTryck): start och slut
      if (isArrowMode && arrowType) {
        saveToHistory([...markers]);
        const arrowLL = svgToLatLon(svgPos.x, svgPos.y);
        const newArrow = nyPil(Date.now(), arrowType, svgPos, arrowLL);   // geo sparas direkt (nya pilar) — x/y behålls för bakåtkomp.
        setMarkers((prev: any[]) => [...prev, newArrow]);
        setIsArrowMode(false);
        setArrowType(null);
        return;
      }
    }

    if (!isDrawingMode) {
      if (!justEndedDrag.current && markerMenuOpen) {
        setMarkerMenuOpen(null);
      }
      return;
    }
    // Klick-till-punkt hanteras inte här längre — hanteras i onPointerUp som fallback
  };
}
