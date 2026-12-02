// Grindens kod i körvyn (och skotarläget): kortet "Grind · Stäng efter dig" med koden, inom ~50 m. Reglerna ligger i lib/grind. Tyst.
'use client';

import { useRef, useState } from 'react';
import type { GpsLive } from '../gpsLive';
import type { LatLon } from '../larm/geo';
import { grindarUrMarkeringar, stegaGrind, TOMT_GRIND, type GrindKort, type GrindState } from '../grind';
import { useGpsEffekt } from './useGpsLive';

export function useGrind(inp: { aktiv: boolean; gps: GpsLive; markers: readonly any[]; svgToLatLon: (x: number, y: number) => LatLon }): GrindKort | null {
  const [kort, setKort] = useState<GrindKort | null>(null);
  const kortRef = useRef<GrindKort | null>(null);
  const stateRef = useRef<GrindState>(TOMT_GRIND);
  const { aktiv, markers, svgToLatLon, gps } = inp;
  // Varje fix: stega grinden. Kortet sätts (och sidan renderas om) bara när kortet ändras — inte av en fix som inte når någon grind.
  useGpsEffekt(gps, () => {
    const pos = gps.pos();
    const satt = (ny: GrindKort | null) => {
      const k = kortRef.current;
      if (k?.id === ny?.id && k?.kod === ny?.kod && k?.avstandM === ny?.avstandM) return;
      kortRef.current = ny;
      setKort(ny);
    };
    if (!aktiv || !pos) { stateRef.current = TOMT_GRIND; satt(null); return; }
    const r = stegaGrind({ grindar: grindarUrMarkeringar(markers, svgToLatLon), pos, state: stateRef.current });
    stateRef.current = r.state;
    satt(r.kort);
    // svgToLatLon byts varje rendering; markeringarnas innehåll avgör (som i useKorvyLarm).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aktiv, markers]);
  return kort;
}
