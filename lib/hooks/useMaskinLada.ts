'use client'

// Maskinlådans tillstånd i planeringsvyn (flyttat ordagrant ur components/planering/PlannerKarna.tsx, steg 3D — bara flytt):
// om lådan är öppen, om den begärts via ?maskinmeny=1, och minnet av läget för en låsning (lib/maskinkonto/aterstall).
// Lådan själv (JSX) bor i components/maskin/MaskinLada.tsx; "Byt objekt" (tillObjektlistan) ligger kvar i sidan eftersom den nollar sidans eget tillstånd.

import { useEffect, useState } from 'react'
import { sattPlaneringLage } from '@/lib/maskinkonto/aterstall'

export function useMaskinLada(maskinlage: boolean) {
  // ?maskinmeny=1: Hem från en annan vy (Arbetsrapport m.fl.) på maskindatorn öppnar maskinlådan över kartan. Parametern tas bort direkt.
  // Begäran läses SYNKRONT vid första renderingen (inte först i en effekt): efter en låsning ska lådan finnas i samma bild som kartan, inte en stund
  // efteråt (Martin 2026-11-22: ingen helskärm ens en kort stund). Inget renderas av den före maskinläget är känt, så ingen hydreringsskillnad.
  const [maskinMenyBegard, setMaskinMenyBegard] = useState(() => {
    try { return typeof window !== 'undefined' && new URL(window.location.href).searchParams.get('maskinmeny') === '1'; } catch { return false; }
  });
  useEffect(() => {
    try {
      const u = new URL(window.location.href);
      if (u.searchParams.get('maskinmeny') !== '1') return;
      setMaskinMenyBegard(true);
      u.searchParams.delete('maskinmeny');
      window.history.replaceState(null, '', u.pathname + u.search + u.hash);
    } catch { /* */ }
  }, []);
  // Hem-knappen i maskinläge öppnar maskinlådan (components/startsida/MaskinMeny.tsx) OVANPÅ kartan — appens meny
  // på maskindatorn, med "Byt objekt" överst. Kartan lämnas aldrig; startsidan nås inte från maskindatorn.
  const [maskinMenyOppen, setMaskinMenyOppen] = useState(false);
  useEffect(() => { if (maskinMenyBegard && maskinlage) { setMaskinMenyOppen(true); setMaskinMenyBegard(false); } }, [maskinMenyBegard, maskinlage]);
  // Maskindatorn minns hur den ser ut (lådan över kartan eller körvyn) så att en låsning efter Arbetsrapport m.fl. kommer tillbaka dit —
  // lib/maskinkonto/aterstall. Vyn lämnas = inget läge att minnas.
  useEffect(() => { if (maskinlage) sattPlaneringLage(maskinMenyOppen || maskinMenyBegard); }, [maskinlage, maskinMenyOppen, maskinMenyBegard]);
  useEffect(() => {
    const glom = () => sattPlaneringLage(null);
    window.addEventListener('pagehide', glom);
    return () => { window.removeEventListener('pagehide', glom); glom(); };
  }, []);
  return { maskinMenyOppen, maskinMenyBegard, setMaskinMenyOppen };
}
