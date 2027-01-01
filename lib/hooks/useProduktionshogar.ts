'use client';

// Produktionshögar: klick/multi-select, GROT-popup, pulsringar, hämtning + klustring av detalj_stam (hogar-source / grot-source), uttag-realtime (skotning_uttag),
// "Kvar att köra" och "Ångra senaste uttag" (flyttat ordagrant ur components/planering/PlannerKarna.tsx, steg 4F-3 — bara flytt). Den första effekten bär också symbol-/pil-klicken
// (markers-hit, arrows-hit, fällträd, kör upp) eftersom de registreras i SAMMA effekt som högklicken — klickordningen på kartan får inte ändras. Effekterna ligger
// i samma ordning som i sidan. Tillstånden (valdHog, selectedHogarIdx, sistaUttag, skotningReload, hogarReload …) och refarna ägs fortfarande av sidan (andra delar läser
// dem) och skickas in; hooken returnerar `angraSenasteUttag`.
import { useEffect, useRef } from 'react';
import { GROT_FARG, HOG_TRADSLAG_FARG, KARTA_BLANDAT, hogTradslagFarger, sortimentFarg } from '../../lib/tradslag';
import { KORUPP_TRAFF_LAGER } from '../../lib/korUpp';
import { TRAD_LAGER } from '../../lib/fallTrad';
import { arPrick } from '../../lib/miljokrav';
import { draAvUttagFranHogar } from '@/lib/skotat';
import { hamtaAltNummer, hogarObjektIds, nyckelHorTillObjekt } from '../../lib/objektNummer';
import { harFoto } from '@/lib/markeringFoto';
import { klustraStammar } from '../../lib/produktionshogar';
import { narmasteTraff } from '../../lib/klickNara';
import { optiLokalDag } from '@/lib/optiTid';
import { ritaHogTarta } from '../../lib/karta/hogTarta';
import { supabase } from '@/lib/supabase';
import { vinnandeKategoriForKarta } from '../../lib/karta/klickKarta';

type Ref = { current: any };

export function useProduktionshogar(p: {
  mapInstanceRef: Ref; mapLibreReady: boolean; valtObjekt: any; overlays: Record<string, any>; hogarPa: boolean;
  hogarReload: number; setHogarReload: (f: (prev: number) => number) => void; setHogarVersion: (f: (v: number) => number) => void;
  skotningReload: number; setSkotningReload: (f: (prev: number) => number) => void;
  selectedHogarIdx: Set<number>; setSelectedHogarIdx: (v: Set<number> | ((prev: Set<number>) => Set<number>)) => void;
  valdHog: any; setValdHog: (v: any) => void; sistaUttag: any; setSistaUttag: (v: any) => void; setKvarData: (v: any) => void;
  setMultiSelectMode: (v: boolean) => void; setMultiSelectPanel: (v: boolean) => void; setMultiSelectSparat: (v: boolean) => void; setMultiSelectChecked: (v: any) => void;
  setPrickValt: (v: any) => void; setMarkerMenuOpen: (v: any) => void; setSelectedOversiktItem: (v: any) => void; setSelectedOversiktVag: (v: any) => void;
  hogarFeaturesRef: Ref; grotFeaturesRef: Ref; generatePieIconRef: Ref; pulseFrameRef: Ref; featureClickedRef: Ref; hogKortRef: Ref; markersRef: { current: any[] };
  korvyActiveRef: Ref; skotningDrawingRef: Ref; omradeRitningRef: Ref; hornEditActiveRef: Ref; korvyFigurAktivRef: Ref; selectedSymbolRef: Ref; plusRadOppenRef: Ref; stickvagOversiktRef: Ref;
  visaBesked: (s: string) => void;
}) {
  const {
    mapInstanceRef, mapLibreReady, valtObjekt, overlays, hogarPa, hogarReload, setHogarReload, setHogarVersion, skotningReload, setSkotningReload, selectedHogarIdx, setSelectedHogarIdx,
    valdHog, setValdHog, sistaUttag, setSistaUttag, setKvarData, setMultiSelectMode, setMultiSelectPanel, setMultiSelectSparat, setMultiSelectChecked, setPrickValt, setMarkerMenuOpen,
    setSelectedOversiktItem, setSelectedOversiktVag, hogarFeaturesRef, grotFeaturesRef, generatePieIconRef, pulseFrameRef, featureClickedRef, hogKortRef, markersRef,
    korvyActiveRef, skotningDrawingRef, omradeRitningRef, hornEditActiveRef, korvyFigurAktivRef, selectedSymbolRef, plusRadOppenRef, stickvagOversiktRef, visaBesked,
  } = p;
  // === Produktionshögar: Klick → multi-select (varje tryck) ===
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;

    // Hitta feature-index i hogarFeaturesRef baserat på koordinater
    const findFeatureIdx = (coords: [number, number]): number => {
      const features = hogarFeaturesRef.current;
      for (let i = 0; i < features.length; i++) {
        const [fLng, fLat] = features[i].geometry.coordinates;
        if (Math.abs(fLng - coords[0]) < 0.0001 && Math.abs(fLat - coords[1]) < 0.0001) return i;
      }
      return -1;
    };

    // Uppdatera selected-högar visual source
    const updateSelectedSource = (selected: Set<number>) => {
      const features = hogarFeaturesRef.current;
      const selFeatures = Array.from(selected)
        .filter(i => i >= 0 && i < features.length)
        .map(i => ({
          type: 'Feature' as const,
          geometry: features[i].geometry,
          properties: { idx: i },
        }));
      try {
        const src = map.getSource('hogar-selected-source') as any;
        if (src) src.setData({ type: 'FeatureCollection', features: selFeatures });
      } catch { /* */ }
    };

    const handleHogarClick = (e: any) => {
      if (skotningDrawingRef.current || omradeRitningRef.current || hornEditActiveRef.current || korvyFigurAktivRef.current || selectedSymbolRef.current || plusRadOppenRef.current) return; // urvalsritning: tryck = hörn, ej multi-select (hög-tryck-valet gäller UTANFÖR ritning)
      if (vinnandeKategoriForKarta(map, e.point) !== 'punkt') return;   // ytnummer/larm högre → avstå
      if (!e.features?.length) return;
      e.originalEvent?.stopPropagation();
      featureClickedRef.current = true;
      const coords = e.features[0].geometry.coordinates.slice() as [number, number];
      if (hogKortRef.current(coords)) return;   // prickläget: kortet Tagen / Ligger kvar i stället för urvalet
      const idx = findFeatureIdx(coords);
      if (idx < 0) return;

      // Stäng singel-panel om öppen
      setValdHog(null);

      // Alltid multi-select: toggle hög
      setSelectedHogarIdx(prev => {
        const next = new Set(prev);
        if (next.has(idx)) next.delete(idx); else next.add(idx);
        updateSelectedSource(next);
        if (next.size === 0) {
          setMultiSelectPanel(false);
          setMultiSelectMode(false);
        } else {
          setMultiSelectMode(true);
          setMultiSelectPanel(true);
          setMultiSelectSparat(false);
          setMultiSelectChecked({});
        }
        return next;
      });
      if (navigator.vibrate) navigator.vibrate(30);
    };

    const handleEnter = () => { map.getCanvas().style.cursor = 'pointer'; };
    const handleLeave = () => { map.getCanvas().style.cursor = ''; };

    // Kluster-klick → zooma in
    const handleClusterClick = (e: any) => {
      if (skotningDrawingRef.current || omradeRitningRef.current || hornEditActiveRef.current || korvyFigurAktivRef.current || selectedSymbolRef.current || plusRadOppenRef.current) return; // urvalsritning: tryck = hörn, ingen kluster-zoom
      if (vinnandeKategoriForKarta(map, e.point) !== 'punkt') return;   // ytnummer/larm högre → avstå
      featureClickedRef.current = true;
      const features = map.queryRenderedFeatures(e.point, { layers: ['hogar-cluster'] });
      if (!features.length) return;
      const clusterId = features[0].properties.cluster_id;
      const src = map.getSource('hogar-source') as any;
      if (src && src.getClusterExpansionZoom) {
        src.getClusterExpansionZoom(clusterId, (err: any, zoom: number) => {
          if (err) return;
          map.easeTo({ center: (features[0].geometry as any).coordinates, zoom: Math.min(zoom + 1, 20), duration: 500 });
        });
      }
    };

    // Stäng panel vid klick på tom kartyta
    const handleMapClick = (e: any) => {
      if (hornEditActiveRef.current) return;   // corner-drag: tryck styr hörnen, aldrig avmarkering/kort
      // Om en feature-handler redan hanterat klicket, skippa
      if (featureClickedRef.current) {
        featureClickedRef.current = false;
        return;
      }
      const layers = ['hogar-hit', 'hogar-circle', 'hogar-cluster', 'grot-circle'];
      const hit = map.queryRenderedFeatures(e.point, { layers: layers.filter(l => map.getLayer(l)) });
      if (hit.length === 0) {
        setMultiSelectMode(false);
        setSelectedHogarIdx(new Set());
        setMultiSelectPanel(false);
        updateSelectedSource(new Set());
        setValdHog(null);
      }
    };

    // Symbol/pil-TAP → öppna kortet (drag borttaget). Läs id ur feature-props, hitta markören i
    // markersRef och öppna dess kort. I stickväg-översikt: välj för översikt istället (som förr).
    const handleMarkerFeatureClick = (e: any) => {
      if (skotningDrawingRef.current || omradeRitningRef.current || hornEditActiveRef.current || korvyFigurAktivRef.current || selectedSymbolRef.current || plusRadOppenRef.current) return; // urvalsritning: tryck = hörn, aldrig symbol-/pil-kort
      if (selectedSymbolRef.current || korvyFigurAktivRef.current || plusRadOppenRef.current) return;   // placerar en symbol / mäter / dockan är öppen: trycket är en PUNKT eller stänger dockan, inte ett kort
      if (vinnandeKategoriForKarta(map, e.point) !== 'symbol') return;   // bara larmet är högre (lib/klickPrioritet)
      featureClickedRef.current = true;
      // Ligger flera träffytor över varandra (tätt liggande symboler) vinner den NÄRMASTE, inte den som ritats sist (lib/klickNara).
      const narmast = narmasteTraff<any>(e.features ?? [], { x: e.point.x, y: e.point.y }, (lng: number, lat: number) => map.project([lng, lat]));
      const rawId = narmast?.properties?.id;
      if (rawId == null) return;
      const m = markersRef.current.find(x => String(x.id) === String(rawId));
      if (!m) return;
      // Körvyn: högstubbe/evighetsträd är prickar → litet kort "vad det är + Ta bort" i st.f. det fulla markörkortet.
      // En prick med foto (planerarens) öppnar det fulla markörkortet, där fotot syns; utan foto det lilla kortet.
      if (korvyActiveRef.current && arPrick(m.type) && !harFoto(m)) { setPrickValt({ id: String(m.id), typ: String(m.type) }); return; }
      if (stickvagOversiktRef.current) {
        setSelectedOversiktItem(m);
        setSelectedOversiktVag(null);
      } else {
        setMarkerMenuOpen(m.id);
      }
    };

    map.on('click', 'hogar-hit', handleHogarClick);
    map.on('click', 'hogar-cluster', handleClusterClick);
    map.on('click', handleMapClick);
    map.on('mouseenter', 'hogar-hit', handleEnter);
    map.on('mouseleave', 'hogar-hit', handleLeave);
    map.on('mouseenter', 'hogar-cluster', handleEnter);
    map.on('mouseleave', 'hogar-cluster', handleLeave);
    // Symbol/pil-tap (drag borttaget — tap öppnar kort, nyp/pan går rakt till kartan)
    map.on('click', 'markers-hit', handleMarkerFeatureClick);
    map.on('click', 'arrows-hit', handleMarkerFeatureClick);
    map.on('click', TRAD_LAGER, handleMarkerFeatureClick);
    map.on('click', KORUPP_TRAFF_LAGER, handleMarkerFeatureClick);
    map.on('mouseenter', 'markers-hit', handleEnter);
    map.on('mouseleave', 'markers-hit', handleLeave);
    map.on('mouseenter', 'arrows-hit', handleEnter);
    map.on('mouseleave', 'arrows-hit', handleLeave);

    return () => {
      map.off('click', 'hogar-hit', handleHogarClick);
      map.off('click', 'hogar-cluster', handleClusterClick);
      map.off('click', handleMapClick);
      map.off('mouseenter', 'hogar-hit', handleEnter);
      map.off('mouseleave', 'hogar-hit', handleLeave);
      map.off('mouseenter', 'hogar-cluster', handleEnter);
      map.off('mouseleave', 'hogar-cluster', handleLeave);
      map.off('click', 'markers-hit', handleMarkerFeatureClick);
      map.off('click', 'arrows-hit', handleMarkerFeatureClick);
      map.off('click', TRAD_LAGER, handleMarkerFeatureClick);
      map.off('click', KORUPP_TRAFF_LAGER, handleMarkerFeatureClick);
      map.off('mouseenter', 'markers-hit', handleEnter);
      map.off('mouseleave', 'markers-hit', handleLeave);
      map.off('mouseenter', 'arrows-hit', handleEnter);
      map.off('mouseleave', 'arrows-hit', handleLeave);
    };
  }, [mapLibreReady]);

  // === GROT-högar: Klick-popup ===
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;

    const handleGrotClick = (e: any) => {
      if (skotningDrawingRef.current || omradeRitningRef.current || hornEditActiveRef.current || korvyFigurAktivRef.current || selectedSymbolRef.current || plusRadOppenRef.current) return; // urvalsritning: tryck = hörn, aldrig GROT-kort
      if (vinnandeKategoriForKarta(map, e.point) !== 'punkt') return;   // ytnummer/larm högre → avstå
      if (!e.features?.length) return;
      e.originalEvent?.stopPropagation();
      featureClickedRef.current = true;
      const p = e.features[0].properties;
      const coords = e.features[0].geometry.coordinates.slice() as [number, number];
      setValdHog({
        volym: parseFloat(p.volym) || 0,
        stammar: parseInt(p.stammar) || 0,
        datum: p.datum || '',
        tradslag: p.tradslag || '',
        sortimentVolym: { 'GROT': parseFloat(p.volym) || 0 },
        coords,
        isGrot: true,
      });
    };
    const handleEnterG = () => { map.getCanvas().style.cursor = 'pointer'; };
    const handleLeaveG = () => { map.getCanvas().style.cursor = ''; };

    map.on('click', 'grot-circle', handleGrotClick);
    map.on('mouseenter', 'grot-circle', handleEnterG);
    map.on('mouseleave', 'grot-circle', handleLeaveG);

    return () => {
      map.off('click', 'grot-circle', handleGrotClick);
      map.off('mouseenter', 'grot-circle', handleEnterG);
      map.off('mouseleave', 'grot-circle', handleLeaveG);
    };
  }, [mapLibreReady]);

  // === Pulsring på vald hög (singel) ===
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    const src = map.getSource('pulse-source') as any;
    if (!src) return;

    if (!valdHog) {
      src.setData({ type: 'FeatureCollection', features: [] });
      cancelAnimationFrame(pulseFrameRef.current);
      return;
    }

    src.setData({
      type: 'FeatureCollection',
      features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: valdHog.coords }, properties: {} }],
    });

    const animate = () => {
      if (!map.getLayer('hogar-pulse')) return;
      const t = (Date.now() % 1500) / 1500;
      const r = 16 + t * 28;
      const o = 0.7 - t * 0.7;
      try {
        map.setPaintProperty('hogar-pulse', 'circle-radius', r);
        map.setPaintProperty('hogar-pulse', 'circle-stroke-opacity', o);
      } catch { /* */ }
      pulseFrameRef.current = requestAnimationFrame(animate);
    };
    pulseFrameRef.current = requestAnimationFrame(animate);

    return () => { cancelAnimationFrame(pulseFrameRef.current); };
  }, [valdHog, mapLibreReady]);

  // === Pulsring på multi-select högar ===
  const multiPulseRef = useRef<number>(0);
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady || !map.getLayer('hogar-selected-ring')) return;

    if (selectedHogarIdx.size === 0) {
      cancelAnimationFrame(multiPulseRef.current);
      try {
        map.setPaintProperty('hogar-selected-ring', 'circle-stroke-opacity', 0.9);
        map.setPaintProperty('hogar-selected-ring', 'circle-radius', 22);
      } catch { /* */ }
      return;
    }

    const animate = () => {
      if (!map.getLayer('hogar-selected-ring')) return;
      const t = (Date.now() % 1200) / 1200;
      const pulse = 0.5 + 0.5 * Math.sin(t * Math.PI * 2); // 0→1→0
      const radius = 20 + pulse * 6;   // 20–26
      const opacity = 0.6 + pulse * 0.4; // 0.6–1.0
      try {
        map.setPaintProperty('hogar-selected-ring', 'circle-radius', radius);
        map.setPaintProperty('hogar-selected-ring', 'circle-stroke-opacity', opacity);
      } catch { /* */ }
      multiPulseRef.current = requestAnimationFrame(animate);
    };
    multiPulseRef.current = requestAnimationFrame(animate);

    return () => { cancelAnimationFrame(multiPulseRef.current); };
  }, [selectedHogarIdx, mapLibreReady]);

  // === Produktionshögar + GROT: Hämta och klustra HPR-stammar ===
  const hogarVisadForRef = useRef<string | null>(null);
  useEffect(() => {
    const map = mapInstanceRef.current;
    const anyActive = hogarPa || overlays.grothogar;
    if (!map || !mapLibreReady || !valtObjekt?.id || !anyActive) {
      // Rensa data om toggle av eller inget objekt
      hogarFeaturesRef.current = [];
      grotFeaturesRef.current = [];
      if (map && map.getSource('hogar-source')) {
        (map.getSource('hogar-source') as any).setData({ type: 'FeatureCollection', features: [] });
      }
      if (map && map.getSource('grot-source')) {
        (map.getSource('grot-source') as any).setData({ type: 'FeatureCollection', features: [] });
      }
      hogarVisadForRef.current = null;
      return;
    }
    // Byte av trakt: den gamla traktens högar tas bort DIREKT, inte först när den nya traktens stammar lästs.
    if (hogarVisadForRef.current !== valtObjekt.id) {
      hogarVisadForRef.current = valtObjekt.id;
      hogarFeaturesRef.current = [];
      grotFeaturesRef.current = [];
      (map.getSource('hogar-source') as any)?.setData({ type: 'FeatureCollection', features: [] });
      (map.getSource('grot-source') as any)?.setData({ type: 'FeatureCollection', features: [] });
    }

    const TRADSLAG_COLOR = HOG_TRADSLAG_FARG;
    const BLANDAT_COLOR = KARTA_BLANDAT;


    const generatePieIcon = ritaHogTarta;
    generatePieIconRef.current = generatePieIcon;

    const loadHogar = async () => {
      console.log('[HPR] Laddar stammar för objekt', valtObjekt.id);

      // Kartans produktionshögar läser detalj_stam (okapad) i st.f. hpr_stammar.
      // hpr_stammar/hpr_filer kapas per fil (Scorpion delar exporten i huvudfil ≤4000
      // stammar + _1-fil), och kartan läste bara EN fil → slutavverkningar >4000 stammar
      // visades ofullständigt. detalj_stam är UPSERTad över alla filer + MOM (okapad) och
      // bär nu total_volym/sortiment/bio_energy_adaption (migration 20260930_detalj_stam_
      // karthogar.sql). Filtrera på objekt_id = vo (samma numeriska nyckel som förr).
      const vo = String(valtObjekt.vo_nummer ?? '').trim();
      // Extra nummer (objekt_alt_nummer) bär skördarens maskinobjekt även för ett jobb utan Vida-nummer (P-VO, Starta jobb): utan dem och utan numerisk vo finns inget att läsa.
      const altNr = await hamtaAltNummer(supabase, valtObjekt.id);
      if (!/^\d+$/.test(vo) && altNr.length === 0) {
        console.log('[HOGAR] Ingen numerisk vo — inga stammar');
        (map.getSource('hogar-source') as any)?.setData({ type: 'FeatureCollection', features: [] });
        (map.getSource('grot-source') as any)?.setData({ type: 'FeatureCollection', features: [] });
        return;
      }

      // Trädslagsnamn per tradslag_id (detalj_stam har bara tradslag_id; färg/etikett
      // behöver namnet 'GRAN'/'TALL'/… som matchar TRADSLAG_COLOR).
      const tsNamn = new Map<string, string>();
      try {
        const { data: dts } = await supabase.from('dim_tradslag').select('tradslag_id, namn');
        for (const d of dts || []) tsNamn.set(d.tradslag_id, d.namn);
      } catch { /* */ }

      const hogar: any[] = [];
      const grotHogar: any[] = [];

      // Gemensam formattering — delas av klient-klustring och RPC-vägen, identisk med
      // tidigare hpr-väg (dominant trädslag → färg/etikett, dominant sortiment, pie-json,
      // GROT-hög med offset). Skjuter in i hogar/grotHogar ovan.
      const byggHog = (
        cLat: number, cLng: number, n: number, volym: number,
        tradslagCount: Record<string, number>, sortimentVolym: Record<string, number>,
        grotCount: number, datum: string,
      ) => {
        const sorted = Object.entries(tradslagCount).sort((a, b) => b[1] - a[1]);
        const dominant = sorted.length > 0 ? sorted[0][0] : 'OKÄNT';
        const dominantPct = sorted.length > 0 ? sorted[0][1] / n : 0;
        const tradslag = sorted.map(([k, v]) => `${k} ${Math.round(100 * v / n)}%`).join(', ');
        const color = dominantPct > 0.7 ? (TRADSLAG_COLOR[dominant] || BLANDAT_COLOR) : BLANDAT_COLOR;
        // Prickarnas färger (skotar-hogar-dots): ett trädslag = en färg, blandat = de två största halv–halv (lib/tradslag).
        const hogFarger = hogTradslagFarger(tradslagCount);
        const sortimentSorted = Object.entries(sortimentVolym).sort((a, b) => b[1] - a[1]);
        const sortiment = sortimentSorted.length > 0 ? sortimentSorted[0][0] : (dominant || 'Okänt');
        if (volym > 0.01) {
          const pieIdx = hogar.length;
          hogar.push({
            type: 'Feature' as const,
            geometry: { type: 'Point' as const, coordinates: [cLng, cLat] },
            properties: { volym: Math.round(volym * 100) / 100, tradslag, sortiment, stammar: n, datum, color, prickFarg: hogFarger.farg, prickFarg2: hogFarger.farg2, sortimentVolymJson: JSON.stringify(sortimentVolym), pieIcon: `pie-${pieIdx}` },
          });
          if (grotCount > 0) {
            grotHogar.push({
              type: 'Feature' as const,
              geometry: { type: 'Point' as const, coordinates: [cLng + 0.00008, cLat + 0.00008] }, // Liten offset så de inte överlappar helt
              properties: { volym: Math.round(volym * 100) / 100, tradslag, stammar: grotCount, datum, color: GROT_FARG },
            });
          }
        }
      };

      // Perf-gate: > 20 000 stammar → klustra SERVER-side (RPC hogar_for_objekt), annars
      // som idag i klienten. Inget nuvarande objekt når taket (störst ~12,5k), men det
      // skyddar mot att en framtida mega-slutavverkning laddar hundratusentals rader.
      const STAM_TAK = 20000;
      // Objektets extra nummer (objekt_alt_nummer): en HPR-fil vars ordernummer inte är objektets vo_nummer ligger under
      // sitt eget nummer i detalj_stam.objekt_id och hör ändå hit (lib/objektNummer). Utan extra nummer: bara vo, som förut.
      const hogarIds = hogarObjektIds(vo, altNr);

      const { count: stamAntal } = await supabase
        .from('detalj_stam').select('id', { count: 'exact', head: true })
        .in('objekt_id', hogarIds).not('latitude', 'is', null);

      if ((stamAntal ?? 0) > STAM_TAK) {
        console.log(`[HOGAR] vo=${vo}, ${stamAntal} stammar > ${STAM_TAK} → server-side RPC`);
        const celler: any[] = [];
        for (const rpcId of hogarIds) {
          const { data: rpcCeller, error: rpcErr } = await supabase.rpc('hogar_for_objekt', { p_objekt_id: rpcId });
          if (rpcErr) console.error('[HOGAR] RPC-fel:', rpcErr);
          celler.push(...(rpcCeller || []));
        }
        for (const c of celler) {
          const tj = (c.tradslag_json || {}) as Record<string, number>;
          const sj = (c.sortiment_json || {}) as Record<string, number>;
          byggHog(c.lat, c.lng, c.stammar || 0, Number(c.volym) || 0, tj, sj, c.grot_stammar || 0, c.datum ? String(c.datum).slice(0, 10) : '');
        }
      } else {
        // Klient-klustring — hämta detalj_stam i batchar (max 1000 per request)
        let allStammar: any[] = [];
        let offset = 0;
        while (true) {
          const { data, error } = await supabase
            .from('detalj_stam')
            .select('latitude, longitude, total_volym, tradslag_id, sortiment, bio_energy_adaption, tidpunkt, tid_ar_utc')
            .in('objekt_id', hogarIds)
            .not('latitude', 'is', null)
            .order('id')  // unik tiebreaker — .range() kräver total ordning
            .range(offset, offset + 999);
          if (error || !data || data.length === 0) break;
          allStammar = allStammar.concat(data);
          if (data.length < 1000) break;
          offset += 1000;
        }

        const dedupStammar = allStammar
          .filter(s => s.latitude && s.longitude)
          .map(s => ({
            lat: s.latitude as number,
            lng: s.longitude as number,
            total_volym: s.total_volym,
            tradslag: tsNamn.get(s.tradslag_id) || 'OKÄNT',
            sortiment: s.sortiment,
            bio_energy_adaption: s.bio_energy_adaption,
            datum: s.tidpunkt ? (optiLokalDag(s.tidpunkt, s.tid_ar_utc) ?? String(s.tidpunkt).slice(0, 10)) : '',
          }));
        console.log(`[HOGAR] vo=${vo}, ${dedupStammar.length} stammar (detalj_stam, okapad)`);

        // Klustra stammar inom ~10m radie (lib/produktionshogar: samma algoritm som Objektöversiktens karta)
        for (const k of klustraStammar(dedupStammar)) {
          byggHog(k.lat, k.lng, k.n, k.volym, k.tradslagCount, k.sortimentVolym, k.grotCount, k.datum);
        }
      }

      const totalVolymFore = hogar.reduce((s, h) => s + (h.properties.volym || 0), 0);
      console.log(`[HPR] ${hogar.length} timmer-hogar (${totalVolymFore.toFixed(1)} m³), ${grotHogar.length} GROT-hogar skapade`);

      // === Dra av skotning_uttag volymer ===
      const { data: uttag, error: uttagErr } = await supabase
        .from('skotning_uttag')
        .select('tradslag, volym, polygon_coords')
        .eq('objekt_id', valtObjekt.id);

      if (uttagErr) {
        console.error('[HPR] uttag-query FEL:', uttagErr);
      }

      // Point-in-polygon (ray casting)
      const pipTest = (point: [number, number], poly: [number, number][]): boolean => {
        let inside = false;
        const [px, py] = point;
        for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
          const [xi, yi] = poly[i];
          const [xj, yj] = poly[j];
          if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
        }
        return inside;
      };

      // KANONISK kvar-beräkning — flyttad till lib/skotat.ts (draAvUttagFranHogar) så pie-ikonerna
      // OCH skotarvyns kommande stråk-etiketter delar EXAKT samma avdrag: proportionellt per
      // polygon-uttag + legacy per sortiment. EN beräkning, ETT ställe.
      const filteredHogar = draAvUttagFranHogar(hogar, uttag || []);

      // Uppdatera pieIcon index efter filtrering
      for (let i = 0; i < filteredHogar.length; i++) {
        filteredHogar[i].properties.pieIcon = `pie-${i}`;
      }

      // Generera pie chart-ikoner för varje hög
      for (let i = 0; i < filteredHogar.length; i++) {
        const iconId = `pie-${i}`;
        try {
          const sv = JSON.parse(filteredHogar[i].properties.sortimentVolymJson || '{}');
          const iconData = generatePieIcon(sv, 48, filteredHogar[i].properties.color);
          if (map.hasImage(iconId)) map.removeImage(iconId);
          map.addImage(iconId, { width: 48, height: 48, data: new Uint8ClampedArray(iconData.data) });
        } catch { /* */ }
      }

      hogarFeaturesRef.current = filteredHogar;
      setHogarVersion(v => v + 1);   // skotarkörvy: räkna om stråk-klumpningen
      if (map.getSource('hogar-source')) {
        (map.getSource('hogar-source') as any).setData({ type: 'FeatureCollection', features: filteredHogar });
      }
      // === Dra av GROT-uttag ===
      let filteredGrot = grotHogar;
      if (uttag && uttag.length > 0) {
        const grotPolyUttag = uttag.filter(u => u.tradslag === 'GROT' && u.polygon_coords && Array.isArray(u.polygon_coords) && u.polygon_coords.length >= 3);
        const grotLegacyUttag = uttag.filter(u => u.tradslag === 'GROT' && (!u.polygon_coords || !Array.isArray(u.polygon_coords) || u.polygon_coords.length < 3));

        // Polygon-baserat: ta bort GROT-högar inuti sparade polygoner
        if (grotPolyUttag.length > 0) {
          const polys = [...new Set(grotPolyUttag.map(u => JSON.stringify(u.polygon_coords)))].map(s => JSON.parse(s) as [number, number][]);
          filteredGrot = [];
          for (const h of grotHogar) {
            const [hLng, hLat] = h.geometry.coordinates;
            let inside = false;
            for (const poly of polys) {
              if (pipTest([hLng, hLat], poly)) { inside = true; break; }
            }
            if (!inside) filteredGrot.push(h);
          }
          console.log(`[HPR] polygon: ${grotHogar.length - filteredGrot.length} GROT-högar borttagna, ${filteredGrot.length} kvar`);
        }

        // Legacy: proportionellt avdrag
        const grotLegacyVol = grotLegacyUttag.reduce((s, u) => s + u.volym, 0);
        if (grotLegacyVol > 0) {
          const totalGrot = filteredGrot.reduce((s, h) => s + (h.properties.volym || 0), 0);
          const newGrot: typeof filteredGrot = [];
          for (const h of filteredGrot) {
            const fraction = h.properties.volym / (totalGrot || 1);
            const rest = Math.max(0, h.properties.volym - grotLegacyVol * fraction);
            if (rest > 0.01) {
              h.properties.volym = Math.round(rest * 100) / 100;
              newGrot.push(h);
            }
          }
          filteredGrot = newGrot;
          console.log(`[HPR] legacy: ${grotHogar.length - filteredGrot.length} GROT-högar borttagna, ${filteredGrot.length} kvar`);
        }
      }

      grotFeaturesRef.current = filteredGrot;
      if (map.getSource('grot-source')) {
        (map.getSource('grot-source') as any).setData({ type: 'FeatureCollection', features: filteredGrot });
      }
    };

    loadHogar();
  }, [valtObjekt?.id, hogarPa, overlays.grothogar, mapLibreReady, hogarReload]); // eslint-disable-line react-hooks/exhaustive-deps
  // OBS: skotningReload borttagen från deps — save-handlers gör lokal uppdatering av kartan,
  // loadHogar ska INTE köras om efter sparande (det skriver över den lokala uppdateringen och högar "kommer tillbaka").
  // hogarReload däremot bump:as BARA vid ångra — då VILL vi köra om så de ångrade högarna kommer tillbaka.

  // === Supabase realtime: skotning_uttag ===
  useEffect(() => {
    if (!valtObjekt?.id) return;
    const channel = supabase.channel('skotning-uttag-' + valtObjekt.id)
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'skotning_uttag',
        filter: `objekt_id=eq.${valtObjekt.id}`,
      }, () => {
        setSkotningReload(prev => prev + 1);
      })
      // DELETE (ångra på annan enhet): OFILTRERAD — en DELETE-händelse bär som standard bara radens
      // PK (id), inte objekt_id, så ett objekt_id-filter skulle släppa den. Omräkningen är ändå
      // objekt-scoped (loadHogar/kvarData läser bara valt objekt), så en extra reload är ofarlig.
      .on('postgres_changes', {
        event: 'DELETE',
        schema: 'public',
        table: 'skotning_uttag',
      }, () => {
        setSkotningReload(prev => prev + 1);
        setHogarReload(prev => prev + 1);
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [valtObjekt?.id]);

  // === Kvar att köra: auto-laddning ===
  useEffect(() => {
    if (!valtObjekt?.id) { setKvarData([]); return; }
    const getSortColor = sortimentFarg;
    const load = async () => {
      // Läs-tids-join på objekt_nyckel '<maskin>:<vo>' (#78) — exakt vo-segment-jämförelse
      // klientsida (split ':' + ===), ingen LIKE. stammar_count är opålitlig — används ej.
      const vo = String(valtObjekt.vo_nummer ?? '').trim();
      const altNummer = await hamtaAltNummer(supabase, valtObjekt.id);   // extra nummer: filer under annat ordernummer (också för ett P-VO utan Vida-nummer)
      const { data: kandidatFiler } = /^\d+$/.test(vo) || altNummer.length > 0
        ? await supabase.from('hpr_filer').select('id, fil_datum, objekt_nyckel')
            .order('fil_datum', { ascending: false, nullsFirst: false })
        : { data: [] as { id: string; fil_datum: string | null; objekt_nyckel: string | null }[] };
      const filer = (kandidatFiler ?? [])
        .filter(f => nyckelHorTillObjekt(f.objekt_nyckel, vo, altNummer))   // exakt vo-segment (som #78) eller objektets extra nummer
        .slice(0, 1);
      if (!filer || filer.length === 0) { setKvarData([]); return; }
      const senasteFil = filer[0];
      let allStammar: { sortiment: string; total_volym: number }[] = [];
      let offset = 0;
      while (true) {
        const { data } = await supabase.from('hpr_stammar')
          .select('sortiment, total_volym')
          .eq('hpr_fil_id', senasteFil.id)
          .not('sortiment', 'is', null)
          .order('id')  // unik tiebreaker — .range() kräver total ordning
          .range(offset, offset + 999);
        if (!data || data.length === 0) break;
        allStammar = allStammar.concat(data as any);
        if (data.length < 1000) break;
        offset += 1000;
      }
      // Summera volym per sortiment
      const totalPerSort: Record<string, number> = {};
      for (const s of allStammar) {
        if (!s.sortiment) continue;
        totalPerSort[s.sortiment] = (totalPerSort[s.sortiment] || 0) + (s.total_volym || 0);
      }
      const { data: uttag } = await supabase.from('skotning_uttag').select('tradslag, volym').eq('objekt_id', valtObjekt.id);
      const uttagPerSort: Record<string, number> = {};
      uttag?.forEach(u => { uttagPerSort[u.tradslag] = (uttagPerSort[u.tradslag] || 0) + u.volym; });
      const result = Object.entries(totalPerSort)
        .map(([sortiment, total]) => ({
          sortiment,
          total: Math.round(total * 10) / 10,
          uttag: Math.round((uttagPerSort[sortiment] || 0) * 10) / 10,
          kvar: Math.round((total - (uttagPerSort[sortiment] || 0)) * 10) / 10,
          color: getSortColor(sortiment),
        }))
        .sort((a, b) => b.total - a.total);
      setKvarData(result);
    };
    load();
  }, [valtObjekt?.id, skotningReload]); // eslint-disable-line react-hooks/exhaustive-deps

  // === Ångra senaste uttag: ladda senaste batchen (grupp = identisk registrerad_at) ===
  useEffect(() => {
    if (!valtObjekt?.id) { setSistaUttag(null); return; }
    let avbruten = false;
    (async () => {
      const { data: senasteRad } = await supabase
        .from('skotning_uttag').select('registrerad_at')
        .eq('objekt_id', valtObjekt.id)
        .order('registrerad_at', { ascending: false }).limit(1);
      if (avbruten) return;
      if (!senasteRad || senasteRad.length === 0) { setSistaUttag(null); return; }
      const senaste = senasteRad[0].registrerad_at;
      const { data: batch } = await supabase
        .from('skotning_uttag').select('volym')
        .eq('objekt_id', valtObjekt.id).eq('registrerad_at', senaste);
      if (avbruten) return;
      const rader = batch || [];
      setSistaUttag({ count: rader.length, volym: rader.reduce((s, r) => s + (r.volym || 0), 0), registrerad_at: senaste });
    })();
    return () => { avbruten = true; };
  }, [valtObjekt?.id, skotningReload]);

  // Ångra senaste uttag: radera EXAKT den senaste batchen (samma registrerad_at, inte fler). .select()
  // → få tillbaka de raderade raderna: 0 rader (RLS-blockerad delete = 204 utan effekt, samma tysta
  // fel som gjorde spara-buggen osynlig) blir ett SYNLIGT fel, aldrig en tyst grön bekräftelse.
  const angraSenasteUttag = async () => {
    if (!valtObjekt?.id || !sistaUttag) return;
    const { data: borttagna, error } = await supabase
      .from('skotning_uttag').delete()
      .eq('objekt_id', valtObjekt.id)
      .eq('registrerad_at', sistaUttag.registrerad_at)
      .select();
    if (error) { console.error('[Ångra uttag] delete-fel:', error); visaBesked('Kunde inte ångra: ' + error.message); return; }
    if (!borttagna || borttagna.length === 0) { visaBesked('Kunde inte ångra — ingen rad togs bort (saknad behörighet?).'); return; }
    if (navigator.vibrate) navigator.vibrate(50);
    setHogarReload(prev => prev + 1);      // kartan: de ångrade högarna kommer tillbaka (loadHogar kör om)
    setSkotningReload(prev => prev + 1);   // kvar-panelen + sistaUttag räknas om
  };

  return { angraSenasteUttag };
}
