// Flyttad ur components/planering/PlannerKarna.tsx (uppdelningen, steg 2A) — ordagrant, ingen ändring av innehållet.
import { ALLA_KLICK_LAGER, type KlickKategori } from '../klickPrioritet';
import { vinnandeKategoriNara } from '../klickNara';

// Vinnande klick-kategori vid en tryckpunkt: fråga alla prioriterings-lager som finns
// på kartan och låt lib/klickPrioritet avgöra vilken kategori som vinner. Varje
// click-handler kallar denna och avstår när den inte är vinnaren → exakt EN sak öppnas.
export function vinnandeKategoriForKarta(map: any, point: any): KlickKategori | null {
  if (!map) return null;
  const lager = ALLA_KLICK_LAGER.filter((l) => map.getLayer(l));
  if (!lager.length) return null;
  const feats = map.queryRenderedFeatures(point, { layers: lager });
  // Breda träffytor (linje 44 px, rågång 22 px) slår en yta under fingret bara när trycket ligger PÅ linjen (lib/klickNara); utan yta under fingret gäller den generösa träffytan.
  return vinnandeKategoriNara(feats, { x: point.x, y: point.y }, (lng: number, lat: number) => map.project([lng, lat]));
}
