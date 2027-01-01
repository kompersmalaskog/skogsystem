'use client';

// Kartans bas: kartans läge, bakgrundskartan, överlägg och reglage, MapLibre-tillstånd och Vidas geometri-tillstånd
// (flyttat ordagrant ur components/planering/PlannerKarna.tsx, steg 4N-1 del 1 — bara flytt).
// Samlar det som BÅDE planeringsvyn och maskinvyn behöver och som ligger först i sidan: state, refar och memos för kartan, plus
// (1) brandriskens SMHI-läsning och (2) de tre effekterna i useKartBasSynk (kamerasynk, byte av bakgrund, Vidas kartbild).
// Hooken anropas på samma plats som blocket stod; useKartBasSynk-effekterna flyttade hit från senare i sidan (se PR-texten för beviset).
import { useEffect, useMemo, useRef, useState } from 'react';
import { useKartlager } from './useKartlager';
import { useKartReglage } from './useKartReglage';
import { useMapLayers } from './useMapLayers';
import { useKartBasSynk } from './useKartBasSynk';
import { byggRagang, type RagangModell } from '../fastighetsgrans';
import { vidaEtikettPunkter } from '../ytaEtikett';
import type { TraktKategori } from '../traktGeometri';
import { byggKartaStil } from '../karta/kartaStil';

export function useKartBas(p: { valtObjekt: any }) {
  const { valtObjekt } = p;
  // === KARTA ===
  const [mapCenter, setMapCenter] = useState({ lat: 57.1052, lng: 14.8261 }); // Stenshult ungefär
  const [mapZoom, setMapZoom] = useState(16);
  const [showMap, setShowMap] = useState(true);
  // Bakgrundskartan: standard FLYGFOTO för alla. Valet sparas på ANVÄNDAREN (medarbetare.kartlager) med en lokal kopia på enheten för när nätet saknas
  // (lib/kartlager.ts, lib/hooks/useKartlager.ts) och gäller överallt där den här kartan visas — planeringsvyn, körvyn, skotarläget, maskinläget.
  // (Förut 'lantmateriet' = Karta som standard, och körvyn hade en egen växel Karta/Topokarta som inte sparades.)
  const [mapType, setMapType] = useKartlager();
  // Reglagen i + › Lager (Kartan tydligare): bakgrundens Dämpad ↔ Skarp per bakgrund och varje överläggs Kartan syns ↔ Bara lagret. Sparas per enhet (lib/kartReglage).
  const kartReglage = useKartReglage();

  // Overlay-lager — persistas i localStorage via useMapLayers
  const [overlays, setOverlays] = useMapLayers();
  const [lagerTick, setLagerTick] = useState(0);   // höjs när körvyns whitelist har kört — lagereffekterna lägger då tillbaka förarens val

  // wmsLayerGroups + wmsLayers importeras nu från lib/mapLayers.ts

  // SMHI Brandrisk (API-baserad, inte WMS)
  const [brandriskData, setBrandriskData] = useState<{fwiindex: number, grassfire: number, fwi: number, date: string} | null>(null);
  useEffect(() => {
    if (!overlays.brandrisk) { setBrandriskData(null); return; }
    const lng = mapCenter.lng.toFixed(1);
    const lat = mapCenter.lat.toFixed(1);
    fetch(`https://opendata-download-metfcst.smhi.se/api/category/fwif1g/version/1/daily/geotype/point/lon/${lng}/lat/${lat}/data.json`)
      .then(r => r.json())
      .then(data => {
        const today = data.timeSeries?.[0];
        if (today) {
          const fwiindex = today.parameters.find((p: any) => p.name === 'fwiindex')?.values[0] ?? -1;
          const grassfire = today.parameters.find((p: any) => p.name === 'grassfire')?.values[0] ?? -1;
          const fwi = today.parameters.find((p: any) => p.name === 'fwi')?.values[0] ?? 0;
          setBrandriskData({ fwiindex, grassfire, fwi, date: today.validTime });
        }
      })
      .catch(() => setBrandriskData(null));
  }, [overlays.brandrisk, mapCenter.lat, mapCenter.lng]);

  // === MapLibre state ===
  const [mapLibreReady, setMapLibreReady] = useState(false);
  const [geoTyper, setGeoTyper] = useState<Set<string>>(new Set()); // vilka _typ trakt-geometrin har → datadrivna lagerknappar
  // Vilka referenskategorier (traktdel/nyckelbiotop/lämning) geometrin har. Klassas på _lager via
  // lib/traktGeometri (importen sätter _typ='okänt' för referenslagren, så geoTyper räcker inte). Driver
  // de nya lagerknapparna (nyckelbiotop/lämning). Traktdelar har ingen knapp — de är alltid tända.
  const [geoKategorier, setGeoKategorier] = useState<Set<TraktKategori>>(new Set());
  const [traktGeo, setTraktGeo] = useState<any>(null); // hela FeatureCollection för valt objekt → snabbpanelen räknar faror/hänsyn/basväg ur den
  // FASTIGHETSGRÄNS (rågång) ur Vidas SV_FASTIGHET: linjer i full/svag styrka, vilka fastigheter trakten överlappar (övriga tonas ned), beteckningar (lib/fastighetsgrans). null = Vida har inte levererat fastighetsytor.
  const ragang = useMemo(() => byggRagang(traktGeo), [traktGeo]);
  const ragangRef = useRef<RagangModell | null>(null);
  ragangRef.current = ragang;
  // EN etikettpunkt per Vida-yta (hänsyn, nyckelbiotop, fornlämning) — aldrig dubbel eller avklippt (lib/ytaEtikett).
  const vidaEtiketter = useMemo(() => vidaEtikettPunkter(traktGeo), [traktGeo]);

  // MapLibre map style config (stable constant)
  const mapStyleConfig = useRef(byggKartaStil(mapType));

  // MapLibre
  const mapInstanceRef = useRef<any>(null);

  // === Kartans bas: kamerasynk, byte av bakgrundskarta, Vidas kartbild → lib/hooks/useKartBasSynk (steg 4F-1) ===
  const { kartMoveRenderRef } = useKartBasSynk({ mapInstanceRef, mapLibreReady, mapType, valtObjekt, overlays });

  return {
    mapCenter, setMapCenter, mapZoom, setMapZoom, showMap, setShowMap,
    mapType, setMapType, kartReglage, overlays, setOverlays, lagerTick, setLagerTick,
    brandriskData, mapLibreReady, setMapLibreReady, geoTyper, setGeoTyper, geoKategorier, setGeoKategorier, traktGeo, setTraktGeo,
    ragang, ragangRef, vidaEtiketter, mapStyleConfig, mapInstanceRef, kartMoveRenderRef,
  };
}
