'use client';

// Larmplatsens märke på kartan: den röda pricken med vita korset, tryck → popup, och positionerna (alla larmplatser på trakten)
// (flyttat ordagrant ur components/planering/PlannerKarna.tsx, steg 4N-1 del 3 — bara flytt).
// Tre effekter, i samma inbördes ordning som i sidan: (1) skapa bild, källa och lager, (2) tryck på märket, (3) skriv positionerna.
// Effekt (3) låg i sidan ~340 rader längre ned; de effekter som låg emellan rör aldrig 'larm-pin' (se hooks/larmPin.vakter.test.ts).
import { useEffect } from 'react';
import { canvasToMapLibreImage } from '@/lib/marker-icons';
import type { Larmpunkt } from '@/lib/larmpunkter';

type Ref = { current: any };

export function useLarmPin(p: {
  mapInstanceRef: Ref; mapLibreReady: boolean; larmPlacering: boolean; larmPunkterAlla: Larmpunkt[];
  skotningDrawingRef: Ref; omradeRitningRef: Ref; hornEditActiveRef: Ref; korvyFigurAktivRef: Ref; selectedSymbolRef: Ref; plusRadOppenRef: Ref; featureClickedRef: Ref;
  setLarmConfirmDelete: (v: boolean) => void; setLarmPopupOpen: (v: boolean) => void;
}) {
  const {
    mapInstanceRef, mapLibreReady, larmPlacering, larmPunkterAlla,
    skotningDrawingRef, omradeRitningRef, hornEditActiveRef, korvyFigurAktivRef, selectedSymbolRef, plusRadOppenRef, featureClickedRef,
    setLarmConfirmDelete, setLarmPopupOpen,
  } = p;
  // === Larmkoordinat-märke: dödcentrerad RÖD prick + vitt kors — mitten på koordinaten ===
  // Röd = akut (larm), blå är reserverat för arbete. Ligger ÖVERST i z-ordningen (moveLayer
  // nedan) så inget arbetslager kan dölja den vid en olycka — ingen ska behöva zooma för att
  // skilja larmet från ett avlägg intill.
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    try {
      if (!map.hasImage('larm-pin-icon')) {
        const S = 72;
        const cnv = document.createElement('canvas');
        cnv.width = S; cnv.height = S;
        const ctx = cnv.getContext('2d');
        if (ctx) {
          // Dödcentrerad: mitten sitter på koordinaten oavsett pitch/zoom/vinkel.
          // (En droppe med spets-ankare funkar bara i platt läge — kartan lutas 28–50°.)
          const cx = S / 2, cy = S / 2, r = S * 0.30;
          ctx.fillStyle = '#ffffff';   // vit ytterring = kontur mot all bakgrund
          ctx.beginPath();
          ctx.arc(cx, cy, r + 4, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#ff3b30';   // röd prick (akut)
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#ffffff'; // vitt kors
          ctx.lineWidth = S * 0.075;
          ctx.lineCap = 'round';
          const k = r * 0.52;
          ctx.beginPath();
          ctx.moveTo(cx - k, cy); ctx.lineTo(cx + k, cy);
          ctx.moveTo(cx, cy - k); ctx.lineTo(cx, cy + k);
          ctx.stroke();
          const mapImg = canvasToMapLibreImage(cnv);
          if (mapImg && !map.hasImage('larm-pin-icon')) map.addImage('larm-pin-icon', mapImg);
        }
      }
      if (!map.getSource('larm-pin-source')) {
        map.addSource('larm-pin-source', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } as any });
      }
      if (!map.getLayer('larm-pin')) {
        map.addLayer({
          id: 'larm-pin', type: 'symbol', source: 'larm-pin-source',
          layout: {
            'icon-image': 'larm-pin-icon',
            'icon-size': ['interpolate', ['linear'], ['zoom'], 8, 0.5, 14, 0.8, 17, 1.0],
            'icon-anchor': 'center',
            'icon-allow-overlap': true,
            'icon-ignore-placement': true,
            // INGEN text-etikett — med flit. Röd pin + vitt kryss är den universella nödsymbolen och
            // förklarar sig själv överallt. En "Larm"-text måste offsetas från larmpunkten, men avlägget
            // ligger ~3 m bort och SEPARERAR vid hög zoom -> varje offset (fast px eller em) drev in
            // etiketten i avläggsfyrkanten så den pekade på fel markör. MapLibres text-offset är dessutom
            // alltid i em (spårar text-size), så den kan aldrig hållas pixel-konstant mot en granne som
            // skalar på icon-size. Hellre ingen etikett än en som ibland pekar fel. (Avläggets nummer
            // 01-1 behåller sin etikett — det går inte att gissa ur symbolen; se trakt-punkt-label.)
          },
        });
      }
      // Osynlig hitbox — generöst tap-target på telefon (som hogar-hit)
      if (!map.getLayer('larm-pin-hit')) {
        map.addLayer({
          id: 'larm-pin-hit', type: 'circle', source: 'larm-pin-source',
          filter: ['==', ['get', 'objektets'], true],
          paint: { 'circle-radius': 22, 'circle-color': 'rgba(0,0,0,0)' },
        });
      }
      // Larmet ÖVERST — akut, får aldrig döljas av trakt-geometrin eller andra arbetslager.
      if (map.getLayer('larm-pin-hit')) map.moveLayer('larm-pin-hit');
      if (map.getLayer('larm-pin')) map.moveLayer('larm-pin');
    } catch (e) { console.error('[Larm-pin] setup-fel:', e); }
  }, [mapLibreReady]);

  // === Larmkoordinat-märket: tryck på det → popup (flytta / ta bort / tillfartsväg) ===
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    const onLarmClick = () => {
      if (skotningDrawingRef.current || omradeRitningRef.current || hornEditActiveRef.current || korvyFigurAktivRef.current || selectedSymbolRef.current || plusRadOppenRef.current) return; // urvalsritning: tryck = hörn, aldrig larm-popup
      if (larmPlacering) return; // mitt i en flytt — öppna inte popupen
      featureClickedRef.current = true;
      setLarmConfirmDelete(false);
      setLarmPopupOpen(true);
    };
    const onEnter = () => { map.getCanvas().style.cursor = 'pointer'; };
    const onLeave = () => { map.getCanvas().style.cursor = ''; };
    map.on('click', 'larm-pin-hit', onLarmClick);
    map.on('mouseenter', 'larm-pin-hit', onEnter);
    map.on('mouseleave', 'larm-pin-hit', onLeave);
    return () => {
      map.off('click', 'larm-pin-hit', onLarmClick);
      map.off('mouseenter', 'larm-pin-hit', onEnter);
      map.off('mouseleave', 'larm-pin-hit', onLeave);
    };
  }, [mapLibreReady, larmPlacering]);

  // === Larmkoordinat-pin: uppdatera position när koordinaten ändras (tom = ingen pin) ===
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    const src: any = map.getSource('larm-pin-source');
    if (!src || !src.setData) return;
    // ALLA larmplatser (lib/larmpunkter): Vida lägger en vid varje avlägg. Bara objektets egen (`objektets`) går att trycka på — den ändrar planeraren.
    const features: any[] = larmPunkterAlla.map((p) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [p.lng, p.lat] }, properties: { objektets: p.objektets } }));
    src.setData({ type: 'FeatureCollection', features } as any);
  }, [larmPunkterAlla, mapLibreReady]);
}
