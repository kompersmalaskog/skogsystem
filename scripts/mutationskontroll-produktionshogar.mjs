// Mutationskontroll för produktionshögarnas hook (steg 4F-3: lib/hooks/useProduktionshogar.ts + sidans anrop): varje beteende ska bli RÖTT när EN sak ändras.
// Motorn: scripts/mutationsmotor.mjs.
//
// Kör:  node scripts/mutationskontroll-produktionshogar.mjs   (EN tung körning åt gången: inte tillsammans med tsc/build/dev-server)
import { kor } from "./mutationsmotor.mjs";

const HOOK = "lib/hooks/useProduktionshogar.ts";
const SIDA = "components/planering/PlannerKarna.tsx";
const TESTER = ["lib/hooks/useProduktionshogar.test.tsx", "lib/hooks/produktionshogar.vakter.test.ts", "lib/karta/hogTarta.test.ts", "lib/skotarHogar.test.ts", "lib/korvyMeny.test.ts"];

const M = [
  // klick på hög
  ["högtrycket avstår inte i ritläge", "      if (skotningDrawingRef.current || omradeRitningRef.current || hornEditActiveRef.current || korvyFigurAktivRef.current || selectedSymbolRef.current || plusRadOppenRef.current) return; // urvalsritning: tryck = hörn, ej multi-select", "      // utan spärr", HOOK],
  ["högtrycket avstår inte för larm/ytnummer", "      if (vinnandeKategoriForKarta(map, e.point) !== 'punkt') return;   // ytnummer/larm högre → avstå\n      if (!e.features?.length) return;\n      e.originalEvent?.stopPropagation();\n      featureClickedRef.current = true;\n      const coords = e.features[0].geometry.coordinates.slice() as [number, number];\n      if (hogKortRef", "      if (!e.features?.length) return;\n      e.originalEvent?.stopPropagation();\n      featureClickedRef.current = true;\n      const coords = e.features[0].geometry.coordinates.slice() as [number, number];\n      if (hogKortRef", HOOK],
  ["högtrycket markerar inte att en feature tog trycket", "      e.originalEvent?.stopPropagation();\n      featureClickedRef.current = true;\n      const coords", "      e.originalEvent?.stopPropagation();\n      const coords", HOOK],
  ["prickläget öppnar inte kortet", "if (hogKortRef.current(coords)) return;", "", HOOK],
  ["samma hög togglas inte av", "if (next.has(idx)) next.delete(idx); else next.add(idx);", "next.add(idx);", HOOK],
  ["panelen stängs inte när urvalet blir tomt", "          setMultiSelectPanel(false);\n          setMultiSelectMode(false);", "          setMultiSelectMode(false);", HOOK],
  ["panelen öppnas inte vid val", "          setMultiSelectPanel(true);\n          setMultiSelectSparat(false);", "          setMultiSelectSparat(false);", HOOK],
  ["sparad-flaggan nollas inte vid nytt val", "          setMultiSelectSparat(false);\n          setMultiSelectChecked({});", "          setMultiSelectChecked({});", HOOK],
  ["markerings-källan uppdateras inte", "        updateSelectedSource(next);\n        if (next.size === 0) {", "        if (next.size === 0) {", HOOK],
  ["singel-panelen stängs inte vid multi-val", "      // Stäng singel-panel om öppen\n      setValdHog(null);", "      // Stäng singel-panel om öppen", HOOK],
  ["koordinaterna matchas för löst", "Math.abs(fLng - coords[0]) < 0.0001 && Math.abs(fLat - coords[1]) < 0.0001", "true", HOOK],
  // kluster + tom karta
  ["klustertrycket zoomar utan tak", "Math.min(zoom + 1, 20)", "zoom + 1", HOOK],
  ["klustertrycket avstår inte i ritläge", "      if (skotningDrawingRef.current || omradeRitningRef.current || hornEditActiveRef.current || korvyFigurAktivRef.current || selectedSymbolRef.current || plusRadOppenRef.current) return; // urvalsritning: tryck = hörn, ingen kluster-zoom", "      // utan spärr", HOOK],
  ["tom karta avmarkerar även under hörn-redigering", "      if (hornEditActiveRef.current) return;   // corner-drag", "      // corner-drag", HOOK],
  ["feature-flaggan nollas inte", "        featureClickedRef.current = false;\n        return;", "        return;", HOOK],
  ["tom karta rensar inte urvalet", "        setSelectedHogarIdx(new Set());\n        setMultiSelectPanel(false);\n        updateSelectedSource(new Set());", "        setMultiSelectPanel(false);", HOOK],
  ["tom karta stänger inte vald hög", "        updateSelectedSource(new Set());\n        setValdHog(null);\n      }", "        updateSelectedSource(new Set());\n      }", HOOK],
  ["träff på en hög avmarkerar ändå", "if (hit.length === 0) {", "if (true) {", HOOK],
  // symbol/pil
  ["symboltrycket tar inte närmaste träff", "const narmast = narmasteTraff<any>(e.features ?? [], { x: e.point.x, y: e.point.y }, (lng: number, lat: number) => map.project([lng, lat]));", "const narmast = (e.features ?? [])[0];", HOOK],
  ["symboltrycket avstår inte för annan kategori", "if (vinnandeKategoriForKarta(map, e.point) !== 'symbol') return;", "", HOOK],
  ["symboltrycket markerar inte att en feature tog trycket", "      featureClickedRef.current = true;\n      // Ligger flera", "      // Ligger flera", HOOK],
  ["prickar får inget litet kort i körvyn", "if (korvyActiveRef.current && arPrick(m.type) && !harFoto(m)) { setPrickValt({ id: String(m.id), typ: String(m.type) }); return; }", "", HOOK],
  ["prick med foto får lilla kortet", "arPrick(m.type) && !harFoto(m)", "arPrick(m.type)", HOOK],
  ["stickväg-översikten väljer inte", "        setSelectedOversiktItem(m);\n        setSelectedOversiktVag(null);", "        setMarkerMenuOpen(m.id);", HOOK],
  ["fällträd-lagret registreras inte", "    map.on('click', TRAD_LAGER, handleMarkerFeatureClick);\n", "", HOOK],
  ["kör upp-lagret registreras inte", "    map.on('click', KORUPP_TRAFF_LAGER, handleMarkerFeatureClick);\n", "", HOOK],
  ["lyssnarna städas inte", "      map.off('click', 'markers-hit', handleMarkerFeatureClick);\n", "", HOOK],
  // GROT
  ["GROT-trycket öppnar inte kortet", "        isGrot: true,\n      });", "      });", HOOK],
  ["GROT-trycket avstår inte för annan kategori", "      if (vinnandeKategoriForKarta(map, e.point) !== 'punkt') return;   // ytnummer/larm högre → avstå\n      if (!e.features?.length) return;\n      e.originalEvent?.stopPropagation();\n      featureClickedRef.current = true;\n      const p = e.features[0].properties;", "      if (!e.features?.length) return;\n      e.originalEvent?.stopPropagation();\n      featureClickedRef.current = true;\n      const p = e.features[0].properties;", HOOK],
  ["GROT-volymen blir inte ett tal", "volym: parseFloat(p.volym) || 0,\n        stammar", "volym: p.volym,\n        stammar", HOOK],
  // pulsringar
  ["pulsringen läggs inte på högen", "features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: valdHog.coords }, properties: {} }],", "features: [],", HOOK],
  ["pulsen tas inte bort utan vald hög", "      src.setData({ type: 'FeatureCollection', features: [] });\n      cancelAnimationFrame(pulseFrameRef.current);\n      return;", "      return;", HOOK],
  ["pulsen animeras inte", "map.setPaintProperty('hogar-pulse', 'circle-radius', r);", "", HOOK],
  ["pulsen städas inte", "    return () => { cancelAnimationFrame(pulseFrameRef.current); };", "    return () => {};", HOOK],
  ["multi-pulsen återställs inte vid tomt urval", "        map.setPaintProperty('hogar-selected-ring', 'circle-stroke-opacity', 0.9);", "", HOOK],
  ["multi-pulsen animeras inte", "map.setPaintProperty('hogar-selected-ring', 'circle-radius', radius);", "", HOOK],
  ["multi-pulsen kör inte om vid nytt urval", "  }, [selectedHogarIdx, mapLibreReady]);", "  }, [mapLibreReady]);", HOOK],
  ["multi-pulsen städas inte", "    return () => { cancelAnimationFrame(multiPulseRef.current); };", "    return () => {};", HOOK],
  // hämtning
  ["bara numerisk vo räknas (extra nummer ignoreras)", "if (!/^\\d+$/.test(vo) && altNr.length === 0) {", "if (!/^\\d+$/.test(vo)) {", HOOK],
  ["extra nummer läses inte", "const hogarIds = hogarObjektIds(vo, altNr);", "const hogarIds = hogarObjektIds(vo, []);", HOOK],
  ["RPC-taket är fel", "const STAM_TAK = 20000;", "const STAM_TAK = 2000000;", HOOK],
  ["RPC läses bara för första numret", "for (const rpcId of hogarIds) {", "for (const rpcId of hogarIds.slice(0, 1)) {", HOOK],
  ["batcharna läses inte klart", "          if (data.length < 1000) break;\n          offset += 1000;\n        }\n\n        const dedup", "          break;\n        }\n\n        const dedup", HOOK],
  ["stammar utan position tas med", "          .filter(s => s.latitude && s.longitude)\n", "", HOOK],
  ["trädslagsnamn slås inte upp", "tradslag: tsNamn.get(s.tradslag_id) || 'OKÄNT',", "tradslag: 'OKÄNT',", HOOK],
  ["klustringen används inte", "for (const k of klustraStammar(dedupStammar)) {", "for (const k of [] as any[]) {", HOOK],
  ["mikrohögar tas med", "        if (volym > 0.01) {", "        if (true) {", HOOK],
  ["dominant trädslag väljs vid 70 % — fel gräns", "dominantPct > 0.7", "dominantPct > 0.2", HOOK],
  ["GROT-högar skapas inte", "          if (grotCount > 0) {", "          if (false) {", HOOK],
  ["GROT-högen ligger exakt ovanpå", "[cLng + 0.00008, cLat + 0.00008]", "[cLng, cLat]", HOOK],
  ["uttag dras inte av", "const filteredHogar = draAvUttagFranHogar(hogar, uttag || []);", "const filteredHogar = hogar;", HOOK],
  ["pie-indexen räknas inte om efter avdraget", "filteredHogar[i].properties.pieIcon = `pie-${i}`;", "", HOOK],
  ["pie-ikonen läggs inte till", "map.addImage(iconId, { width: 48, height: 48, data: new Uint8ClampedArray(iconData.data) });", "", HOOK],
  ["gammal pie-ikon byts inte", "if (map.hasImage(iconId)) map.removeImage(iconId);", "", HOOK],
  ["skotarkörvyn räknas inte om", "      setHogarVersion(v => v + 1);   // skotarkörvy: räkna om stråk-klumpningen", "", HOOK],
  ["hogarFeaturesRef sätts inte", "      hogarFeaturesRef.current = filteredHogar;", "", HOOK],
  ["GROT polygon-uttag räknas inte", "if (pipTest([hLng, hLat], poly)) { inside = true; break; }", "", HOOK],
  ["GROT legacy-uttag räknas inte", "        const grotLegacyVol = grotLegacyUttag.reduce((s, u) => s + u.volym, 0);\n        if (grotLegacyVol > 0) {", "        const grotLegacyVol = 0;\n        if (grotLegacyVol > 0) {", HOOK],
  ["grotFeaturesRef sätts inte", "      grotFeaturesRef.current = filteredGrot;", "", HOOK],
  ["GROT-källan sätts inte", "        (map.getSource('grot-source') as any).setData({ type: 'FeatureCollection', features: filteredGrot });", "", HOOK],
  ["lagren av tömmer inte högarna", "      hogarFeaturesRef.current = [];\n      grotFeaturesRef.current = [];\n      if (map && map.getSource('hogar-source')) {", "      if (map && map.getSource('hogar-source')) {", HOOK],
  ["GROT-overlayn räcker inte", "const anyActive = hogarPa || overlays.grothogar;", "const anyActive = hogarPa;", HOOK],
  ["byte av trakt tömmer inte direkt", "    if (hogarVisadForRef.current !== valtObjekt.id) {\n      hogarVisadForRef.current = valtObjekt.id;\n      hogarFeaturesRef.current = [];\n      grotFeaturesRef.current = [];", "    if (hogarVisadForRef.current !== valtObjekt.id) {\n      hogarVisadForRef.current = valtObjekt.id;", HOOK],
  ["hogarReload läser inte om", "  }, [valtObjekt?.id, hogarPa, overlays.grothogar, mapLibreReady, hogarReload]);", "  }, [valtObjekt?.id, hogarPa, overlays.grothogar, mapLibreReady]);", HOOK],
  // realtime
  ["INSERT-händelsen laddar inte om", "        setSkotningReload(prev => prev + 1);\n      })\n      // DELETE", "      })\n      // DELETE", HOOK],
  ["DELETE laddar inte om högarna", "        setSkotningReload(prev => prev + 1);\n        setHogarReload(prev => prev + 1);\n      })\n      .subscribe();", "        setSkotningReload(prev => prev + 1);\n      })\n      .subscribe();", HOOK],
  ["kanalen städas inte", "return () => { supabase.removeChannel(channel); };", "return () => {};", HOOK],
  ["DELETE filtreras (förlorar händelsen)", "        event: 'DELETE',\n        schema: 'public',\n        table: 'skotning_uttag',\n      }", "        event: 'DELETE',\n        schema: 'public',\n        table: 'skotning_uttag',\n        filter: `objekt_id=eq.${valtObjekt.id}`,\n      }", HOOK],
  // kvar + sista uttaget + ångra
  ["kvar-listan sorteras inte", "        .sort((a, b) => b.total - a.total);", "        ;", HOOK],
  ["kvar räknar inte av uttag", "kvar: Math.round((total - (uttagPerSort[sortiment] || 0)) * 10) / 10,", "kvar: Math.round(total * 10) / 10,", HOOK],
  ["kvar läser fel fil (äldsta)", "{ ascending: false, nullsFirst: false }", "{ ascending: true, nullsFirst: false }", HOOK],
  ["kvar kopplar fil på löst nummer", ".filter(f => nyckelHorTillObjekt(f.objekt_nyckel, vo, altNummer))", ".filter(f => true)", HOOK],
  ["kvar saknar objekt tömmer inte", "if (!valtObjekt?.id) { setKvarData([]); return; }", "if (!valtObjekt?.id) { return; }", HOOK],
  ["sista uttaget tas från alla batchar", ".eq('objekt_id', valtObjekt.id).eq('registrerad_at', senaste);", ".eq('objekt_id', valtObjekt.id);", HOOK],
  ["sista uttaget sätts efter avmontering", "      if (avbruten) return;\n      const rader = batch || [];", "      const rader = batch || [];", HOOK],
  ["Ångra raderar hela objektets uttag", "      .eq('registrerad_at', sistaUttag.registrerad_at)\n      .select();", "      .select();", HOOK],
  ["Ångra räknar 0 rader som lyckat", "if (!borttagna || borttagna.length === 0) { visaBesked(", "if (!borttagna) { visaBesked(", HOOK],
  ["Ångra visar inte databasfel", "visaBesked('Kunde inte ångra: ' + error.message); return; }", "return; }", HOOK],
  ["Ångra laddar inte om högarna", "    setHogarReload(prev => prev + 1);      // kartan", "    // kartan", HOOK],
  ["Ångra laddar inte om kvar-panelen", "    setSkotningReload(prev => prev + 1);   // kvar-panelen", "    // kvar-panelen", HOOK],
  ["hooken lämnar inte tillbaka angraSenasteUttag", "  return { angraSenasteUttag };", "  return {} as any;", HOOK],
  // sidan
  ["sidan ropar inte hooken", "  const { angraSenasteUttag } = useProduktionshogar({", "  const angraSenasteUttag = (async () => {}) as any; const _ = ({", SIDA],
];

kor({ filer: [HOOK, SIDA], tester: TESTER, standardFil: HOOK, mutationer: M });
