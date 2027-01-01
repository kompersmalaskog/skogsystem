'use client';

// Markerings-, linje- och zonsynken till kartkällorna (lines-source + backvag-source, basvägsnumreringen, zones-source + zones-etikett-source, grans-source, yta-nr-source,
// markers-source, arrows-source, trad-source + korupp-source) — flyttat ordagrant ur components/planering/PlannerKarna.tsx, steg 4F-4 (bara flytt). Sex hooks, var och en anropad där dess
// första effekt stod i sidan, så effektordningen är oförändrad. Sidan äger fortfarande markeringarna, refarna `korUppPilarRef` och `tradRitadeRef` och förslagen
// (`tradForslag`, `vagSpokeFarg`, `vagSpokeSymboler`) och skickar in dem.
import { useEffect, useMemo } from 'react';
import { mt } from '@/lib/fart/matt';
import { useGpsAvledd, useGpsEffekt } from '@/lib/hooks/useGpsLive';
import type { GpsLive } from '@/lib/gpsLive';
import { arVagTyp, backvagFeature } from '../backvag';
import { korEgenskap } from '../korordningKarta';
import { statusPerVag, type KorVag } from '../korordning';
import { linjerNaraNyckel as linjerNaraNyckelUr } from '../linjerNara';
import { ringCentroid } from '../traktGeometri';
import { zonEtikettPunkter } from '../ytaEtikett';
import { PRICK_LAGER_ID } from '../miljokrav';
import { byggMarkorFeatures } from '../karta/markorLager';
import { TRAD_KALLA, arFallTrad, tradData, tradPosUr, synligaTrad, type TradPos, type TradForslag } from '../fallTrad';
import { KORUPP_KALLA, arKorUpp, korUppUr, korUppData, type KorUppPos } from '../korUpp';

type Ref = { current: any };

export function useLinjeSynk(p: {
  mapInstanceRef: Ref,
  mapLibreReady: boolean,
  markers: any[],
  mapCenter: { lat: number; lng: number },
  visibleLines: Record<string, boolean>,
  korvyActive: boolean,
  korVagar: KorVag[],
  vagSpokeFarg: Map<string, any>,
  objektSaknarPosition: boolean,
  redigeraGransIdn: string[],
  svgToLatLon: (x: number, y: number) => { lat: number; lon: number },
  gps: GpsLive;
}) {
  const { mapInstanceRef, mapLibreReady, markers, mapCenter, visibleLines, korvyActive, korVagar, vagSpokeFarg, objektSaknarPosition, redigeraGransIdn, svgToLatLon, gps } = p;
  // KÖRVY: vilka linjer som ligger inom 200 m från maskinen. Svaret räknas vid varje position (billigt: avstånd, inga features) men själva linjekällan nedan skrivs om bara när SVARET ändras.
  // Förut byggdes och skrevs alla linjer om vid varje GPS-position (och loggades) för att kunna uppdatera `nearby`.
  const linjeLatLon = useMemo(() => {
    const ut: Array<{ id: string; pt: Array<[number, number]> }> = [];
    for (const m of markers as any[]) {
      if (!m.isLine || !m.path || m.path.length < 2) continue;
      ut.push({ id: String(m.id), pt: m.path.map((p: any) => { const ll = svgToLatLon(p.x, p.y); return [ll.lat, ll.lon] as [number, number]; }) });
    }
    return ut;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [markers, mapCenter]);
  // Nyckeln räknas vid varje fix men sidan väcks bara när urvalet av linjer nära maskinen ändras (en sträng: Object.is).
  const linjerNaraNyckel = useGpsAvledd(gps, () => linjerNaraNyckelUr(linjeLatLon, korvyActive ? (gps.pos() as any) : null, redigeraGransIdn));   // gränserna som redigeras ritas inte här: samma urval som källan

  // 1) Synka linjer → MapLibre lines-source
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    try {
      const src = map.getSource('lines-source') as any;
      if (!src) return;
      if (objektSaknarPosition) { src.setData({ type: 'FeatureCollection', features: [] }); (map.getSource('backvag-source') as any)?.setData({ type: 'FeatureCollection', features: [] }); return; } // inget origo → rita inte på fel plats
      const features: any[] = [];
      const backvagFeatures: any[] = [];
      const naraLinjer = new Set(linjerNaraNyckel ? linjerNaraNyckel.split('|') : []);
      const korStatus = statusPerVag(korVagar);
      markers
        .filter((m: any) => m.isLine && m.path && m.path.length > 1 && !redigeraGransIdn.includes(String(m.id)))   // dölj gränserna som redigeras (ritas som preview i st.)
        .forEach((m: any) => {
        const coords = m.path.map((p: any) => {
          const ll = svgToLatLon(p.x, p.y);
          return [ll.lon, ll.lat];
        });
        // KÖRVY: en linje räknas som "nearby" om någon punkt i pathen är ≤200m från användaren (linjerNaraNyckel)
        const nearby = naraLinjer.has(String(m.id));
        features.push({
          type: 'Feature',
          properties: { lineType: m.lineType, id: m.id, nearby, ...(m.lineType === 'mainRoad' && m.farg ? { farg: m.farg } : {}), ...(m.lineType === 'mainRoad' && vagSpokeFarg.has(String(m.id)) ? { farg: vagSpokeFarg.get(String(m.id)) } : {}), ...(arVagTyp(m.lineType) ? korEgenskap(korvyActive || korStatus.get(String(m.id)) === 'klar' ? korStatus.get(String(m.id)) : undefined) : {}) },
          geometry: { type: 'LineString', coordinates: coords },
        });
        // Backväg: dubbla tvärstreck i hinderänden (egen källa, vägens linje rörs inte).
        const bvf = backvagFeature(m, coords as [number, number][]);
        if (bvf) backvagFeatures.push(bvf);
        // RISA-delsträcka på basväg → egen blå feature (isRisa) ovanpå vägen. Ingen lineType → matchar
        // inte de vanliga väglagren, bara det blå risa-lagret.
        if (m.lineType === 'mainRoad' && m.risaPath && m.risaPath.length >= 2) {
          const rc = m.risaPath.map((p: any) => { const ll = svgToLatLon(p.x, p.y); return [ll.lon, ll.lat]; });
          features.push({
            type: 'Feature',
            properties: { isRisa: true, id: m.id },
            geometry: { type: 'LineString', coordinates: rc },
          });
        }
      });
      src.setData({ type: 'FeatureCollection', features });
      (map.getSource('backvag-source') as any)?.setData({ type: 'FeatureCollection', features: backvagFeatures });
    } catch (e) { /* source not ready */ }
  }, [markers, mapLibreReady, mapCenter, visibleLines, korvyActive, linjerNaraNyckel, objektSaknarPosition, redigeraGransIdn, korVagar, vagSpokeFarg]);
}

export function useBasvagNumrering(p: {
  markers: any[],
  markersLoaded: boolean,
  valtObjekt: any,
  setMarkers: (f: (prev: any[]) => any[]) => void,
  saveMarkerToDb: (m: any) => void;
}) {
  const { markers, markersLoaded, valtObjekt, setMarkers, saveMarkerToDb } = p;
  // 1b) Basväg-NUMRERING: varje mainRoad utan `nummer` får ett stabilt löpnummer i skapelseordning
  // (via id). Backfill av de befintliga + nytt när en basväg ritas. Numret sparas på markören (JSONB)
  // → ingen migration. Redan numrerade rörs ALDRIG → "Basväg 2" förblir samma väg. Deterministiskt
  // (maxNumrerat + id-rang) → idempotent även om en refetch skulle råka läsa tillbaka onumrerat.
  useEffect(() => {
    if (!markersLoaded || !valtObjekt?.id) return;
    const mainRoads = markers.filter((m: any) => m.isLine && m.lineType === 'mainRoad');
    const onumrerade = mainRoads.filter((m: any) => typeof m.nummer !== 'number');
    if (onumrerade.length === 0) return;
    const maxN = mainRoads.reduce((mx: number, m: any) => typeof m.nummer === 'number' ? Math.max(mx, m.nummer) : mx, 0);
    const ordning = [...onumrerade].sort((a: any, b: any) => Number(a.id) - Number(b.id));
    const nya = new Map<string, number>();
    ordning.forEach((m: any, i: number) => nya.set(String(m.id), maxN + i + 1));
    setMarkers((prev: any[]) => prev.map((m: any) => {
      const n = nya.get(String(m.id));
      return (n != null && typeof m.nummer !== 'number') ? { ...m, nummer: n } : m;
    }));
    ordning.forEach((m: any) => saveMarkerToDb({ ...m, nummer: nya.get(String(m.id))! }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [markers, markersLoaded, valtObjekt?.id]);
}

export function useZonGransSynk(p: {
  mapInstanceRef: Ref,
  mapLibreReady: boolean,
  markers: any[],
  mapCenter: { lat: number; lng: number },
  visibleZones: Record<string, boolean>,
  objektSaknarPosition: boolean,
  objektNumrering: any,
  redigeraGransIdn: string[],
  svgToLatLon: (x: number, y: number) => { lat: number; lon: number },
  zoneTypes: Array<{ id: string; color?: string }>,
  gallringFarg: (tradslag?: string | null) => string,
  gallringKantFarg: (tradslag?: string | null) => string,
  traktdelDelar: any[],
  justeradeTraktdelar: Set<string>;
}) {
  const { mapInstanceRef, mapLibreReady, markers, mapCenter, visibleZones, objektSaknarPosition, objektNumrering, redigeraGransIdn, svgToLatLon, zoneTypes, gallringFarg, gallringKantFarg, traktdelDelar, justeradeTraktdelar } = p;
  // 2) Synka zoner → MapLibre zones-source
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    try {
      const src = map.getSource('zones-source') as any;
      if (!src) return;
      if (objektSaknarPosition) { src.setData({ type: 'FeatureCollection', features: [] }); (map.getSource('zones-etikett-source') as any)?.setData({ type: 'FeatureCollection', features: [] }); return; } // inget origo → rita inte på fel plats
      const features: any[] = [];
      markers
        .filter((m: any) => m.isZone && m.path && m.path.length > 2)
        .forEach((m: any) => {
        const coords = m.path.map((p: any) => {
          const ll = svgToLatLon(p.x, p.y);
          return [ll.lon, ll.lat];
        });
        // Stäng polygon (om inte redan stängd)
        if (coords.length > 0) {
          const f = coords[0]; const l = coords[coords.length - 1];
          if (f[0] !== l[0] || f[1] !== l[1]) coords.push(coords[0]);
        }
        const zt = zoneTypes.find(z => z.id === m.zoneType);
        // Gallring färgas av trädslaget (tall/gran/löv), övriga zoner av sin zoneType-färg.
        // Gallring: trädslagets identitetsfärg (löv = VIT #f0f0f0 som överallt); övriga zoner sin zoneType-färg.
        const farg = m.zoneType === 'gallring' ? gallringFarg(m.tradslag) : (zt?.color || '#3b82f6');
        features.push({
          type: 'Feature',
          properties: {
            zoneType: m.zoneType, id: m.id, color: farg,
            // Ytans nummer i objektets serie (tom = visas utan nummer). Etiketten blir "HÄNSYN 9".
            nr: (objektNumrering.visaZonNummer && objektNumrering.zonNr.get(String(m.id))) || '',
            // Gallring: heldragen kant i mörk trädslagsnyans (edgeColor); löv får BRED ram (tradslag='lov')
            // som bär den vita ytan. Övriga zoner saknar dessa → kanten tar 'color', normal bredd.
            ...(m.zoneType === 'gallring' ? { edgeColor: gallringKantFarg(m.tradslag), tradslag: m.tradslag || '' } : {}),
          },
          geometry: { type: 'Polygon', coordinates: [coords] },
        });
      });
      src.setData({ type: 'FeatureCollection', features });
      (map.getSource('zones-etikett-source') as any)?.setData(zonEtikettPunkter(features));
    } catch (e) { /* source not ready */ }
  }, [markers, mapLibreReady, mapCenter, visibleZones, objektSaknarPosition, objektNumrering]);

  // 2a) Egna områden / traktgränser → grans-source (polygon per boundary-markör = osynlig TAPPYTA). Snitseln
  // ritas av line-boundary-*; siffran ligger på yta-nr-source (nedan). Här bara ytan så hela området är tappbart.
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    try {
      const src = map.getSource('grans-source') as any;
      if (!src) return;
      if (objektSaknarPosition) { src.setData({ type: 'FeatureCollection', features: [] }); return; }
      const features: any[] = [];
      markers
        .filter((m: any) => m.isLine && m.lineType === 'boundary' && m.path && m.path.length > 2 && !redigeraGransIdn.includes(String(m.id)))   // dölj tappytan för gränserna som redigeras
        .forEach((m: any) => {
          const coords = m.path.map((p: any) => { const ll = svgToLatLon(p.x, p.y); return [ll.lon, ll.lat]; });
          const f = coords[0], l = coords[coords.length - 1];
          if (f[0] !== l[0] || f[1] !== l[1]) coords.push(coords[0]);   // slut ringen
          features.push({ type: 'Feature', properties: { id: m.id }, geometry: { type: 'Polygon', coordinates: [coords] } });
        });
      src.setData({ type: 'FeatureCollection', features });
    } catch (e) { /* source not ready */ }
  }, [markers, mapLibreReady, mapCenter, objektSaknarPosition, redigeraGransIdn]);

  // 2a-nr) EN siffra per yta på yta-nr-source: bit-centroider (traktdel-delar, ej justerade) + boundary-centroider.
  // Punktkälla → aldrig dubblerad vid inzoomning. Tom siffra = ensam-yta-regeln (visa*Nummer=false) → hoppas över.
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    try {
      const src = map.getSource('yta-nr-source') as any;
      if (!src) return;
      if (objektSaknarPosition) { src.setData({ type: 'FeatureCollection', features: [] }); return; }
      const features: any[] = [];
      // Bitar (Vidas L_TRAKTDEL-delar) — hoppa justerade (deras nummer bärs av boundary-kopian).
      if (objektNumrering.visaBitNummer) {
        for (const d of traktdelDelar) {
          if (justeradeTraktdelar.has(d.partKey)) continue;
          const nr = objektNumrering.bitNr.get(d.partKey);
          if (nr == null) continue;
          const c = ringCentroid(d.ringLngLat);
          // slag/partKey → yta-nr-hit-handlern vet vilket ytkort numret ska öppna.
          features.push({ type: 'Feature', properties: { nr: String(nr), slag: 'traktdel', partKey: d.partKey }, geometry: { type: 'Point', coordinates: [c.lng, c.lat] } });
        }
      }
      // Egna gränser / traktgränser (boundary-markörer).
      if (objektNumrering.visaGransNummer) {
        for (const m of markers as any[]) {
          if (!(m.isLine && m.lineType === 'boundary' && m.path && m.path.length > 1)) continue;
          if (redigeraGransIdn.includes(String(m.id))) continue;   // dölj siffran för gränserna som redigeras
          const nr = objektNumrering.gransNr.get(String(m.id));
          if (nr == null) continue;
          let sx = 0, sy = 0;
          for (const p of m.path) { sx += p.x; sy += p.y; }
          const c = svgToLatLon(sx / m.path.length, sy / m.path.length);
          features.push({ type: 'Feature', properties: { nr: String(nr), slag: 'boundary', mid: String(m.id) }, geometry: { type: 'Point', coordinates: [c.lon, c.lat] } });
        }
      }
      src.setData({ type: 'FeatureCollection', features });
    } catch (e) { /* source not ready */ }
  }, [markers, traktdelDelar, justeradeTraktdelar, mapLibreReady, mapCenter, objektSaknarPosition, objektNumrering, redigeraGransIdn]);
}

export function useMarkorSynk(p: {
  mapInstanceRef: Ref,
  mapLibreReady: boolean,
  markers: any[],
  mapCenter: { lat: number; lng: number },
  korvyActive: boolean,
  overlays: Record<string, any>,
  objektSaknarPosition: boolean,
  svgToLatLon: (x: number, y: number) => { lat: number; lon: number },
  gps: GpsLive,
  vagSpokeSymboler: Set<string>,
  viktigtNycklar: Set<string>,
  kommentarNycklar: Set<string>,
  kommentarNycklarText: string,
  viktigtNycklarText: string,
  klaraSymboler: Set<string>,
  dampaPa: boolean;
}) {
  const { mapInstanceRef, mapLibreReady, markers, mapCenter, korvyActive, overlays, objektSaknarPosition, svgToLatLon, gps, vagSpokeSymboler, viktigtNycklar, kommentarNycklar, kommentarNycklarText, viktigtNycklarText, klaraSymboler, dampaPa } = p;
  const syncMarkersToMapLibre = () => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    try {
      const src = map.getSource('markers-source') as any;
      if (!src) return;
      if (objektSaknarPosition) { src.setData({ type: 'FeatureCollection', features: [] }); return; } // inget origo → rita inte symboler på fel plats (fällningsradien vore blind)
      // Vad som ritas bestäms av lib/karta/markorLager (golden-testat); sidan äger bara kartan, effekten och tillståndet.
      const features = byggMarkorFeatures({
        markers, korvyActive, overlays, korvyPos: korvyActive ? gps.pos() : null, svgToLatLon,
        vagSpokeSymboler, viktigtNycklar, kommentarNycklar, klaraSymboler, dampaPa,
      });
      src.setData({ type: 'FeatureCollection', features });
    } catch (e) {
      console.error('[Proximity] syncMarkersToMapLibre ERROR:', e);
    }
  };

  // Synka vid dataändringar och proximity-tick
  useGpsEffekt(gps, mt('syncMarkers', syncMarkersToMapLibre), [markers, mapLibreReady, mapCenter, korvyActive, vagSpokeSymboler, overlays[PRICK_LAGER_ID], kommentarNycklarText, viktigtNycklarText, klaraSymboler, dampaPa]); // eslint-disable-line react-hooks/exhaustive-deps
}

export function usePilSynk(p: {
  mapInstanceRef: Ref,
  mapLibreReady: boolean,
  markers: any[],
  mapCenter: { lat: number; lng: number },
  visibleLayers: Record<string, boolean>,
  objektSaknarPosition: boolean,
  svgToLatLon: (x: number, y: number) => { lat: number; lon: number };
}) {
  const { mapInstanceRef, mapLibreReady, markers, mapCenter, visibleLayers, objektSaknarPosition, svgToLatLon } = p;
  // Synka pilar → arrows-source (geo-låst MapLibre-layer). x/y → lng/lat via svgToLatLon (samma
  // konvertering som symboler, origo-fix-medveten). Riktningen bärs av m.rotation → icon-rotate.
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    const src = map.getSource('arrows-source') as any;
    if (!src) return;
    if (objektSaknarPosition) { src.setData({ type: 'FeatureCollection', features: [] }); return; } // inget origo → rita inte pilar på fel plats
    const arrows = visibleLayers.arrows ? markers.filter((m: any) => m.isArrow && !arFallTrad(m) && !arKorUpp(m)) : [];   // trädet och kör upp-pilen har egna källor (nedan)
    const features = arrows.map((m: any) => {
      // Dual-format: geo-sparad pil (nya) → använd lng/lat direkt; gammal pil → konvertera x/y via
      // svgToLatLon (samma origo-metod som symboler; returnerar {lat, LON}). Ingen pil försvinner.
      const ll = (m.lng != null && m.lat != null) ? { lon: m.lng, lat: m.lat } : svgToLatLon(m.x, m.y);
      const vinkel = m.angle ?? m.rotation ?? 0; // nya sparar 'angle', gamla har 'rotation'
      return {
        type: 'Feature' as const,
        properties: { arrowType: m.arrowType || 'drivedirection', rotation: vinkel, opacity: 1, id: m.id },
        geometry: { type: 'Point' as const, coordinates: [ll.lon, ll.lat] },
      };
    });
    src.setData({ type: 'FeatureCollection', features });
  }, [markers, mapLibreReady, mapCenter, visibleLayers.arrows, objektSaknarPosition]); // eslint-disable-line react-hooks/exhaustive-deps
}

export function useTradKorUppSynk(p: {
  mapInstanceRef: Ref,
  mapLibreReady: boolean,
  markers: any[],
  mapCenter: { lat: number; lng: number },
  visibleLayers: Record<string, boolean>,
  objektSaknarPosition: boolean,
  korvyActive: boolean,
  skotarKorvy: boolean,
  svgToLatLon: (x: number, y: number) => { lat: number; lon: number },
  gps: GpsLive,
  tradForslag: TradForslag | null,
  markerMenuOpen: any,
  korUppPilarRef: Ref,
  tradRitadeRef: Ref;
}) {
  const { mapInstanceRef, mapLibreReady, markers, mapCenter, visibleLayers, objektSaknarPosition, korvyActive, skotarKorvy, svgToLatLon, gps, tradForslag, markerMenuOpen, korUppPilarRef, tradRitadeRef } = p;
  useGpsEffekt(gps, () => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    const tsrc = map.getSource(TRAD_KALLA) as any;
    const ksrc = map.getSource(KORUPP_KALLA) as any;
    if (!tsrc || !ksrc) return;
    const tom = { type: 'FeatureCollection', features: [] };
    if (objektSaknarPosition || !visibleLayers.arrows) { tsrc.setData(tom); ksrc.setData(tom); korUppPilarRef.current = []; return; }
    const lage = !korvyActive ? 'planering' : skotarKorvy ? 'skotare' : 'skordare';
    const pos = gps.pos();
    const trad = (markers as any[]).filter(arFallTrad).map((m) => tradPosUr(m, svgToLatLon)).filter((t): t is TradPos => !!t);
    const synliga = synligaTrad(trad, lage, pos);
    const ritade = tradData(synliga, { valdId: lage === 'planering' && markerMenuOpen != null ? String(markerMenuOpen) : null });   // den vita ringen: bara trädet vars kort är öppet
    const spoken = tradForslag ? tradData(tradForslag.trad.map((t) => ({ id: `forslag:${t.id}`, stubbe: { lat: t.lat, lon: t.lng }, vinkel: t.angle })), { forslag: true }) : null;
    const tradFeatures = spoken ? [...ritade.features, ...spoken.features] : ritade.features;
    tradRitadeRef.current = tradFeatures;
    tsrc.setData({ type: 'FeatureCollection', features: tradFeatures });
    const pilar = (markers as any[]).filter(arKorUpp).map(korUppUr).filter((k): k is KorUppPos => !!k);
    korUppPilarRef.current = pilar;
    ksrc.setData(korUppData(pilar, lage === 'planering' ? null : pos));
  }, [markers, mapLibreReady, mapCenter, visibleLayers.arrows, objektSaknarPosition, korvyActive, skotarKorvy, tradForslag, markerMenuOpen]); // eslint-disable-line react-hooks/exhaustive-deps
}
