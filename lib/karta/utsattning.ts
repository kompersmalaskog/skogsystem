// EN väg för att skapa en utsatt symbol (uppdelningen, steg 2A). Planeringens tryck på kartan, körvyns räknare (Högstubbar / Evighetsträd), plusraden och
// långtrycket går alla genom placeraSymbol i page.tsx, som skapar markeringen här — så det planeraren sätter och det föraren sätter är samma JSON.
// Flyttat ordagrant ur placeraSymbol; ingenting ändras. (Lossa här-avlägget, skotarSkapaAvlagg, bygger sin markering själv och rörs inte här.)
import { nyMarkering } from '../snabbMarkering';

export function nySymbolUtsattning(typ: string, id: number, x: number, y: number): any {
  const m: any = nyMarkering(typ, id, x, y);
  if (typ === 'landing') m.roadCheck = { status: 'loading', tillstand: 'ej_sokt' };
  return m;
}
