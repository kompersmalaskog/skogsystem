'use client'

// Vilken maskin ÄR den här enheten, och maskinfrågans tillstånd (flyttat ordagrant ur components/planering/PlannerKarna.tsx, steg 4N-2 del 1 — bara flytt):
// enhetens maskin (localStorage per enhet), om den är läst, om "Till appen" tryckts på frågan i den här sessionen, och om felskärmens
// "Välj maskin" begärts (?valjmaskin=1). Sidan äger resten (testläge, maskinläge, roll) och läser det här som indata.

import { useState, useEffect, useCallback } from 'react'
import { hamtaEnhetMaskin, sattEnhetMaskin } from '../enhetMaskin'
import { FRAGA_HOPPAD_NYCKEL } from '../appStart'

export function useEnhetMaskin() {
  // Enhet→maskin: vilken maskin ÄR den här datorn (maskindatorn). localStorage per enhet.
  // Client-only init (localStorage) → sätts i effekt, inte i useState-initializern (hydration).
  const [enhetMaskinId, setEnhetMaskinIdState] = useState<string | null>(null);
  // enhetMaskinLast: localStorage är läst (före det vet vi inte om enheten saknar maskin → frågan får inte blinka till).
  const [enhetMaskinLast, setEnhetMaskinLast] = useState(false);
  const [maskinFragaHoppad, setMaskinFragaHoppad] = useState(false);     // "Till appen" på frågan tidigare i den här sessionen
  const [valjMaskinBegard, setValjMaskinBegard] = useState(false);       // felskärmens "Välj maskin" → visa frågan även utan serial-GPS
  useEffect(() => {
    setEnhetMaskinIdState(hamtaEnhetMaskin());
    try { setMaskinFragaHoppad(typeof sessionStorage !== 'undefined' && sessionStorage.getItem(FRAGA_HOPPAD_NYCKEL) === '1'); } catch { /* */ }
    // ?valjmaskin=1: felskärmens "Välj maskin" → visa frågan även på en dator utan serial-GPS-flagga
    try { if (new URLSearchParams(window.location.search).has('valjmaskin')) setValjMaskinBegard(true); } catch { /* */ }
    setEnhetMaskinLast(true);
  }, []);
  const valjEnhetMaskin = useCallback((maskinId: string | null) => {
    sattEnhetMaskin(maskinId);
    setEnhetMaskinIdState(maskinId);
  }, []);
  return { enhetMaskinId, setEnhetMaskinIdState, enhetMaskinLast, maskinFragaHoppad, valjMaskinBegard, setValjMaskinBegard, valjEnhetMaskin };
}
