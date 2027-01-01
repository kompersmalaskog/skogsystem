'use client';

// Kartans lagersynlighet: WMS-överlägg, produktionshögar och GROT-högar av/på (flyttat ordagrant ur components/planering/PlannerKarna.tsx, steg 4F-1 — bara flytt).
// Tre effekter i samma ordning som i sidan. `hogarPa` (hogarSynliga) räknas av sidan — andra delar läser det. Körvyns skyddslager (useKorvySkyddslager) ägs av sidan.
import { useEffect } from 'react';
import { tillampaSkyddslager } from '@/lib/korvySkyddslager';
import { LAGER_UTAN_RAD } from '@/lib/mapLayers';

type Ref = { current: any };

export function useKartLagerVisning(p: {
  mapInstanceRef: Ref; mapLibreReady: boolean; overlays: Record<string, any>; lagerTick: number; korvyActive: boolean;
  skyddSlackta: any; hogarPa: boolean; skotarKorvy: boolean;
}) {
  const { mapInstanceRef, mapLibreReady, overlays, lagerTick, korvyActive, skyddSlackta, hogarPa, skotarKorvy } = p;
  // === MapLibre: Toggle WMS overlay visibility ===
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;

    const allWmsIds = ['nyckelbiotoper', 'naturvarde', 'sumpskog', 'wetlands', 'biotopskydd', 'naturvardsavtal', 'skoghistoria', 'avverkningsanmalan', 'utfordavverkning', 'fornlamningar', 'naturreservat', 'natura2000', 'vattenskydd', 'oversvamning', 'jordarter', 'barighet', 'kraftledningar', 'sks_markfuktighet', 'sks_diken', 'sks_virkesvolym', 'sks_tradhojd', 'sks_lutning', 'sks_gallringsindex', 'korbarhet', 'lm_skuggning', 'lm_ortofoto', 'lm_ortofoto_ir', 'nmd_tradslag', 'fastighetsgranser', 'hydrografi'];

    allWmsIds.forEach(id => {
      if (id === 'fastighetsgranser') return;   // Lantmäteri-gränsen styrs av lagret "Fastighetsgränser" (effekten ovan), tillsammans med sin kant
      const layerId = `wms-layer-${id}`;
      if (map.getLayer(layerId)) {
        // Ett lager utan rad i menyn (dubbletterna som togs bort) är aldrig tänt — ett gammalt sparat "på" går annars inte att släcka.
        map.setLayoutProperty(layerId, 'visibility', overlays[id] && !LAGER_UTAN_RAD.has(id) ? 'visible' : 'none');
      }
    });
    // Körvyn: de kurerade skyddslagren är tända från start (defer-effekten) och går att släcka per objekt — förarens val gäller (lib/korvySkyddslager).
    if (korvyActive) tillampaSkyddslager(map, skyddSlackta);
  }, [overlays, mapLibreReady, lagerTick, korvyActive, skyddSlackta]);

  // === Produktionshögar: Toggle visibility ===
  // Skotarläget: PÅ från början (lib/skotarHogar.ts). Alla andra vyer: lagret `produktionshogar` som förut.
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    const vis = hogarPa ? 'visible' : 'none';
    // Högarna ritas som PRICKAR överallt (skotar-hogar-dots, effekten efter useSkotarLass) — också i skördarens maskinläge (Martin 2026-11-13:
    // tårtorna täckte hela trakten och såg inte ut som i planeringen). Tårtorna och klustren är därför alltid släckta.
    const tartor = 'none';
    if (map.getLayer('hogar-hit')) map.setLayoutProperty('hogar-hit', 'visibility', vis);
    if (map.getLayer('hogar-circle')) map.setLayoutProperty('hogar-circle', 'visibility', tartor);
    if (map.getLayer('hogar-cluster')) map.setLayoutProperty('hogar-cluster', 'visibility', tartor);
  }, [hogarPa, skotarKorvy, korvyActive, mapLibreReady, lagerTick]);

  // === GROT-högar: Toggle visibility ===
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    const vis = overlays.grothogar ? 'visible' : 'none';
    if (map.getLayer('grot-circle')) map.setLayoutProperty('grot-circle', 'visibility', vis);
    if (map.getLayer('grot-shadow')) map.setLayoutProperty('grot-shadow', 'visibility', vis);
  }, [overlays.grothogar, mapLibreReady, lagerTick]);
}
