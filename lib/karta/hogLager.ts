// Flyttad ur components/planering/PlannerKarna.tsx (uppdelningen, steg 2A) — ordagrant, ingen ändring av innehållet.
import { hogRadie, hogHalvBild, HOG_HALV_BILD, HOG_HALV_RADIE_PX } from '../hogPrick';

// Högarna som prickar (skotarläget och planeringsvyn, lib/skotarHogarKvar). Läggs i kartans grundlager OCH körvyns (stilbyte återskapar lagren).
/** Under den här zoomen syns inga högar — kartan är lugn utzoomat. */
export const HOGAR_FRAN_ZOOM = 15;
/** Ordet på egna Blött-ytor står först från den här zoomen. */
export const BLOTT_ORD_FRAN_ZOOM = 16;
export function laggTillHogPrickar(map: any) {
  // Förarens markeringar (tabellen skotar_hog_markering) syns bara som att högarna försvinner — inget grått område (Martin 2026-11-11: "rent och snyggt").
  for (const k of ['skotar-hogar-vald-source', 'skotar-hogomrade-source']) {
    if (!map.getSource(k)) { try { map.addSource(k, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } }); } catch (e) { console.error('[Högar] källa', k, e); } }
  }
  if (!map.getLayer('drawing-hogomrade-fill')) {
    try {
      // Samma blå som Mät (Martin 2026-11-01: vitt såg ut som högarna, som är vita prickar). Mörk kant så linjen syns över de blå basvägarna.
      map.addLayer({ id: 'drawing-hogomrade-fill', type: 'fill', source: 'skotar-hogomrade-source', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': '#0a84ff', 'fill-opacity': 0.18 } });
      map.addLayer({ id: 'drawing-hogomrade-kant', type: 'line', source: 'skotar-hogomrade-source', filter: ['==', ['geometry-type'], 'LineString'], paint: { 'line-color': 'rgba(0,0,0,0.85)', 'line-width': 7 }, layout: { 'line-cap': 'round', 'line-join': 'round' } });
      map.addLayer({ id: 'drawing-hogomrade-line', type: 'line', source: 'skotar-hogomrade-source', filter: ['==', ['geometry-type'], 'LineString'], paint: { 'line-color': '#0a84ff', 'line-width': 4 }, layout: { 'line-cap': 'round', 'line-join': 'round' } });
      map.addLayer({ id: 'drawing-hogomrade-punkt', type: 'circle', source: 'skotar-hogomrade-source', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 6, 'circle-color': '#0a84ff', 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2 } });
    } catch (e) { console.error('[Högar] område förhand:', e); }
  }
  if (!map.getSource('skotar-hogar-source')) {
    try { map.addSource('skotar-hogar-source', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } }); }
    catch (e) { console.error('[Skotarkörvy] hogar-source:', e); }
  }
  if (!map.getLayer('skotar-hogar-dots')) {
    try {
      map.addLayer({
        id: 'skotar-hogar-dots', type: 'circle', source: 'skotar-hogar-source',
        // Högarna kommer fram först inzoomat (Martin 2026-11-06: utzoomat bara trakten, vägen, faran och det han ska spara).
        minzoom: HOGAR_FRAN_ZOOM,
        // Ljus prick med mörk kant (Martin 2026-11-01, som Komatsu MaxiVision): större prick = mer virke kvar (v, m³).
        // Färgen = högens trädslag i hela färger (Martin 2026-11-06, bild K); blandad hög får andra halvan i lagret skotar-hogar-halv.
        // Ett eget sortiment under + ger sin färg (lib/skotarHogarKvar HOG_PRICK_FARG). a = tonar bort det lassen tog.
        paint: {
          'circle-color': ['get', 'farg'],
          'circle-stroke-color': 'rgba(0,0,0,0.75)',
          'circle-stroke-width': 1.5,
          // Stor skillnad mellan en riktig hög och en rest (Martin 2026-11-01: "ser ut som snö"): 1 m³ ett korn, 15 m³ en tydlig prick.
          'circle-radius': hogRadie(1) as any,
          'circle-opacity': ['coalesce', ['get', 'a'], 0.95],
          'circle-stroke-opacity': ['coalesce', ['get', 'a'], 0.95],
        },
        layout: { 'visibility': 'none' },
      });
    } catch (e) { console.error('[Skotarkörvy] hogar-dots:', e); }
  }
  // Blandad hög: andra trädslagets färg som en halv skiva ovanpå pricken (samma storlek, samma tonning). SDF-bild så färgen kommer ur datan.
  if (!map.hasImage?.(HOG_HALV_BILD)) { try { const b = hogHalvBild(); map.addImage(HOG_HALV_BILD, b, { sdf: true }); } catch (e) { console.error('[Högar] halv-bild:', e); } }
  if (!map.getLayer('skotar-hogar-halv')) {
    try {
      map.addLayer({
        id: 'skotar-hogar-halv', type: 'symbol', source: 'skotar-hogar-source', minzoom: HOGAR_FRAN_ZOOM,
        filter: ['has', 'farg2'],
        layout: { 'icon-image': HOG_HALV_BILD, 'icon-size': hogRadie(1 / HOG_HALV_RADIE_PX) as any, 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'visibility': 'none' },
        paint: { 'icon-color': ['get', 'farg2'], 'icon-opacity': ['coalesce', ['get', 'a'], 0.95] },
      });
    } catch (e) { console.error('[Högar] halv:', e); }
  }
  // Ringen runt högen man tryckt på (kortet Tagen / Ligger kvar är öppet).
  if (!map.getLayer('skotar-hogar-vald')) {
    try {
      map.addLayer({ id: 'skotar-hogar-vald', type: 'circle', source: 'skotar-hogar-vald-source',
        paint: { 'circle-radius': 16, 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 3 } });
    } catch (e) { console.error('[Högar] ring:', e); }
  }
}
