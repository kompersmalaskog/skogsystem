// Flyttad ur components/planering/PlannerKarna.tsx (uppdelningen, steg 2B-4) — ordagrant, ingen ändring av innehållet.
// Kartans stil: baskällorna (flygfoto, OSM, topo, Lantmäteriet) och de fyra baslagren. Baslagrens initiala synlighet följer valt kartlager (mapType).
// Golden-test: `kartaGrund.golden.test.ts` (`kartaStil` per kartlager).
import { flygfotoMall } from '@/lib/flygfotoRuta'
import { KARTRUTA_MALL } from '@/lib/kartNedladdning'
import { kartBasPaint } from '../kartBas'

export function byggKartaStil(mapType: string) {
  return {
    version: 8 as const,
    sources: {
      // FLYGFOTO — Lantmäteriets ortofoto 0,5 m via egen proxy. Esri World Imagery borttagen:
      // kommersiell användning kräver ArcGIS-licens. (Intern id 'satellite' behållet — bara
      // visningsnamnet är "Flygfoto", vilket är vad bilden faktiskt är.)
      satellite: {
        type: 'raster' as const,
        tiles: [flygfotoMall()],   // 256-rutor; 512 (JPEG) på skärmar med hög upplösning — lib/flygfotoRuta
        tileSize: 256,
        maxzoom: 18,
        attribution: '&copy; Lantmäteriet',
      },
      osm: {
        type: 'raster' as const,
        tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
        tileSize: 256,
        maxzoom: 19,
        attribution: '&copy; OpenStreetMap',
      },
      // TOPOKARTA — SAMMA Lantmäteriet-källa som Karta, fast i FULL FÄRG (topowebbkartan) med
      // tydliga höjdkurvor. OpenTopoMap BORTTAGEN: volontärdriven utan tillgänglighetsgaranti,
      // en enda host, uppmätt 1,5–2 s per orenderad ruta. En källa, två presentationer.
      // Höjdkurvor-overlayen var SAMMA OpenTopoMap-tiles ("två namn, en källa") — borttagen;
      // LM har höjdkurvorna inbakade i kartan.
      topographic: {
        type: 'raster' as const,
        tiles: [KARTRUTA_MALL.topographic],
        tileSize: 256,
        maxzoom: 17,
        attribution: '&copy; Lantmäteriet',
      },
      // Lantmäteriet topowebb (nedtonad) via egen proxy /api/forarkarta — SVENSK topografisk
      // baskarta, server-cache + CDN-cache. CARTO Positron borttagen (kräver Enterprise-licens
      // för kommersiell drift). Proxyn byter till LM öppna data-WMTS när LM_OPEN_TOPO_TOKEN sätts.
      lantmateriet: {
        type: 'raster' as const,
        tiles: [KARTRUTA_MALL.lantmateriet],
        tileSize: 256,
        maxzoom: 17,
        attribution: '&copy; Lantmäteriet',
      },
    },
    layers: [
      // Ljusgrå bakgrund (#e8e8e8) syns när tiles inte hunnit laddas eller vid
      // utzoom bortom täckning. Tidigare #0a0a0a (svart) gav stor skarp kontrast
      // mot ljusa karttiles → "svarta hörn" vid zoom/laddning. Neutral grå
      // smälter ihop bättre med både Karta och Topokarta (Lantmäteriet),
      // osm. Körvy 2D använder samma 'bg'-layer som fallback.
      { id: 'bg', type: 'background' as const, paint: { 'background-color': '#e8e8e8' } },
      { id: 'osm-layer', type: 'raster' as const, source: 'osm', paint: kartBasPaint('osm'), layout: { visibility: (mapType === 'osm' ? 'visible' : 'none') as 'visible' | 'none' } },
      // Baslagrens initiala synlighet följer det valda kartlagret (mapType: sparad lokalt/på kontot, annars Flygfoto) → ingen blixt av fel lager före handleMapReady.
      // handleMapReady läser mapType för att sätta exakt visibility vid map-init —
      // initial-värdena här är fallback om handleMapReady av nån anledning inte kör.
      { id: 'satellite-layer', type: 'raster' as const, source: 'satellite', paint: kartBasPaint('satellite'), layout: { visibility: (mapType === 'satellite' ? 'visible' : 'none') as 'visible' | 'none' } },
      // LM-baskartan är TYST: nedtonad topowebb + avmättnad/kontrast/opacitet så förarens egna
      // symboler, traktgränser, larmpin och GPS-prick DOMINERAR. Kartan = underlag, ej huvudsak.
      { id: 'lm-layer', type: 'raster' as const, source: 'lantmateriet', paint: kartBasPaint('lantmateriet'), layout: { visibility: (mapType === 'lantmateriet' ? 'visible' : 'none') as 'visible' | 'none' } },
      { id: 'terrain-layer', type: 'raster' as const, source: 'topographic', paint: kartBasPaint('terrain'), layout: { visibility: (mapType === 'terrain' ? 'visible' : 'none') as 'visible' | 'none' } },
    ],
  }
}
