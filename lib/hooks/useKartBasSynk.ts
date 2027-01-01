'use client';

// Kartans bas: kamerasynk, byte av bakgrundskarta och Vidas kartbild (flyttat ordagrant ur components/planering/PlannerKarna.tsx, steg 4F-1 — bara flytt).
// Tre effekter i samma ordning som i sidan: (1) 'move' → rAF-throttlad omrendering (kartMoveRenderRef avgör om SVG-overlayen behöver följa med),
// (2) byt bakgrundskarta (osm/satellit/terräng/Lantmäteri), (3) Vidas kartbild som bildkälla. Refen kartMoveRenderRef skapas här (på samma plats i hook-ordningen som förut) och lämnas tillbaka — sidan sätter den vid varje rendering.
import { useEffect, useRef, useState } from 'react';
import { signeraKartfil } from '@/lib/kartfiler';

type Ref = { current: any };

export function useKartBasSynk(p: {
  mapInstanceRef: Ref; mapLibreReady: boolean; mapType: string; valtObjekt: any; overlays: Record<string, any>;
}) {
  const { mapInstanceRef, mapLibreReady, mapType, valtObjekt, overlays } = p;
  // === MapLibre: Synkronisera React-state från MapLibre-kamera ===
  // MapLibre är nu master för kameran. Vi lyssnar på 'move' och triggar
  // re-render via rAF-throttle (max 1 per frame) så SVG-overlayen uppdateras.
  const mapMoveCounterRef = useRef(0);
  const [mapMoveCounter, setMapMoveCounter] = useState(0);
  const rafIdRef = useRef<number | null>(null);
  // Behöver SVG-overlayen följa kamerarörelsen? Sätts vid varje rendering längre ner (`kartMoveRenderRef.current = …`). I körvyn rör sig kameran av följet efter varje GPS-fix, och då ritar overlayen
  // inget synligt — en omrendering av hela sidan per kartbild (ca 2 per fix, uppmätt 2026-12-03) var bara bortkastad. Planeringsvyn och alla lägen med synligt SVG-innehåll renderar som förut.
  const kartMoveRenderRef = useRef(true);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    const onMove = () => {
      mapMoveCounterRef.current++;
      if (!kartMoveRenderRef.current) return;   // inget synligt SVG-innehåll att flytta med kartan
      // Throttle till max 1 React re-render per animationsframe
      if (rafIdRef.current === null) {
        rafIdRef.current = requestAnimationFrame(() => {
          setMapMoveCounter(mapMoveCounterRef.current);
          rafIdRef.current = null;
        });
      }
    };

    map.on('move', onMove);
    return () => {
      map.off('move', onMove);
      if (rafIdRef.current !== null) cancelAnimationFrame(rafIdRef.current);
    };
  }, [mapLibreReady]); // eslint-disable-line react-hooks/exhaustive-deps

  // === MapLibre: Byt bakgrundskarta ===
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    const setVis = (id: string, vis: boolean) => {
      if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', vis ? 'visible' : 'none');
    };
    setVis('osm-layer', mapType === 'osm');
    setVis('satellite-layer', mapType === 'satellite');
    setVis('terrain-layer', mapType === 'terrain');
    setVis('lm-layer', mapType === 'lantmateriet');
  }, [mapType, mapLibreReady]);

  // === MapLibre: VIDA kartbild som image source ===
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;

    const hasVida = valtObjekt?.kartbild_url && valtObjekt?.kartbild_bounds && overlays.vidaKartbild;

    if (hasVida) {
      // Ny kartbild (annat objekt): göm den gamla direkt — den syns igen när den nya är signerad och laddad.
      if (map.getLayer('vida-layer')) map.setLayoutProperty('vida-layer', 'visibility', 'none');
      const b = valtObjekt.kartbild_bounds; // [[south, west], [north, east]]
      const coordinates: any = [
        [b[0][1], b[1][0]], // top-left: [west_lng, north_lat]
        [b[1][1], b[1][0]], // top-right: [east_lng, north_lat]
        [b[1][1], b[0][0]], // bottom-right: [east_lng, south_lat]
        [b[0][1], b[0][0]], // bottom-left: [west_lng, south_lat]
      ];

      // Privat bucket — signera läs-URL:en innan MapLibre får den
      let avbruten = false;
      (async () => {
        const signeradUrl = await signeraKartfil(valtObjekt.kartbild_url);
        if (avbruten || !signeradUrl) return; // kunde inte signeras -> ingen overlay (loggat i helpern)
        if (map.getSource('vida-overlay')) {
          try {
            (map.getSource('vida-overlay') as any).updateImage({
              url: signeradUrl,
              coordinates
            });
          } catch {}
        } else {
          try {
            map.addSource('vida-overlay', {
              type: 'image',
              url: signeradUrl,
              coordinates
            });
            // Lägg vida-lagret ovanpå bakgrundskartan men under ritade features
            const firstLineLayer = map.getStyle().layers?.find((l: any) => l.id.startsWith('zone-') || l.id.startsWith('line-'));
            map.addLayer({
              id: 'vida-layer',
              type: 'raster',
              source: 'vida-overlay',
              paint: { 'raster-opacity': 0.8 }
            }, firstLineLayer?.id);
          } catch (e) { console.error('[MapLibre] VIDA layer error:', e); }
        }
        if (map.getLayer('vida-layer')) map.setLayoutProperty('vida-layer', 'visibility', 'visible');
      })();

      return () => { avbruten = true; };
    } else {
      if (map.getLayer('vida-layer')) map.setLayoutProperty('vida-layer', 'visibility', 'none');
    }
  }, [valtObjekt?.kartbild_url, valtObjekt?.kartbild_bounds, overlays.vidaKartbild, mapLibreReady]); // eslint-disable-line react-hooks/exhaustive-deps
  return { kartMoveRenderRef };
}
