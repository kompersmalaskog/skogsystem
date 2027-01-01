'use client'

// Testläge, maskinläge och enhetens roll (flyttat ordagrant ur components/planering/PlannerKarna.tsx, steg 4N-2 del 2 — bara flytt).
//  - testlage: "Öppna som maskin" (admin, /maskin?som=) — kör appen som en maskindator med vald maskin, UTAN simulering. Sidan sätter det via startaVisaSomMaskin.
//  - testlageAktivRef: spärrar ALLA DB-skrivningar medan man visar som maskin (sätts också synkront av startaVisaSomMaskin).
//  - maskinlage: ENHETEN är en maskindator (serial-GPS) eller admin visar som maskin — styr vyn oavsett inloggad roll.
//  - enhetRoll(+Ref): enhetens roll ur MASKINREGISTRET (aldrig tilldelningsfält, aldrig en tyst reserv). null = okänd → ingen körvy öppnas på gissning.

import { useState, useRef, useEffect } from 'react'
import { arMaskinlage } from '../maskindatorStart'
import { rollForMaskin } from '../maskinFraga'

export function useMaskinLage({ serialGpsAktiv, enhetMaskinId, dimMaskiner }: {
  serialGpsAktiv: boolean
  enhetMaskinId: string | null
  dimMaskiner: Parameters<typeof rollForMaskin>[0]
}) {
  const [testlage, setTestlage] = useState<{ maskinId: string; etikett: string } | null>(null);
  const testlageAktivRef = useRef(false);
  useEffect(() => { testlageAktivRef.current = !!testlage; }, [testlage]);

  // Maskinläge = ENHETEN är en maskindator (serial-GPS) ELLER admin visar som maskin. Styr vyn
  // (förarlista + maskindator-flöde) oavsett inloggad roll; rollen styr bara rättigheter. Se [[visaForarlista]].
  // En enhet med vald maskin ÄR en maskindator (även om serial-GPS:en tappats) — startsidan skickar den hit i maskinläge.
  const maskinlage = arMaskinlage(serialGpsAktiv, !!testlage, enhetMaskinId);
  // Enhetens roll ur MASKINREGISTRET (aldrig tilldelningsfält, aldrig en tyst reserv). null = okänd → ingen körvy öppnas på gissning.
  const enhetRoll = enhetMaskinId ? rollForMaskin(dimMaskiner, enhetMaskinId) : null;
  const enhetRollRef = useRef(enhetRoll);
  enhetRollRef.current = enhetRoll;
  return { testlage, setTestlage, testlageAktivRef, maskinlage, enhetRoll, enhetRollRef };
}
