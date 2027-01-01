// Vilka linjer ligger inom en viss sträcka från maskinen (körvyn: 200 m)? Räknas vid varje GPS-position, men linjernas karta skrivs om bara när SVARET ändras
// (components/planering/PlannerKarna.tsx, `linjerNaraNyckel`) — förut byggdes och skrevs alla linjer om vid varje position för att kunna uppdatera egenskapen `nearby`.
export interface LinjeLatLon { id: string; pt: ReadonlyArray<readonly [number, number]> }

/** Avstånd i meter (haversine). */
export function haversineM(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1), dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export const NARA_LINJE_M = 200;

/** Id:n (i ordning) på de linjer där någon punkt ligger inom `radieM` från positionen, sammanfogade till en nyckel. '' när positionen saknas eller inget ligger nära. */
export function linjerNaraNyckel(linjer: readonly LinjeLatLon[], pos: { lat: number | null | undefined; lon: number | null | undefined } | null, utanId: readonly string[] = [], radieM = NARA_LINJE_M): string {
  if (!pos || pos.lat == null || pos.lon == null) return '';
  const ids: string[] = [];
  for (const l of linjer) {
    if (utanId.includes(l.id)) continue;
    for (const [la, lo] of l.pt) { if (haversineM(pos.lat, pos.lon, la, lo) <= radieM) { ids.push(l.id); break; } }
  }
  return ids.join('|');
}
