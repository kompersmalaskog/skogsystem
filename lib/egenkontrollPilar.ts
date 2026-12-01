// PLANERARENS PILAR I EGENKONTROLLENS KARTA (2026-12-01, Martin: "allt ska vara med från vida och våra egna … hur ska vi annars kunna kolla så det stämmer").
//
// Felet: `kontextFeature` (lib/egenkontrollkarta) släpper bara igenom de pilar som står i `PIL_STIL` — `fellingdirection` och `drivedirection`.
// De två nyare sorterna faller DÄRFÖR bort TYST, utan att något sägs:
//   • `fellingtree`    — fällriktningen, ett liggande träd per område (planeringsvyn ritar det med lib/fallTrad).
//   • `koruppbacka`    — "kör upp och backa", en vit dubbelpil med skälet som ord (lib/korUpp).
// Besiktaren ska kunna kontrollera att det blev som planeraren sa, så de ska ritas — och med SAMMA bild, bredd och ord som i hytten:
// stilen bor i lib/fallTrad och lib/korUpp, aldrig här. Den här filen gör bara TVÅ saker: plockar ut pilarna ur markeringarna och
// bygger features med de delade funktionerna.
//
// Ren och testbar: ingen karta, ingen databas. Ritningen kopplas in i `app/egenkontroll/RundKarta.tsx`.
import {
  arFallTrad, ritaTradBild, tradData, tradLager, TRAD_BILD, TRAD_BILD_MATT, TRAD_BILD_VALD, TRAD_KALLA,
  type TradMarkering, type TradPos, tradPosUr,
} from './fallTrad';
import {
  arKorUpp, korUppData, korUppLager, KORUPP_KALLA, KORUPP_SPETS_BILD, KORUPP_SPETS_MATT, KORUPP_TRAFF_LAGER,
  type KorUppMarkering, type KorUppPos, korUppUr, ritaSpetsBild,
} from './korUpp';

export type LatLon = { lat: number; lon: number };

/** Markeringens rader som de ligger i `planering_markeringar.data` (bara det pilarna behöver). */
export type PilMarkering = TradMarkering & KorUppMarkering;

export { TRAD_KALLA as PIL_TRAD_KALLA, KORUPP_KALLA as PIL_KORUPP_KALLA };

/**
 * Plockar ut fällträden och kör-upp-pilarna ur kontextmarkeringarna.
 *
 * Fällträdet ligger antingen i lng/lat eller i planeringens x/y — `tradPosUr` tar lng/lat först och faller tillbaka på `svgToLatLon`
 * (SAMMA origobeslut som resten av kontexten, `beslutaOrigo`). Kör-upp-pilen har ALLTID lng/lat (båda ändarna) och placeras aldrig ur x/y:
 * en pil utan koordinater hoppas över — hellre ingen pil än en ritad på gissad plats.
 */
export function pilarUr(
  markeringar: readonly unknown[],
  svgToLatLon: (x: number, y: number) => LatLon,
): { trad: TradPos[]; korUpp: KorUppPos[] } {
  const trad: TradPos[] = [];
  const korUpp: KorUppPos[] = [];
  for (const rad of markeringar ?? []) {
    if (!rad || typeof rad !== 'object') continue;
    const m = rad as PilMarkering;
    if (arFallTrad(m)) {
      const t = tradPosUr(m, svgToLatLon);
      if (t) trad.push(t);
      continue;
    }
    if (arKorUpp(m)) {
      const k = korUppUr(m);
      if (k) korUpp.push(k);
    }
  }
  return { trad, korUpp };
}

/**
 * Källornas innehåll. Inget är valt och inget är ett förslag i egenkontrollen (den ritar planerarens pilar, den redigerar dem inte),
 * och `maskinPos` är null: i hytten tonas en pil längre bort ned (lib/narStyrka), men besiktaren ska se ALLA i full styrka.
 */
export function pilKallor(p: { trad: readonly TradPos[]; korUpp: readonly KorUppPos[] }) {
  return { trad: tradData(p.trad), korUpp: korUppData(p.korUpp, null) };
}

/**
 * Lagerspecarna, i ritordning. Exakt planeringsvyns (`tradLager`/`korUppLager`) sånär som på EN sak: den osynliga 36 px-träffytan
 * (`KORUPP_TRAFF_LAGER`) tas bort — egenkontrollens kontext går inte att trycka på (bara `ek-p-*` är tryckbara), så den hade bara
 * varit ett lager till att rita.
 */
export function pilLager(): any[] {
  return [...korUppLager().filter((l) => l.id !== KORUPP_TRAFF_LAGER), ...tradLager()];
}

/** Lagrens id, för städning och för synlighet. */
export const pilLagerIdn = (): string[] => pilLager().map((l) => l.id as string);

/** Bilderna lagren ritar med: trädet (och det valda trädets ring, som egenkontrollen aldrig visar men lagret pekar på) och pilspetsen. */
export const PIL_BILDER: ReadonlyArray<{ namn: string; rita: () => HTMLCanvasElement; pixelRatio: number }> = [
  { namn: TRAD_BILD, rita: () => ritaTradBild(false), pixelRatio: TRAD_BILD_MATT.pixelRatio },
  { namn: TRAD_BILD_VALD, rita: () => ritaTradBild(true), pixelRatio: TRAD_BILD_MATT.pixelRatio },
  { namn: KORUPP_SPETS_BILD, rita: () => ritaSpetsBild(), pixelRatio: KORUPP_SPETS_MATT.pixelRatio },
];
