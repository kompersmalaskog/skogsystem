'use client'

// Körvyns läge och roll (steg 4N-2 del 3): är körvyn igång, vilken roll den kör i (admins val, annars tilldelningen), och EN plats som får starta den.
// Flyttat ordagrant ur components/planering/PlannerKarna.tsx — inget ändrat inuti. Sidan äger fortfarande allt annat som läser lägena (hyttspår, larm, kamera …) och skickar in det hooken behöver.
import { useCallback, useEffect, useRef, useState } from 'react'
import { fårStartaKorvy } from '../korvyStart'
import { type Maskinroll } from '../malbilder'

export interface KorvyLageIn {
  maskinlage: boolean
  maskinSomParam: string | null
  /** Förarens roll PÅ DETTA OBJEKT (tilldelningen) — `minRoll` i sidan. */
  minRoll: 'skordare' | 'skotare' | null
  /** Enhetens maskins roll ur maskinregistret (useMaskinLage). */
  enhetRoll: Maskinroll | null
  setValtObjekt: (obj: any) => void
}

export function useKorvyLage({ maskinlage, maskinSomParam, minRoll, enhetRoll, setValtObjekt }: KorvyLageIn) {
  // === KÖRVY (3D-förarläge, MapLibre custom camera) ===
  const [korvyActive, setKorvyActive] = useState(false);

  // === SKOTARKÖRVY (v1) — skördarstråk + kvarvolym i skotarens körvy ===
  // Testbarhet (Martins flagga): läget FÖLJER rollen på objektet, MEN admin får båda valen i
  // KÖRVY-menyn (korvyForceRoll override) → Martin når skotarläget i previewn utan skotar-tilldelning.
  const [korvyForceRoll, setKorvyForceRoll] = useState<'skordare' | 'skotare' | null>(null);

  // KÖRVYN STARTAS BARA I EN MASKIN (4N-0b, lib/korvyStart): EN plats sätter korvyActive till true — startaKorvy — och den frågar om enheten har en vald
  // maskin eller admin visar som en maskin (`?som=`). `/planering` utan maskin har ingen körvy: ingen Körvy-knapp i ⓘ, ingen "Starta körning", ingen återgång
  // via pendingRestore. Refen sätts i render, så den är aktuell också för anrop som kommer samma bildruta som maskinläget slås på.
  const korvyFarStartaRef = useRef(false);
  korvyFarStartaRef.current = fårStartaKorvy({ maskinlage, maskinSom: maskinSomParam });
  const startaKorvy = useCallback((): boolean => {
    if (!korvyFarStartaRef.current) return false;
    setKorvyActive(true);
    return true;
  }, []);

  // Öppna körvyn på ett objekt i en roll (loggningen startar av hyttspår-effekten).
  const oppnaKorvyPa = useCallback((obj: any, roll: 'skordare' | 'skotare') => {
    if (!obj || !korvyFarStartaRef.current) return;
    setValtObjekt(obj);
    setKorvyForceRoll(roll);
    startaKorvy();
  }, [startaKorvy]);

  const skotarKorvy = korvyActive && (korvyForceRoll ? korvyForceRoll === 'skotare' : minRoll === 'skotare');
  // Maskintypen för målbilderna (skördare/skotare): enhetens maskin först, annars admins val, annars tilldelningen. Okänd (planeringsvyn utan maskin) ger skördarens version.
  const malbildRoll: Maskinroll | null = enhetRoll ?? korvyForceRoll ?? minRoll ?? null;
  const hyttRoll = korvyForceRoll ?? minRoll;   // effektiv roll: admin-override trumfar tilldelning

  const [korvyAterstall, setKorvyAterstall] = useState<{ roll: 'skordare' | 'skotare' | null } | null>(null);
  useEffect(() => {
    if (!korvyAterstall || !fårStartaKorvy({ maskinlage, maskinSom: maskinSomParam })) return;
    if (korvyAterstall.roll) setKorvyForceRoll(korvyAterstall.roll);
    startaKorvy();
    setKorvyAterstall(null);
  }, [korvyAterstall, maskinlage, maskinSomParam, startaKorvy]);

  return { korvyActive, setKorvyActive, korvyForceRoll, setKorvyForceRoll, korvyFarStartaRef, startaKorvy, oppnaKorvyPa, skotarKorvy, malbildRoll, hyttRoll, setKorvyAterstall };
}
