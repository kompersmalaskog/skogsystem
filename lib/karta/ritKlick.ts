// RITVERKTYGENS HÄNDELSEKOPPLING, del 1 (uppdelningen, steg 2B-6a): vad ett tryck på kartan gör när ett ritläge (larmplats, symbol, pil) eller ingenting är på.
// Flyttat ordagrant ur components/planering/PlannerKarna.tsx (effekten "MapLibre: Ritverktyg"); beteendet är oförändrat och låst av golden inspelad i riktig Chromium före flytten.
// Sidan äger tillståndet — här finns inget React och ingen egen kartinstans. Funktionen bygger tryckhanteraren; sidan märker den med tillatIRitlage och lägger den på kartan.
/** Allt tryckhanteraren läser ur sidan: det aktuella läget och sidans tillståndssättare. Sidan bygger objektet på nytt vid varje körning av effekten (som hanteraren alltid gjort). */
export interface RitKlickIn {
  larmPlacering: boolean;
  isDrawingMode: boolean;
  selectedSymbol: string | null;
  isArrowMode: boolean;
  arrowType: string | null;
  /** Pilar som sätts med TVÅ tryck (kör upp och backa, fällträd) tas inte här. */
  tvaTryckTyper: string[];
  markerMenuOpen: any;
  justEndedDrag: { current: boolean };
  larmPlaceringFromRef: { current: 'trakt' | 'karta' };
  placeraSymbolRef: { current: ((typ: string, lat: number, lon: number) => void) | null };
  setInfoLarmLat: (s: string) => void;
  setInfoLarmLng: (s: string) => void;
  setInfoLarmKalla: (s: any) => void;
  setLarmPlacering: (b: boolean) => void;
  setTraktOpen: (b: boolean) => void;
  setMarkerMenuOpen: (m: any) => void;
}

/** Tryckhanteraren för kartans 'click' i ritlägena. Sidan skickar den genom tillatIRitlage(...) innan den läggs på kartan. */
export function skapaRitKlick(h: RitKlickIn): (e: any) => void {
  const { larmPlacering, isDrawingMode, selectedSymbol, isArrowMode, arrowType, tvaTryckTyper, markerMenuOpen, justEndedDrag, larmPlaceringFromRef, placeraSymbolRef,
    setInfoLarmLat, setInfoLarmLng, setInfoLarmKalla, setLarmPlacering, setTraktOpen, setMarkerMenuOpen } = h;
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

      if (selectedSymbol) {
        // EN väg för all symbolplacering (körvyns räknare, plusraden, långtryck, tryck på kartan): placeraSymbol i handlers-blocket.
        // Den lägger markören där trycket träffade (exakt — inget förskjutet över fingret), ger kvitto i körvyn / antal-frågan i planeringen.
        placeraSymbolRef.current?.(selectedSymbol, lngLat.lat, lngLat.lng);
        return;
      }

      // Kör upp och fällträd sätts med TVÅ tryck (useTvaTryck): start och slut. (Den gamla "enkla pilen" med ETT tryck är borttagen: pilmenyn listar bara de två tvåtrycks-typerna.)
      if (isArrowMode && arrowType && tvaTryckTyper.includes(arrowType)) return;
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
