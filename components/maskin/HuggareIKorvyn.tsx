'use client';

// HUGGAREN I KÖRVYN (Martin 2026-12-21: 70 m, alla maskiner i trakten). Huggarens klocka skickar sin position under Farligt jobb
// och Motorsåg (/api/hemkomst/plats); körvyn frågar var 15:e sekund var huggarna är (/api/hemkomst/huggare, inom 1 km).
//   • Långt bort: en orange prick på kartan. Ingen text.
//   • Inom 70 m: röd ram runt hela skärmen (samma ram som fara, lib/larm/ram), en röd ring på 70 m runt huggaren och raden "Huggare 45 m".
//   • Hörs inte (ingen position på 2 min) men senast nära: grå ring på kartan och raden "Huggaren hörs inte · senast 10:38". Aldrig rött:
//     vi vet inte var hen är nu.
// Ett läsfel är ingen huggare — men raden säger det när en huggare redan syns, så att föraren inte tror att hen gått.
// Logiken: lib/hemkomst/huggare.ts. Ingen egen beräkning här.
import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { LarmRam } from '@/components/planering/LarmRam';
import { HUGGARE_NARA_M, huggareNara, huggareText, huggareTyst, type Huggare } from '@/lib/hemkomst/huggare';
import { AVSTAND, FARG, RADIE, TYP } from '@/lib/design/tokens';
import type { GpsLive } from '@/lib/gpsLive';

export const HUGGARE_FRAGA_MS = 15_000;
const KALLA = 'huggare';
const KALLA_RING = 'huggare-ring';

type Svar = { lista: Huggare[]; fel: boolean };

/** Frågar servern var huggarna är, var 15:e sekund medan körvyn är igång och maskinen har en position. */
export function useHuggare(aktiv: boolean, gps: GpsLive): Svar {
  const [svar, setSvar] = useState<Svar>({ lista: [], fel: false });
  useEffect(() => {
    if (!aktiv) { setSvar({ lista: [], fel: false }); return; }
    let levande = true;
    const fraga = async () => {
      const p = gps.pos();
      if (!p) return;
      try {
        const r = await fetch(`/api/hemkomst/huggare?lat=${p.lat}&lng=${p.lon}`, { cache: 'no-store' });
        const j = await r.json().catch(() => null);
        if (!levande) return;
        if (r.ok && j?.ok && Array.isArray(j.huggare)) setSvar({ lista: j.huggare, fel: false });
        else setSvar((s) => ({ ...s, fel: true }));
      } catch {
        if (levande) setSvar((s) => ({ ...s, fel: true }));
      }
    };
    void fraga();
    const t = setInterval(fraga, HUGGARE_FRAGA_MS);
    return () => { levande = false; clearInterval(t); };
  }, [aktiv, gps]);
  return svar;
}

/** En cirkel med radien `m` meter som polygon (för 70 m-ringen). */
function cirkel(lat: number, lng: number, m: number, n = 48): [number, number][] {
  const dLat = m / 111_195;
  const dLng = m / (111_195 * Math.cos((lat * Math.PI) / 180));
  return Array.from({ length: n + 1 }, (_, i) => {
    const v = (i / n) * 2 * Math.PI;
    return [lng + dLng * Math.cos(v), lat + dLat * Math.sin(v)];
  });
}

/** Ritar huggarna på kartan: orange prick (hörs), grå ring (hörs inte), röd ring på 70 m runt den som är nära. */
function useHuggareLager(map: MapLibreMap | null, redo: boolean, lista: Huggare[]) {
  useEffect(() => {
    if (!map || !redo) return;
    const nara = huggareNara(lista);
    const punkter = { type: 'FeatureCollection' as const, features: lista.map((h) => ({
      type: 'Feature' as const, properties: { hors: h.hors ? 1 : 0 }, geometry: { type: 'Point' as const, coordinates: [h.lng, h.lat] },
    })) };
    const ring = { type: 'FeatureCollection' as const, features: nara ? [{
      type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates: cirkel(nara.lat, nara.lng, HUGGARE_NARA_M) },
    }] : [] };
    try {
      const k = map.getSource(KALLA) as any;
      if (k) k.setData(punkter); else map.addSource(KALLA, { type: 'geojson', data: punkter });
      const kr = map.getSource(KALLA_RING) as any;
      if (kr) kr.setData(ring); else map.addSource(KALLA_RING, { type: 'geojson', data: ring });
      if (!map.getLayer('huggare-ring')) map.addLayer({ id: 'huggare-ring', type: 'line', source: KALLA_RING, paint: { 'line-color': FARG.rod, 'line-width': 3, 'line-dasharray': [2, 2] } });
      if (!map.getLayer('huggare-prick')) map.addLayer({ id: 'huggare-prick', type: 'circle', source: KALLA, paint: {
        'circle-radius': 9,
        'circle-color': ['case', ['==', ['get', 'hors'], 1], FARG.orange, 'rgba(0,0,0,0)'],
        'circle-stroke-color': ['case', ['==', ['get', 'hors'], 1], FARG.text, FARG.text3],
        'circle-stroke-width': 3,
        'circle-pitch-alignment': 'viewport',
      } });
      // Överst, som GPS-pricken: andra lager som läggs till senare får inte skymma huggaren.
      map.moveLayer('huggare-ring');
      map.moveLayer('huggare-prick');
    } catch { /* kartans stil laddas om: nästa svar ritar igen */ }
  }, [map, redo, lista]);
}

const klockslag = (iso: string) => new Date(iso).toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Stockholm' });

export function HuggareRad({ text, farg }: { text: string; farg: string }) {
  return (
    <div style={{ position: 'fixed', left: AVSTAND.m, right: AVSTAND.m, bottom: `calc(env(safe-area-inset-bottom, 0px) + 96px)`, zIndex: 621, display: 'flex', justifyContent: 'center', pointerEvents: 'none' }}>
      <div role="status" data-testid="huggare-rad" style={{
        boxSizing: 'border-box', display: 'flex', alignItems: 'center', gap: AVSTAND.s, minHeight: 48,
        padding: `${AVSTAND.s}px ${AVSTAND.l}px`, background: FARG.kort, border: `2px solid ${farg}`, borderRadius: RADIE.sheet, color: FARG.text, ...TYP.rubrik,
      }}>
        <span aria-hidden="true" style={{ width: AVSTAND.m, height: AVSTAND.m, borderRadius: RADIE.cirkel, background: farg, flexShrink: 0 }} />
        <span>{text}</span>
      </div>
    </div>
  );
}

/** Vad raden ska säga, eller null. Ren funktion (testad). */
export function huggareRadInnehall(lista: Huggare[], fel: boolean): { text: string; farg: string; ram: boolean } | null {
  const nara = huggareNara(lista);
  if (nara) return { text: huggareText(nara.avstand_m), farg: FARG.rod, ram: true };
  const tyst = huggareTyst(lista);
  if (tyst) return { text: `Huggaren hörs inte · senast ${klockslag(tyst.senast)}`, farg: FARG.text3, ram: false };
  if (fel && lista.length > 0) return { text: 'Huggaren kunde inte läsas', farg: FARG.text3, ram: false };
  return null;
}

export function HuggareIKorvyn({ aktiv, gps, mapRef, mapRedo, miniDok }: {
  aktiv: boolean; gps: GpsLive; mapRef: React.MutableRefObject<MapLibreMap | null>; mapRedo: boolean; miniDok: Document | null;
}) {
  const { lista, fel } = useHuggare(aktiv, gps);
  // Inaktiv: lagren töms (inte bara slutar uppdateras), så att ingen gammal prick ligger kvar.
  useHuggareLager(mapRef.current, mapRedo, aktiv ? lista : []);
  if (!aktiv) return null;
  const rad = huggareRadInnehall(lista, fel);
  if (!rad) return null;
  const innehall = <>{rad.ram && <LarmRam farg={FARG.rod} />}<HuggareRad text={rad.text} farg={rad.farg} /></>;
  return miniDok ? createPortal(innehall, miniDok.body) : innehall;
}
