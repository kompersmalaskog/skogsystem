'use client'

// "Öppna som maskin": /maskin?som=<maskin_id> (admin) — flyttat ordagrant ur components/planering/PlannerKarna.tsx, steg 4N-2 del 1 — bara flytt.
// /maskin-routen lägger ?som= i MaskinSomContext (null på /planering). Beslutet (lib/maskinSom) avgör:
// vanta → bara loggan (aldrig planeringsvyn), tillat → maskinläge som den maskinen, avvisa → ärlig felskärm.

import { useState, useEffect, useContext } from 'react'
import { MaskinSomContext } from '../maskinSomContext'
import { beslutaMaskinSom, VANTA_MAX_MS } from '../maskinSom'

export function useMaskinSom({ medarbetareLaddar, roll, dimMaskiner }: {
  medarbetareLaddar: boolean
  roll: string | null
  dimMaskiner: { maskin_id: string }[]
}) {
  const maskinSomParam = useContext(MaskinSomContext);
  const [maskinSomVantatForLange, setMaskinSomVantatForLange] = useState(false);
  useEffect(() => {
    if (!maskinSomParam) return;
    const t = setTimeout(() => setMaskinSomVantatForLange(true), VANTA_MAX_MS);
    return () => clearTimeout(t);
  }, [maskinSomParam]);
  const maskinSomBeslut = beslutaMaskinSom({
    som: maskinSomParam,
    rollLaddar: medarbetareLaddar,
    roll,
    maskinIds: dimMaskiner.length > 0 ? dimMaskiner.map((m) => m.maskin_id) : null,   // [] = ej laddat än
    vantatMs: maskinSomVantatForLange ? VANTA_MAX_MS : 0,
  });
  return { maskinSomParam, maskinSomBeslut };
}
