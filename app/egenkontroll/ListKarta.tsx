'use client';

// Kartan bakom egenkontrollens lista — samma karta som planeringsvyns objektlista när inget objekt är valt (components/planering/ObjektKartaTom):
// Lantmäteriets karta i standardstyrka, objekten som prickar (lib/objektKarta + lib/hooks/useObjektPrickar: kameran passas så alla prickar
// ryms i den synliga delen, tryck på en prick = tryck på raden, tom karta gör ingenting), den egna positionen som en blå prick och en rund
// hem-knapp i glas uppe till vänster (som planeringen — listan har inget toppfält).

import React, { useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import GlasStil from '@/components/design/GlasStil';
import { GLAS_RUND } from '@/components/design/KartHuvud';
import { useObjektPrickar } from '@/lib/hooks/useObjektPrickar';
import { TOM_KARTA_START, tomKartaStil, type KartPrickar } from '@/lib/objektKarta';
import { AVSTAND, FARG } from '@/lib/design/tokens';

const MapLibreMap = dynamic(() => import('@/components/MapLibreMap'), { ssr: false });

export const POS_KALLA = 'ek-lista-pos';
export const POS_LAGER = 'ek-lista-pos-prick';

const HemIkon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={FARG.text} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M3 12 L12 3 L21 12" />
    <path d="M5 10 L5 21 L19 21 L19 10" />
  </svg>
);

export default function ListKarta({ prickar, pos }: { prickar: KartPrickar | null; pos: { lat: number; lng: number } | null }) {
  const [karta, setKarta] = useState<any | null>(null);
  const stil = useMemo(() => tomKartaStil('lantmateriet'), []);
  useObjektPrickar({ map: karta, aktiv: true, prickar, aterstall: false });

  // Den egna positionen (en fix, useEnPosition) — blå prick med vit kant, under objektprickarna.
  useEffect(() => {
    if (!karta || !pos) return;
    const data = { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [pos.lng, pos.lat] } }] };
    const satt = () => {
      try {
        const k = karta.getSource(POS_KALLA);
        if (k) { k.setData(data); return; }
        karta.addSource(POS_KALLA, { type: 'geojson', data });
        const forst = karta.getLayer('objlista-ring') ? 'objlista-ring' : undefined;
        karta.addLayer({ id: POS_LAGER, type: 'circle', source: POS_KALLA,
          paint: { 'circle-radius': 7, 'circle-color': FARG.bla, 'circle-stroke-color': FARG.text, 'circle-stroke-width': 2.5 } }, forst);
      } catch { /* stilen laddas: nästa ändring försöker igen */ }
    };
    if (karta.isStyleLoaded?.() === false) karta.once?.('idle', satt); else satt();
  }, [karta, pos]);

  return (
    <>
      <GlasStil />
      <div data-testid="egenkontroll-karta" style={{ position: 'fixed', inset: 0, background: FARG.bg }}>
        <MapLibreMap
          onMapReady={setKarta}
          onMapRemoved={() => setKarta(null)}
          initialCenter={TOM_KARTA_START.center}
          initialZoom={TOM_KARTA_START.zoom}
          mapStyle={stil as any}
          style={{ position: 'absolute', inset: 0 }}
        />
      </div>
      <div style={{ position: 'fixed', top: `calc(env(safe-area-inset-top, 0px) + ${AVSTAND.m}px)`, left: AVSTAND.l, zIndex: 100, pointerEvents: 'none' }}>
        <Link href="/" aria-label="Hem" data-testid="egenkontroll-hem" className="press-scale glas glas-ikon" style={GLAS_RUND}><HemIkon /></Link>
      </div>
    </>
  );
}
