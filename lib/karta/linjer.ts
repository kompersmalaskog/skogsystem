// Flyttad ur components/planering/PlannerKarna.tsx (uppdelningen, steg 2A) — ordagrant, ingen ändring av innehållet.

// Linjetyper som ritas som stängda polygoner.
// Zoner (isZoneMode) hanteras separat och är alltid polygoner.
// Polygon-linjetyper: ritas punkt-för-punkt, sluts automatiskt (sista punkt == första) och
// behåller råa hörn. EN källa — allt polygon-beteende gate:as mot detta set. Ingen ritad markering utjämnas någonsin (lib/ritaPunkter.ts).
export const POLYGON_LINE_TYPES = new Set<string>(['boundary', 'nature']);

// Basväg-merge: max ändpunkt-till-ändpunkt-avstånd (haversine, METER — aldrig skärmenheter) för att
// ERBJUDA en sammanslagning. Bara ändpunkt mot ändpunkt räknas (en ände nära en annan vägs MITT är en
// korsning, inte en fortsättning → ingen fråga). En källa, ett ställe.
export const MERGE_ANDPUNKT_M = 18;
