// "Kartan är vriden för hand" i förarens maskinläge (Daniel/Elefanten 2026-12-01): vrider föraren kartan med två fingrar visas en kompass tills hen trycker på den.
// Bara en ÄKTA gest räknas (MapLibres rotatestart bär originalEvent; en vridning vi själva gör med easeTo gör det inte). Medan kartan är vriden pausas följet
// (annars vrider nästa GPS-punkt tillbaka kartan direkt) — det sköter `paRoterad`. Ett tryck på kompassen / Centrera / stängd körvy släpper den (`slapp`).
import { useCallback, useEffect, useRef, useState } from 'react';

export function useHandRotation(karta: () => any | null, kartaKlar: boolean, aktiv: boolean, paRoterad: () => void) {
  const aktivRef = useRef(aktiv); aktivRef.current = aktiv;
  const paRef = useRef(paRoterad); paRef.current = paRoterad;
  const roteradRef = useRef(false);
  const [roterad, setRoterad] = useState(false);
  const [bearing, setBearing] = useState(0);

  useEffect(() => {
    const map = karta();
    if (!map || !kartaKlar) return;
    const start = (e: any) => {
      if (!aktivRef.current || !e || !e.originalEvent) return;
      paRef.current();
      roteradRef.current = true; setRoterad(true); setBearing(map.getBearing());
    };
    const rotera = () => { if (roteradRef.current) setBearing(map.getBearing()); };
    map.on('rotatestart', start);
    map.on('rotate', rotera);
    return () => { try { map.off('rotatestart', start); map.off('rotate', rotera); } catch { /* kartan är borta */ } };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kartaKlar]);

  const slapp = useCallback(() => { roteradRef.current = false; setRoterad(false); }, []);
  // Utanför förarens körvy finns ingen kompass.
  useEffect(() => { if (!aktiv) slapp(); }, [aktiv, slapp]);

  return { roterad: roterad && aktiv, bearing, slapp };
}
