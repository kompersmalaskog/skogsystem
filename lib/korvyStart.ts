// Körvyn startas BARA i en maskin (steg 4N-0b, Martin 2026-12-28): `/planering` utan vald maskin har ingen körvy — varken
// ⓘ-kortets Körvy-knapp, "Starta körning" eller återgången efter en auto-omladdning (pendingRestore) kan öppna den.
// Körvyn (larm, lass, minikarta, startsekvens) hör till MaskinVy: enheten har en vald maskin (enhet_maskin_id, serial-GPS) eller
// admin visar som en maskin (`/maskin?som=`, testläget). EN funktion avgör — page.tsx har EN plats som sätter korvyActive till true
// (startaKorvy) och den frågar den här (vakt: lib/korvyStart.vakter.test.ts).

/** Får körvyn startas just nu? `maskinlage` = arMaskinlage(serial-GPS, testläge, enhetens maskin); `maskinSom` = `?som=` ur MaskinSomContext (null på /planering). */
export function fårStartaKorvy(o: { maskinlage: boolean; maskinSom?: string | null }): boolean {
  return !!o.maskinlage || !!(o.maskinSom && String(o.maskinSom).trim());
}
