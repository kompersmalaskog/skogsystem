// Flyttad ur components/planering/PlannerKarna.tsx (uppdelningen, steg 2B-3) — ordagrant, ingen ändring av innehållet.
// Markeringarnas kartlager: vad som skickas till källan `markers-source` (ett feature per symbol) och lagrens specar.
// Sidan äger kartan, effekten och tillståndet; den här filen äger bara FORMEN på det som ritas. Golden-test:
// `lib/karta/markorLager.golden.test.ts` mot `__fixtures__/markorLager_golden.json` (inspelat ur originalkoden före flytten).
import { harXY, type MedXY } from './typer';
import { arPrick, arAlltidPrick, prickarSynliga, PRICK_DIAMETER_PX, PRICK_KANT_FARG } from '../miljokrav';
import { narStyrka } from '../narStyrka';
import { KORVY_FARO_TYPER, FALLNINGSRADIE_M } from './korvyKonstanter';
import { markerNyckel } from '../kartkommentar';
import { dampadOpacitet } from '../korvyKlar';
import { kommentarTecken, TRAFF_RADIE_MED_KOMMENTAR_PX } from '../kommentarTecken';
import { harFoto } from '../markeringFoto';
import { VAGSYMBOL_SPOKE_OPACITET } from '../vagSymbolFarg';
import { symbolSortKey } from '../lagerOrdning';
import { symbolFarg, SYMBOL_NAMN } from '../larm/grupper';
import { TRAFF_RADIE_PX } from '../egenkontrollTryck';
import { haversineM } from './hjalpare';

export interface MarkorLagerIn {
  markers: any[];
  korvyActive: boolean;
  /** Lagerväljarens val (`overlays`) — bara prickarnas lager läses. */
  overlays: any;
  /** Maskinens position (körvyn), annars null. */
  korvyPos: { lat: number; lon: number } | null;
  svgToLatLon: (x: number, y: number) => { lat: number; lon: number };
  vagSpokeSymboler: ReadonlySet<string>;
  viktigtNycklar: ReadonlySet<string>;
  kommentarNycklar: ReadonlySet<string>;
  klaraSymboler: ReadonlySet<string>;
  dampaPa: boolean;
}

/** Ett feature per symbol som ska ritas. Rent: samma indata ger samma features i samma ordning. */
export function byggMarkorFeatures(i: MarkorLagerIn): any[] {
  const { markers, korvyActive, overlays, korvyPos, svgToLatLon, vagSpokeSymboler, viktigtNycklar, kommentarNycklar, klaraSymboler, dampaPa } = i;
  const features: any[] = [];
  // KÖRVY: from-driver — visa symboler inom synhåll från MIG (GPS), inte från trakt-centrum.
  // Jämför två VERKLIGA positioner (GPS + symbolens svgToLatLon) → robust mot skevt/saknat
  // centrum. Allt visas, i körvyn också — styrkan följer avståndet.
  const symbolMarkers = markers.filter((m): m is MedXY => {
    if (!harXY(m) || !m.isMarker) return false;
    if (korvyActive && arPrick(m.type) && !prickarSynliga(overlays)) return false;   // lagret Högstubbar/evighetsträd avslaget i körvyn → dolda
    return true;   // ALLT SYNS (Martin 2026-11-04): ingen symbol göms för att den ligger långt bort — styrkan följer avståndet (lib/narStyrka)
  });
  symbolMarkers.forEach(m => {
    const ll = svgToLatLon(m.x, m.y);
    let opacity = 1;
    // Förslaget vägsymbol → vägfärg står nertill: symbolerna som tas bort vid Godkänn ritas som spöken.
    if (vagSpokeSymboler.has(String(m.id))) opacity = VAGSYMBOL_SPOKE_OPACITET;
    // KÖRVY: symbolen TÄNDS UPP när den kommer nära — långt bort svagt/tyst, växer mot
    // full styrka inom fällningsradien. Så 20 symboler gör aldrig kartan rörig; bara det
    // nära syns starkt. withinRadius (≤40m) = akta-dig-nu (växer + ring + panel-badge).
    let dist: number | null = null;
    let nearby = false;
    let withinRadius = false;
    if (korvyPos && korvyPos.lat != null && korvyPos.lon != null) {
      dist = Math.round(haversineM(korvyPos.lat, korvyPos.lon, ll.lat, ll.lon));
      opacity = narStyrka(dist, KORVY_FARO_TYPER.has(String(m.type)) || viktigtNycklar.has(markerNyckel(m.id)));   // full inom 80 m, svagare längre bort, fara och Viktigt alltid full
      nearby = dist <= 120;                     // "växer lite"-hook (icon-size)
      withinRadius = dist <= FALLNINGSRADIE_M;  // inom fällningsradie
    }
    // LUGNARE KÖRVY: en symbol föraren tryckt Klar på är halvgenomskinlig (samma bild, samma storlek) — aldrig fara, kultur eller något med Viktigt, bara skördarens körvy.
    opacity = dampadOpacitet(opacity, { id: String(m.id), typ: m.type, klara: klaraSymboler, harViktigt: viktigtNycklar.has(markerNyckel(m.id)), slaPa: dampaPa });
    // Körvyn: högstubbe/evighetsträd = en LITEN riktig symbol (liten=true, Martin 2026-11-04 — prickarna gick inte att känna igen), utan växande ring
    // (inget proximitetskort heller — se kö-effekten). Odlingsröse är prick överallt, också i planeringen (många på en fossil åker).
    const prick = arAlltidPrick(m.type);
    const liten = korvyActive && arPrick(m.type);
    const kommentar = prick ? null : kommentarTecken(kommentarNycklar.has(markerNyckel(m.id)) || !!String((m as any).comment ?? '').trim(), harFoto(m), viktigtNycklar.has(markerNyckel(m.id)));
    features.push({
      type: 'Feature',
      properties: prick
        ? { type: m.type, id: m.id, opacity: 1, dist: null, nearby: false, withinRadius: false, prick: true }
        : liten
          ? { type: m.type, id: m.id, opacity, dist, nearby: false, withinRadius: false, liten: true, kommentar }
          : { type: m.type || 'default', id: m.id, opacity, dist, nearby, withinRadius, kommentar },
      geometry: { type: 'Point', coordinates: [ll.lon, ll.lat] },
    });
  });
  return features;
}

// === Lagrens specar (kartans init lägger dem med map.addLayer) ===

/** Symbolerna. Röd fara överst bland symbolerna (lib/lagerOrdning symbolSortKey): sort-key gäller bara med z-order 'auto'. */
export function markersLayerSpec(): any {
  return {
    id: 'markers-layer',
    type: 'symbol',
    source: 'markers-source',
    layout: {
      'icon-image': ['concat', 'marker-', ['get', 'type']],
      'icon-size': ['interpolate', ['linear'], ['zoom'], 10, 0.15, 12, 0.2, 13, 0.3, 14, 0.4, 15, 0.5, 16, 0.6, 17, 0.75],
      'icon-allow-overlap': true,
      'icon-ignore-placement': true,
      'icon-padding': 2,
      'icon-pitch-alignment': 'viewport',
      'icon-rotation-alignment': 'viewport',
      'icon-anchor': 'center',
      'symbol-placement': 'point',
      // Röd fara överst bland symbolerna (lib/lagerOrdning symbolSortKey): sort-key gäller bara med z-order 'auto'.
      'symbol-z-order': 'auto',
      'symbol-sort-key': symbolSortKey(Array.from(KORVY_FARO_TYPER)),
    },
    // Högstubbar/evighetsträd ritas i körvyn som små prickar (markers-prick nedan) — inte som symbol.
    filter: ['!=', ['get', 'prick'], true],
    paint: {
      'icon-opacity': ['number', ['get', 'opacity'], 1],
      'icon-opacity-transition': { duration: 300 },
    },
  };
}

/** PRICKARNA: ca 6 px, grön (Natur, båda typerna), ingen ikon/etikett. Bara körvyns features bär prick=true. */
export function markersPrickSpec(): any {
  return {
    id: 'markers-prick',
    type: 'circle',
    source: 'markers-source',
    filter: ['==', ['get', 'prick'], true],
    paint: {
      'circle-radius': PRICK_DIAMETER_PX / 2,
      'circle-color': ['match', ['get', 'type'], 'eternitytree', symbolFarg('eternitytree'), 'odlingsrose', symbolFarg('odlingsrose'), symbolFarg('highstump')],   // Natur (grön), Odlingsröse Kultur (brun) — lib/larm/grupper
      'circle-opacity': 1,
      'circle-stroke-width': 1.5,
      'circle-stroke-color': PRICK_KANT_FARG,   // mörk kant: pricken syns mot både ljus och mörk karta
      'circle-stroke-opacity': 1,
      'circle-pitch-alignment': 'viewport',
    },
  };
}

/**
 * Osynlig träffyta för symbol-TAP. 44 px (TRAFFYTA.min) — samma träffyta som egenkontrollen. En symbol med kommentar (pratbubblan i hörnet) har en större: bubblan ligger 20–30 px från mitten
 * (mer när körvyn förstorar symbolen) och ska gå att trycka på — den hör till symbolen och öppnar symbolens kort.
 */
export function markersHitSpec(): any {
  return {
    id: 'markers-hit', type: 'circle', source: 'markers-source',
    paint: { 'circle-radius': ['case', ['all', ['has', 'kommentar'], ['!=', ['get', 'kommentar'], null]], TRAFF_RADIE_MED_KOMMENTAR_PX, TRAFF_RADIE_PX], 'circle-color': 'rgba(0,0,0,0)' },
  };
}

/**
 * KÖRVY-label: BARA danger-typer (powerline/manualfelling/warning/steep), alltid synliga. Faro-typerna ur den DELADE konstanten (samma källa som faro-larmet) → ingen drift.
 */
export function markersKorvyLabelSpec(): any {
  return {
    id: 'markers-korvy-label',
    type: 'symbol',
    source: 'markers-source',
    // Faror syns ALLTID med namn (Martin 2026-11-23: i lugnare körvy begränsas text till 100 m, men faror, kultur och Viktigt undantas — lib/korvyText).
    // Faro-typerna ur den DELADE konstanten (samma källa som faro-larmet) → ingen drift.
    filter: ['match', ['get', 'type'], [...KORVY_FARO_TYPER] as any, true, false],
    layout: {
      // Namnet under symbolen är symbolens eget namn (SYMBOL_NAMN) — samma som i menyn och larmkortet.
      'text-field': ['match', ['get', 'type'], ...[...KORVY_FARO_TYPER].flatMap((t) => [t, SYMBOL_NAMN[t] ?? '']), ''] as any,
      'text-size': 14,
      'text-offset': [0, 1.2],
      'text-anchor': 'top',
      'text-allow-overlap': true,
      'text-ignore-placement': true,
      'text-pitch-alignment': 'viewport',
      'text-rotation-alignment': 'viewport',
      'text-font': ['Open Sans Semibold', 'Open Sans Regular', 'Arial Unicode MS Regular'],
      'visibility': 'none',
    },
    paint: {
      'text-color': '#fff',
      'text-halo-color': 'rgba(0,0,0,0.6)',
      'text-halo-width': 1.2,
    },
  };
}
