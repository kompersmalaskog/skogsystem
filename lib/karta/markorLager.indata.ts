// Indata till golden-testet för markeringarnas kartlager (uppdelningen, steg 2B-3): Brokamåla 1:5 V-H -26 ur prod 2026-11-23 (förarens 18 symboler), plus
// prickar, en symbol med foto och kommentar och en symbol med numeriskt id (som `Date.now()`), i tre lägen: planeringsvyn, körvyn (Giant) och minikartan.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { PRICK_LAGER_ID } from '../miljokrav';

const FX = JSON.parse(readFileSync(path.join(process.cwd(), 'lib/__fixtures__/brokamala_lugnare_2026-11-23.json'), 'utf8'));

export const OBJEKT = FX.objekt as { namn: string; lat: number; lng: number };
export const MAP_CENTER = { lat: OBJEKT.lat, lng: OBJEKT.lng };
export const SKALA = 156543.03392 * Math.cos(OBJEKT.lat * Math.PI / 180) / Math.pow(2, 16);   // som sidans `scale` vid zoom 16

/** Förarens symboler + några som fixturen saknar (prickar, foto, numeriskt id). */
export function markeringar(): any[] {
  const bas = (FX.markeringar as any[]).map((m) => ({ ...m, isMarker: true }));
  bas[1].comment = 'Kör inte här när det är blött';      // en vanlig kommentar
  bas[2].photoPath = 'brokamala/foto-1.jpg';              // ett foto
  return [
    ...bas,
    { id: 1795536165549, type: 'highstump', x: 12.5, y: -20.25, isMarker: true },     // prick (högstubbe), numeriskt id
    { id: 'm-ev1', type: 'eternitytree', x: -40, y: 33.5, isMarker: true },            // prick (evighetsträd)
    { id: 'm-ro1', type: 'odlingsrose', x: 5.5, y: 48, isMarker: true },               // prick överallt (odlingsröse)
    { id: 'm-nox', type: 'warning', isMarker: true },                                   // saknar x/y → ritas inte
    { id: 'm-linje', type: 'mainRoad', x: 1, y: 2, isMarker: false },                  // inte en symbol → ritas inte
  ];
}

const nyckel = (id: any) => `marker:${id}`;
export const VIKTIGT = new Set([nyckel('m14'), nyckel(1795536165549)]);
export const KOMMENTAR = new Set([nyckel('m3'), nyckel('m-ev1')]);

export interface Scenario { namn: string; indata: any }

const OVERLAYS_PA = { [PRICK_LAGER_ID]: true };
const OVERLAYS_AV = { [PRICK_LAGER_ID]: false };
/** GPS-position några meter från symbolerna (Giant på Brokamåla). */
const GIANT = { lat: OBJEKT.lat + 0.00045, lon: OBJEKT.lng - 0.0004 };

/** En position `meter` öster om en symbol (för att prova närhetsgränserna 40 och 120 m). */
function narSymbol(id: string, meter: number) {
  const m = markeringar().find((x) => x.id === id)!;
  const ll = svgTillLatLon(MAP_CENTER, SKALA)(m.x, m.y);
  return { lat: ll.lat, lon: ll.lon + meter / (111320 * Math.cos(ll.lat * Math.PI / 180)) };
}

export function scenarier(): Scenario[] {
  const gps = (p: { lat: number; lon: number } | null) => ({ pos: () => p });
  const bas = { markers: markeringar(), viktigtNycklar: VIKTIGT, kommentarNycklar: KOMMENTAR, vagSpokeSymboler: new Set<string>(), klaraSymboler: new Set<string>(), dampaPa: false, mapCenter: MAP_CENTER, scale: SKALA };
  return [
    { namn: 'planering', indata: { ...bas, korvyActive: false, overlays: OVERLAYS_PA, gps: gps(null) } },
    { namn: 'planering + vägsymbol-spöke', indata: { ...bas, korvyActive: false, overlays: OVERLAYS_PA, gps: gps(null), vagSpokeSymboler: new Set(['m1', 'm5']) } },
    { namn: 'körvy Giant (skördare, Klar på två symboler)', indata: { ...bas, korvyActive: true, overlays: OVERLAYS_PA, gps: gps(GIANT), klaraSymboler: new Set(['m3', 'm14', 'm2']), dampaPa: true } },
    { namn: 'körvy Giant, prickarna släckta i lagerväljaren', indata: { ...bas, korvyActive: true, overlays: OVERLAYS_AV, gps: gps(GIANT), dampaPa: true } },
    { namn: 'körvy skotare (ingen dämpning)', indata: { ...bas, korvyActive: true, overlays: OVERLAYS_PA, gps: gps(GIANT), klaraSymboler: new Set(['m3']), dampaPa: false } },
    { namn: 'körvy utan GPS-position', indata: { ...bas, korvyActive: true, overlays: OVERLAYS_PA, gps: gps(null), dampaPa: true } },
    { namn: 'körvy 25 m från bron (inom fällningsradien), Klar på bro och naturhörna', indata: { ...bas, korvyActive: true, overlays: OVERLAYS_PA, gps: gps(narSymbol('m1', 25)), klaraSymboler: new Set(['m1', 'm9', 'm10']), dampaPa: true } },
    { namn: 'körvy 35 m från bron (mellan 30 och 40 m)', indata: { ...bas, korvyActive: true, overlays: OVERLAYS_PA, gps: gps(narSymbol('m1', 35)), dampaPa: true } },
    { namn: 'körvy 100 m från bron (nära men utanför radien)', indata: { ...bas, korvyActive: true, overlays: OVERLAYS_PA, gps: gps(narSymbol('m1', 100)), klaraSymboler: new Set(['m1']), dampaPa: false } },
    { namn: 'minikarta (körvy, annan position)', indata: { ...bas, korvyActive: true, overlays: OVERLAYS_PA, gps: gps({ lat: OBJEKT.lat - 0.0002, lon: OBJEKT.lng + 0.0003 }), dampaPa: true, klaraSymboler: new Set(['m3']) } },
    { namn: 'objektet saknar position', indata: { ...bas, korvyActive: true, overlays: OVERLAYS_PA, gps: gps(GIANT), objektSaknarPosition: true } },
  ];
}

/** Sidans svgToLatLon (page.tsx), ordagrant. */
export function svgTillLatLon(mapCenter: { lat: number; lng: number }, scale: number) {
  return (x: number, y: number) => {
    const mPerDegLat = 111320;
    const mPerDegLon = 111320 * Math.cos(mapCenter.lat * Math.PI / 180);
    const dxMeters = x * scale;
    const dyMeters = -y * scale;
    const lon = mapCenter.lng + dxMeters / mPerDegLon;
    const lat = mapCenter.lat + dyMeters / mPerDegLat;
    return { lat, lon };
  };
}
