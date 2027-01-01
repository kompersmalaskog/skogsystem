'use client';

// Rita/Mät i körvyn och planeringen — figuren (Mät sträcka/yta), mätlagret, klick- och korspekar-effekterna och "ett läge i taget"
// (flyttat ordagrant ur components/planering/PlannerKarna.tsx, steg 4J — bara flytt). Sidan äger fortfarande tillståndet (figur, measureMode, measureAreaMode,
// measureLocked, measureGeo m.fl.) och skickar in det; mätlagrets ritningseffekt (uppdateraMatlager på measureGeo) ligger kvar i sidan, efter
// risa-effekterna, så effektordningen är oförändrad. Returnerar det sidan anropar: startaFigur, avslutaFigur, lasMatning, angraMatning,
// avslutaPagaendeLage och uppdateraMatlager.
import { useEffect, useRef, type Dispatch, type SetStateAction } from 'react';
import { tillatIRitlage } from '../ritlageSparr';

type Ref = { current: any };

export function useRitMatLage(p: {
  mapInstanceRef: Ref; mapLibreReady: boolean;
  figur: { yta: boolean } | null; setFigur: (v: { yta: boolean } | null) => void;
  measureMode: boolean; setMeasureMode: (v: boolean) => void;
  measureAreaMode: boolean; setMeasureAreaMode: (v: boolean) => void;
  measureLocked: { yta: boolean } | null; setMeasureLocked: (v: { yta: boolean } | null) => void;
  measureGeo: [number, number][]; setMeasureGeo: Dispatch<SetStateAction<[number, number][]>>;
  setKorvyFollowPaused: (v: boolean) => void;
  setMenuOpen: (v: boolean) => void; setMenuHeight: (v: number) => void; setActiveCategory: (v: any) => void;
  isDrawMode: boolean; isZoneMode: boolean; currentDrawCoords: any[]; cancelDrawing: () => void;
  selectedSymbol: string | null; setSelectedSymbol: (v: string | null) => void;
  isArrowMode: boolean; setIsArrowMode: (v: boolean) => void; setArrowType: (v: any) => void;
  omradeRitning: boolean; setOmradeRitning: (v: boolean) => void;
  korLage: boolean; setKorLage: (v: boolean) => void;
  linjeRed: { aktiv: boolean; stang: () => void };
  hogStreck: boolean; setHogStreck: (v: boolean) => void;
  hogValt: any; setHogValt: (v: any) => void;
}) {
  const { mapInstanceRef, mapLibreReady, figur, setFigur, measureMode, setMeasureMode, measureAreaMode, setMeasureAreaMode, measureLocked, setMeasureLocked, measureGeo, setMeasureGeo,
    setKorvyFollowPaused, setMenuOpen, setMenuHeight, setActiveCategory, isDrawMode, isZoneMode, currentDrawCoords, cancelDrawing, selectedSymbol, setSelectedSymbol,
    isArrowMode, setIsArrowMode, setArrowType, omradeRitning, setOmradeRitning, korLage, setKorLage, linjeRed, hogStreck, setHogStreck, hogValt, setHogValt } = p;

  // Uppdatera MapLibre-lagret för mätningen (geo-låst geometri: linje/polygon + ändpunkter).
  const uppdateraMatlager = (coords: [number, number][], yta: boolean) => {
    const src = mapInstanceRef.current?.getSource('measure-source') as any;
    if (!src) return;
    const features: any[] = [];
    if (coords.length >= 2) {
      features.push({
        type: 'Feature', properties: {},
        geometry: yta && coords.length >= 3
          ? { type: 'Polygon', coordinates: [[...coords, coords[0]]] }
          : { type: 'LineString', coordinates: coords },
      });
    }
    // Alla satta punkter som vertices (så man ser varje klick).
    for (const c of coords) features.push({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: c } });
    src.setData({ type: 'FeatureCollection', features });
  };
  const rensaMatning = () => {
    setMeasureGeo([]);
    setMeasureLocked(null);
    uppdateraMatlager([], false);
  };
  const angraSista = () => {
    setMeasureGeo(prev => prev.slice(0, -1)); // ta bort senaste punkten
  };
  const startaMatning = (yta: boolean) => {
    setMeasureMode(!yta);
    setMeasureAreaMode(yta);
    setMeasureGeo([]);
    setMeasureLocked(null);
    uppdateraMatlager([], yta);
    setMenuOpen(false);
    setMenuHeight(0);
    setActiveCategory(null);
  };

  // ── MÄT/RITA i körvyn: tryck punkter (samma klick-effekt som planeringens mätning), figuren syns live med längd/area i sig ──
  const startaFigur = (yta: boolean) => {
    setFigur({ yta });
    setKorvyFollowPaused(true);   // kartan står still medan punkterna sätts
    startaMatning(yta);
  };
  const avslutaFigur = () => {   // × — mätningen stängs, ingenting sparas
    rensaMatning();
    setMeasureMode(false); setMeasureAreaMode(false);
    setFigur(null);
    setKorvyFollowPaused(false);
  };
  // ✓ Klar: talet står kvar och punkterna låses (inga fler tryck sätter punkter). Ingenting sparas — en mätning är en siffra, inte en markering.
  const lasMatning = () => { if (figur && measureGeoRef.current.length >= (figur.yta ? 3 : 2)) setMeasureLocked({ yta: figur.yta }); };
  // ↩ tar bort senaste punkten och öppnar en låst mätning igen
  const angraMatning = () => { setMeasureLocked(null); angraSista(); };
  // ETT LÄGE I TAGET: det som pågår (placera, rita, pil, mät, Nytt område) avslutas när ett annat verktyg väljs — annars visas två rader.
  const avslutaPagaendeLage = () => {
    if (figur) avslutaFigur();
    if (isDrawMode || isZoneMode || currentDrawCoords.length > 0) cancelDrawing();
    if (selectedSymbol) setSelectedSymbol(null);
    if (isArrowMode) { setIsArrowMode(false); setArrowType(null); }
    if (omradeRitning) setOmradeRitning(false);
    if (korLage) setKorLage(false);
    if (linjeRed.aktiv) linjeRed.stang();
    if (hogStreck) setHogStreck(false);
    if (hogValt) setHogValt(null);
  };

  // Mät via KLICK (geo): varje tap sätter en punkt. MapLibres 'click' fyrar BARA vid ett tap
  // (tryck+släpp utan rörelse) — aldrig under en drag-panorering. Därför får dragPan vara PÅ:
  // ett tap sätter punkt, ett drag panorerar kartan (så man kan flytta sig mellan punkter och
  // mäta långa avstånd). Klick är sällan → state-driven (setMeasureGeo), ingen re-render-oro.
  //   • Tryck på FÖRSTA punkten igen (yta, ≥ 3 punkter) → ytan stängs och är klar.
  //   • DUBBELTRYCK på SISTA punkten (≥ 2 punkter för sträcka, ≥ 3 för yta) → klar. Ett enkeltryck på sista punkten sätter ingen ny punkt.
  const measureGeoRef = useRef<[number, number][]>([]);
  measureGeoRef.current = measureGeo;
  const figurKlarRef = useRef<() => void>(() => {});
  figurKlarRef.current = lasMatning;
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    if ((!measureMode && !measureAreaMode) || measureLocked) return;
    const yta = measureAreaMode;
    const minPunkterNu = yta ? 3 : 2;
    const TRYCK_RADIE_PX = 28;     // ett finger träffar inte exakt — samma storleksordning som en tryckyta
    const DUBBELTRYCK_MS = 700;
    let sistaPaSista = 0;
    const onClick = tillatIRitlage((e: any) => {
      const ll = e?.lngLat;
      if (!ll) return;
      const geo = measureGeoRef.current;
      const nara = (c: [number, number]) => { const p = map.project(c); return Math.hypot(p.x - e.point.x, p.y - e.point.y) <= TRYCK_RADIE_PX; };
      if (yta && geo.length >= 3 && nara(geo[0])) { figurKlarRef.current(); return; }
      if (geo.length >= 1 && nara(geo[geo.length - 1])) {
        const nu = Date.now();
        if (geo.length >= minPunkterNu && nu - sistaPaSista < DUBBELTRYCK_MS) { sistaPaSista = 0; figurKlarRef.current(); return; }
        sistaPaSista = nu;
        return;
      }
      sistaPaSista = 0;
      setMeasureGeo(prev => [...prev, [ll.lng, ll.lat]]);
    });
    map.on('click', onClick);
    map.doubleClickZoom.disable(); // dubbeltryck ska inte zooma mitt i en mätning
    return () => {
      map.off('click', onClick);
      if (map.doubleClickZoom) map.doubleClickZoom.enable();
    };
  }, [measureMode, measureAreaMode, measureLocked, mapLibreReady]); // eslint-disable-line react-hooks/exhaustive-deps

  // Pekaren är ett KORS medan man mäter (inte en hand): klass på kartans container, CSS i stilblocket (!important slår MapLibres inline-cursor).
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady || !(measureMode || measureAreaMode) || measureLocked) return;
    const c = map.getCanvasContainer();
    c.classList.add('mat-kors');
    return () => c.classList.remove('mat-kors');
  }, [measureMode, measureAreaMode, measureLocked, mapLibreReady]);

  return { uppdateraMatlager, startaFigur, avslutaFigur, lasMatning, angraMatning, avslutaPagaendeLage };
}
