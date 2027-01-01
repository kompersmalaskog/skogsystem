// Körvyns/planeringens engångsadditioner av källor och lager på kartan (flyttad ordagrant ur components/planering/PlannerKarna.tsx, steg 4E, 2026-12).
// Anropas EN gång när kartan är redo (effekten i sidan har `[mapLibreReady]`); alla `addSource`/`addLayer` är idempotenta (`getSource`/`getLayer`-vakter), så ett omkörande är ofarligt.
// Inget här läser sidans tillstånd — bara kartan. Lagrens ordning sätts av lib/lagerOrdning, inte här.
import { BASVAG_SKEN_ID, basvagSkenLager, forstaVagLagerId } from '../kartstil';
import { laggTillHogPrickar } from './hogLager';
import { PULS_KALLA, pulsLagerSpecar } from '../larm/pulsKarta';
import { FALL_KALLA, fallningLagerSpecar } from '../larm/fallningKarta';
import { MASKIN_PIL_BILD, MASKIN_PIL_BILD_GRA, MASKIN_PIL_BILD_ORANGE, MASKIN_PIL_PIXELRATIO, MASKIN_PIL_PX, MASKIN_PIL_UTTRYCK, maskinPilFarg, maskinPilSvg } from '../maskinPil';
import { KORVY_BAKGRUND } from '../kartBas';
import { kartSpar, MITTLINJE_FARG, MITTLINJE_BREDD, MITTLINJE_OPACITET, MITTLINJE_FILTER } from '../sparStil';

export function laggTillImmersionLager(map: any): void {

    // 0a) Lantmäteriet 1m hillshade-WMS som Körvy-bakgrund (riktig 1m DEM-baserad skuggning)
    if (!map.getSource('lm-skuggning-source')) {
      try {
        map.addSource('lm-skuggning-source', {
          type: 'raster',
          tiles: ['/api/wms-proxy?layer=lm_skuggning&bbox={bbox-epsg-3857}&width=256&height=256'],
          tileSize: 256,
        });
      } catch (e) { console.error('[Körvy] lm-skuggning-source:', e); }
    }
    if (!map.getLayer('lm-skuggning-layer')) {
      try {
        map.addLayer({
          id: 'lm-skuggning-layer',
          type: 'raster',
          source: 'lm-skuggning-source',
          paint: { 'raster-opacity': 0.85, 'raster-brightness-max': 0.6, 'raster-contrast': 0.2 },
          layout: { 'visibility': 'none' },
        });
        // Flytta strax ovanför hillshade-korvy / bg-korvy så våra data ligger ovanpå
        try { map.moveLayer('lm-skuggning-layer', 'osm-layer'); } catch {}
      } catch (e) { console.error('[Körvy] lm-skuggning-layer:', e); }
    }

    // 0b) Markfuktighet som halvtransparent overlay (SLU 2.0 via Skogsstyrelsen WMS)
    if (!map.getSource('sks-markfuktighet-source')) {
      try {
        map.addSource('sks-markfuktighet-source', {
          type: 'raster',
          tiles: ['/api/wms-proxy?layer=sks_markfuktighet&bbox={bbox-epsg-3857}&width=256&height=256'],
          tileSize: 256,
        });
      } catch (e) { console.error('[Körvy] sks-markfuktighet-source:', e); }
    }
    if (!map.getLayer('sks-markfuktighet-layer')) {
      try {
        map.addLayer({
          id: 'sks-markfuktighet-layer',
          type: 'raster',
          source: 'sks-markfuktighet-source',
          paint: { 'raster-opacity': 0.45 },
          layout: { 'visibility': 'none' },
        });
        // Lägg precis ovanför hillshade — under vår övriga data
        try { map.moveLayer('sks-markfuktighet-layer', 'osm-layer'); } catch {}
      } catch (e) { console.error('[Körvy] sks-markfuktighet-layer:', e); }
    }


    // 1) Basväg-sken runt vägar inom 200 m: vitt och svagt, UNDER väglagren — lyfter fram vägarna men ändrar aldrig deras färg (kartstil.ts basvagSkenLager).
    if (!map.getLayer(BASVAG_SKEN_ID)) {
      try {
        map.addLayer(basvagSkenLager('lines-source'), forstaVagLagerId(map.getStyle().layers.map((l: any) => l.id)));
      } catch (e) { console.error('[Körvy] mainroad-glow:', e); }
    }

    // (Skördarstråken — rekonstruerade ur produktionsdatan — ritas INTE i körvyn; skördarens spår är bara riktiga hyttspår.)
    // Produktionshögar som små prickar i sortiment-färg (punkt 3) — INTE fulla pie-ikoner (för rörigt
    // i körfart). Data + synlighet i egen effekt (skotarKorvy). Alla prickar samma storlek — ingen
    // förstoring av "aktiva" stråket (togs bort: högarna ska se likadana ut oavsett maskinens läge).
    laggTillHogPrickar(map);

    // 2) Zon-extrusioner BORTTAGNA för ALLA zon-typer (wet/steep/culture). Zoner ska vara PLATTA
    // färgade ytor som markerar OMRÅDEN — inte 3D-pelare som reser sig (såg ut som objekt; Martin:
    // "det är inte bra"). Alla zoner renderas nu bara via de platta zone-fill/zone-outline-lagren
    // (+ ev. etikett). Pelaren var pre-existerande — avslöjades när RISA gjorde blöt-zonen använd;
    // samma latenta skavank fanns för brant/kultur så fort de används → fixade alla tre på en gång.

    // 3) Markör-extrusion togs bort 2026-05 — Körvy 2D är Apple-platt nu.
    // 3D-pelare bor bara i Cesium-vyn (/korvy → CesiumScene.tsx).

    // 4) Siktfält-kon (framåt 30°, 150m)
    if (!map.getSource('gps-cone-source')) {
      try {
        map.addSource('gps-cone-source', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      } catch (e) { console.error('[Körvy] gps-cone-source:', e); }
    }
    if (!map.getLayer('gps-cone-fill')) {
      try {
        map.addLayer({
          id: 'gps-cone-fill',
          type: 'fill',
          source: 'gps-cone-source',
          paint: {
            'fill-color': '#0a84ff',
            'fill-opacity': 0.18,
          },
          layout: { 'visibility': 'none' },
        });
      } catch (e) { console.error('[Körvy] gps-cone-fill:', e); }
    }

    // 4b) Fällningscirkel (30 m runt skördaren, FALLNING_M). Färg och synlighet styrs av useFallning (se effekten nedan). Förut: osynlig (line-opacity 0) tills en
    //     fara är inom räckhåll → tonas fram via transition. Geometri + opacity styrs per tick.
    if (!map.getSource('gps-radie-source')) {
      try {
        map.addSource('gps-radie-source', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      } catch (e) { console.error('[Körvy] gps-radie-source:', e); }
    }
    if (!map.getLayer('gps-radie-line')) {
      try {
        map.addLayer({
          id: 'gps-radie-line',
          type: 'line',
          source: 'gps-radie-source',
          paint: {
            'line-color': '#ffffff',
            'line-width': 2,
            'line-opacity': 0,
            'line-opacity-transition': { duration: 400 },
            'line-dasharray': [2, 2],
          },
        });
      } catch (e) { console.error('[Körvy] gps-radie-line:', e); }
    }
    // LARMETS ringar (lib/larm): symbolen/linjen lyser i sin GRUPPS färg (Röd, Grön, Brun, Blå) inom 40 m, 15 m för Röd större. Datat sätts av larm.ringar.
    if (!map.getSource('larm-ring-source')) {
      try { map.addSource('larm-ring-source', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } }); } catch (e) { console.error('[Körvy] larm-ring-source:', e); }
    }
    if (!map.getLayer('larm-linje-kant')) {
      try {
        map.addLayer({ id: 'larm-linje-kant', type: 'line', source: 'larm-ring-source', filter: ['!=', ['geometry-type'], 'Point'],
          paint: { 'line-color': '#000000', 'line-width': 11, 'line-opacity': 0.55 }, layout: { 'line-cap': 'round', 'line-join': 'round' } });
      } catch (e) { console.error('[Körvy] larm-linje-kant:', e); }
    }
    if (!map.getLayer('larm-linje')) {
      try {
        map.addLayer({ id: 'larm-linje', type: 'line', source: 'larm-ring-source', filter: ['!=', ['geometry-type'], 'Point'],
          paint: { 'line-color': ['get', 'farg'], 'line-width': 6, 'line-opacity': 0.95 }, layout: { 'line-cap': 'round', 'line-join': 'round' } });
      } catch (e) { console.error('[Körvy] larm-linje:', e); }
    }
    if (!map.getLayer('larm-ring')) {
      try {
        map.addLayer({ id: 'larm-ring', type: 'circle', source: 'larm-ring-source', filter: ['==', ['geometry-type'], 'Point'],
          paint: {
            'circle-radius': ['case', ['==', ['get', 'steg'], 'mycket_nara'], 32, 24],
            'circle-color': ['get', 'farg'], 'circle-opacity': 0.2,
            'circle-stroke-color': ['get', 'farg'], 'circle-stroke-width': 4, 'circle-stroke-opacity': 1,
            'circle-pitch-alignment': 'viewport',
          } });
      } catch (e) { console.error('[Körvy] larm-ring:', e); }
    }
    // PULSEN (lib/larm/pulsKarta): det STORA larmkortets objekt pulserar (mjukt sken i gruppens färg); en linje bara sträckan närmast maskinen.
    if (!map.getSource(PULS_KALLA)) {
      try { map.addSource(PULS_KALLA, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } }); } catch (e) { console.error('[Körvy] larm-puls-source:', e); }
    }
    for (const spec of pulsLagerSpecar()) {
      if (map.getLayer(spec.id)) continue;
      try { map.addLayer(spec); } catch (e) { console.error('[Körvy] ' + spec.id + ':', e); }
    }
    // FÄLLNINGSCIRKELNS orsak (lib/larm/fallning): det som gör cirkeln röd/brun/grön lyser upp i gruppens färg. Tyst — bara ritning. Lagren: lib/larm/fallningKarta.
    if (!map.getSource(FALL_KALLA)) {
      try { map.addSource(FALL_KALLA, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } }); } catch (e) { console.error('[Körvy] larm-fall-source:', e); }
    }
    for (const spec of fallningLagerSpecar()) {
      if (map.getLayer(spec.id)) continue;
      try { map.addLayer(spec); } catch (e) { console.error('[Körvy] ' + spec.id + ':', e); }
    }

    // 5) MASKINEN ÄR EN PIL (lib/maskinPil, Martin 2026-11-16): blå pil med vit kant, grå utan färsk GPS. Roterar med kursen (icon-rotate).
    //    Pricken, käglan och det blå strecket framåt är borta – fyra saker sa samma sak.
    for (const [bild, lage] of [[MASKIN_PIL_BILD, 'bra'], [MASKIN_PIL_BILD_ORANGE, 'grov'], [MASKIN_PIL_BILD_GRA, 'gammal']] as const) {
      if (map.hasImage(bild)) continue;
      const size = MASKIN_PIL_PX;
      const img = new Image();
      img.onload = () => {
        try {
          const c = document.createElement('canvas');
          c.width = size; c.height = size;
          const ctx = c.getContext('2d');
          if (!ctx) return;
          ctx.drawImage(img, 0, 0, size, size);
          const data = ctx.getImageData(0, 0, size, size);
          if (!map.hasImage(bild)) map.addImage(bild, { width: size, height: size, data: new Uint8Array(data.data.buffer) }, { pixelRatio: MASKIN_PIL_PIXELRATIO });
        } catch (e) { console.error('[Körvy] maskin-ikon canvas:', e); }
      };
      img.onerror = (e) => console.error('[Körvy] maskin-ikon image load:', e);
      img.src = 'data:image/svg+xml;utf8,' + encodeURIComponent(maskinPilSvg(maskinPilFarg(lage)));
    }
    if (!map.getSource('maskin-source')) {
      try {
        map.addSource('maskin-source', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      } catch (e) { console.error('[Körvy] maskin-source:', e); }
    }
    // Pulse-halo BAKOM maskinen (cirkel-layer på samma source)
    if (!map.getLayer('maskin-halo')) {
      try {
        map.addLayer({
          id: 'maskin-halo',
          type: 'circle',
          source: 'maskin-source',
          paint: {
            // Liten mjuk skugga → pricken "svävar" ovanför kartan. Statisk (pulsar EJ längre).
            'circle-radius': 9,
            'circle-color': '#000',
            'circle-opacity': 0.22,
            'circle-blur': 0.8,
            'circle-translate': [0, 2],
            'circle-pitch-alignment': 'viewport',
          },
          layout: { 'visibility': 'none' },
        });
      } catch (e) { console.error('[Körvy] maskin-halo:', e); }
    }
    // Vit ring under ikonen
    if (!map.getLayer('maskin-ring')) {
      try {
        map.addLayer({
          id: 'maskin-ring',
          type: 'circle',
          source: 'maskin-source',
          paint: {
            // Liten solid blå PUNKT = exakt position, med VIT RING så den syns mot alla
            // bakgrunder (ljus mark, grön skog, gul väg). Ersätter den stora cirkeln.
            'circle-radius': 6.5,
            'circle-color': '#0a84ff',
            'circle-opacity': 1,
            'circle-stroke-color': '#fff',
            'circle-stroke-width': 2.5,
            'circle-pitch-alignment': 'viewport',
          },
          layout: { 'visibility': 'none' },
        });
      } catch (e) { console.error('[Körvy] maskin-ring:', e); }
    }
    if (!map.getLayer('maskin-symbol')) {
      try {
        map.addLayer({
          id: 'maskin-symbol',
          type: 'symbol',
          source: 'maskin-source',
          layout: {
            'icon-image': MASKIN_PIL_UTTRYCK as any,
            // Kägla-storlek (96px-bild) — modest "viskning", ej dominant. Vridbar känsla.
            'icon-size': 1,   // lika stor på skärmen vid varje zoom (44 px)
            'icon-rotate': ['get', 'heading'],
            'icon-rotation-alignment': 'map',
            'icon-pitch-alignment': 'viewport',
            'icon-allow-overlap': true,
            'icon-ignore-placement': true,
            'visibility': 'none',
          },
          paint: { 'icon-opacity': 1 },
        });
      } catch (e) { console.error('[Körvy] maskin-symbol:', e); }
    }
    // 6) BG + HILLSHADE (Tesla-mörk bakgrund i Körvy)
    if (!map.getLayer('bg-korvy')) {
      try {
        // Lägg som första layer (under allt). MapLibre lägger sist by default — vi flyttar.
        map.addLayer({
          id: 'bg-korvy',
          type: 'background',
          paint: { 'background-color': KORVY_BAKGRUND },   // en ruta som inte hunnit komma syns som dämpad skog, inte som ett svart hål
          layout: { 'visibility': 'none' },
        });
        // Flytta längst NER så den ligger under alla raster-basemaps + våra lager
        const allLayers = map.getStyle().layers || [];
        if (allLayers.length > 1) {
          try { map.moveLayer('bg-korvy', allLayers[1].id); } catch {}
        }
      } catch (e) { console.error('[Körvy] bg-korvy:', e); }
    }
    if (!map.getLayer('hillshade-korvy') && map.getSource('terrain-dem')) {
      try {
        map.addLayer({
          id: 'hillshade-korvy',
          type: 'hillshade',
          source: 'terrain-dem',
          paint: {
            'hillshade-shadow-color': '#000000',
            'hillshade-highlight-color': '#1a3a5c',
            'hillshade-accent-color': '#0a1525',
            'hillshade-exaggeration': 0.7,
            'hillshade-illumination-anchor': 'viewport',
            'hillshade-illumination-direction': 335,
          },
          layout: { 'visibility': 'none' },
        });
        // Lägg precis ovanför bg-korvy (under alla andra basemaps)
        try { map.moveLayer('hillshade-korvy', 'osm-layer'); } catch {}
      } catch (e) { console.error('[Körvy] hillshade-korvy:', e); }
    }
    // HYTTSPÅR eget-HISTORIK: tidigare dagars eget-spår, DÄMPAT (gråmare grönton + lägre opacitet) så
    // historik tydligt skiljs från dagens (fulla) spår. Läggs FÖRE egen-lagren → ritas UNDER dem. Data
    // sätts av redo-effekten (egetHistLinjerRef). Whitelistat via 'hyttspar-'-prefix.
    if (!map.getSource('hyttspar-hist-source')) {
      try { map.addSource('hyttspar-hist-source', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } }); }
      catch (e) { console.error('[Hyttspår] hist-source:', e); }
    }
    if (!map.getLayer('hyttspar-hist-casing')) {
      try {
        map.addLayer({
          id: 'hyttspar-hist-casing', type: 'line', source: 'hyttspar-hist-source',
          paint: { 'line-color': kartSpar('hist').kantFarg, 'line-opacity': kartSpar('hist').kantOpacitet as any, 'line-width': kartSpar('hist').kantBredd, 'line-blur': kartSpar('hist').kantSudd },   // smal mörk kant under spåret, som vägarna (lib/sparStil dampatSpar)
          layout: { 'line-cap': 'round', 'line-join': 'round', 'visibility': 'none' },
        });
      } catch (e) { console.error('[Hyttspår] hist-casing:', e); }
    }
    if (!map.getLayer('hyttspar-hist-line')) {
      try {
        map.addLayer({
          id: 'hyttspar-hist-line', type: 'line', source: 'hyttspar-hist-source',
          // Eget spår (tidigare dagar): rollens dämpade färg (sätts av rollfärg-effekten), bleknar med åldern (featurens `alder`).
          paint: { 'line-color': kartSpar('hist').farg, 'line-opacity': kartSpar('hist').opacitet as any, 'line-width': kartSpar('hist').bredd },
          layout: { 'line-cap': 'round', 'line-join': 'round', 'visibility': 'none' },
        });
      } catch (e) { console.error('[Hyttspår] hist-line:', e); }
    }
    // HYTTSPÅR: eget körspår LIVE (grön, tydligt skild från skördarstråkens blå). Data matas av
    // ackumuleringen; synlighet styrs av körvy-whitelisten ('hyttspar-'-prefix). Default dold.
    if (!map.getSource('hyttspar-egen-source')) {
      try { map.addSource('hyttspar-egen-source', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } }); }
      catch (e) { console.error('[Hyttspår] source:', e); }
    }
    if (!map.getLayer('hyttspar-egen-casing')) {
      try {
        map.addLayer({
          id: 'hyttspar-egen-casing', type: 'line', source: 'hyttspar-egen-source',
          paint: { 'line-color': kartSpar('egen').kantFarg, 'line-opacity': kartSpar('egen').kantOpacitet as any, 'line-width': kartSpar('egen').kantBredd, 'line-blur': kartSpar('egen').kantSudd },
          layout: { 'line-cap': 'round', 'line-join': 'round', 'visibility': 'none' },
        });
      } catch (e) { console.error('[Hyttspår] casing:', e); }
    }
    if (!map.getLayer('hyttspar-egen-line')) {
      try {
        map.addLayer({
          id: 'hyttspar-egen-line', type: 'line', source: 'hyttspar-egen-source',
          // Eget spår (idag, live): rollens dämpade färg (sätts av rollfärg-effekten), låg opacitet — många passeringar blir tätare, aldrig en klump.
          paint: { 'line-color': kartSpar('egen').farg, 'line-opacity': kartSpar('egen').opacitet as any, 'line-width': kartSpar('egen').bredd },
          layout: { 'line-cap': 'round', 'line-join': 'round', 'visibility': 'none' },
        });
      } catch (e) { console.error('[Hyttspår] line:', e); }
    }
    // HYTTSPÅR steg 2: ANDRAS spår (andra maskinens körspår) — LILA, skilt från eget (grönt) och
    // skördarstråk (blått). Data via uppdatera-tryck. Whitelistat via 'hyttspar-'-prefixet. Default dold.
    if (!map.getSource('hyttspar-andras-source')) {
      try { map.addSource('hyttspar-andras-source', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } }); }
      catch (e) { console.error('[Hyttspår] andras-source:', e); }
    }
    if (!map.getLayer('hyttspar-andras-casing')) {
      try {
        map.addLayer({
          id: 'hyttspar-andras-casing', type: 'line', source: 'hyttspar-andras-source',
          paint: { 'line-color': kartSpar('andras').kantFarg, 'line-opacity': kartSpar('andras').kantOpacitet as any, 'line-width': kartSpar('andras').kantBredd, 'line-blur': kartSpar('andras').kantSudd },
          layout: { 'line-cap': 'round', 'line-join': 'round', 'visibility': 'none' },
        });
      } catch (e) { console.error('[Hyttspår] andras-casing:', e); }
    }
    if (!map.getLayer('hyttspar-andras-line')) {
      try {
        map.addLayer({
          id: 'hyttspar-andras-line', type: 'line', source: 'hyttspar-andras-source',
          // Den ANDRES roll: motpartens dämpade färg (sätts av rollfärg-effekten). Färgen är absolut per roll — aldrig relativ till vem som kör.
          paint: { 'line-color': kartSpar('andras').farg, 'line-opacity': kartSpar('andras').opacitet as any, 'line-width': kartSpar('andras').bredd },
          layout: { 'line-cap': 'round', 'line-join': 'round', 'visibility': 'none' },
        });
      } catch (e) { console.error('[Hyttspår] andras-line:', e); }
    }
    // PLANERINGSVYNS hyttspår (EJ körvy): skotarens + skördarens riktiga körspår ritas i den vanliga
    // planeringskartan när objekt är valt. Egna lager (planspar-*) — matchar INTE körvyns 'hyttspar-'-
    // whitelist → döljs automatiskt i körvyn (som har egen egen/hist/andras-visning). Samma Apple-Maps-
    // stil (ljus casing + zoom-interp-bredd) som körvyns lager; färg per roll (skotare turkos, skördare lila).
    for (const roll of ['skordare', 'skotare'] as const) {
      const src = `planspar-${roll}-source`;
      const st = kartSpar('plan');
      if (!map.getSource(src)) {
        try { map.addSource(src, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } }); }
        catch (e) { console.error(`[Planspår] ${roll}-source:`, e); }
      }
      if (!map.getLayer(`planspar-${roll}-casing`)) {
        try {
          map.addLayer({
            id: `planspar-${roll}-casing`, type: 'line', source: src,
            paint: { 'line-color': st.kantFarg, 'line-opacity': st.kantOpacitet as any, 'line-width': st.kantBredd, 'line-blur': st.kantSudd },
            layout: { 'line-cap': 'round', 'line-join': 'round', 'visibility': 'none' },
          });
        } catch (e) { console.error(`[Planspår] ${roll}-casing:`, e); }
      }
      if (!map.getLayer(`planspar-${roll}-line`)) {
        try {
          map.addLayer({
            id: `planspar-${roll}-line`, type: 'line', source: src,
            paint: { 'line-color': st.farg, 'line-opacity': st.opacitet as any, 'line-width': st.bredd },
            layout: { 'line-cap': 'round', 'line-join': 'round', 'visibility': 'none' },
          });
        } catch (e) { console.error(`[Planspår] ${roll}-line:`, e); }
      }
    }
    // VIT MITTLINJE (lib/sparStil MITTLINJE_*): ovanpå skördarens stråk där skotaren kört (featurens `klar`, lib/korsparKlart). En per källa som kan bära skördarens stråk.
    for (const [id, src] of [['planspar-skordare-mitt', 'planspar-skordare-source'], ['hyttspar-egen-mitt', 'hyttspar-egen-source'], ['hyttspar-hist-mitt', 'hyttspar-hist-source'], ['hyttspar-andras-mitt', 'hyttspar-andras-source']] as const) {
      if (map.getLayer(id) || !map.getSource(src)) continue;
      try {
        map.addLayer({
          id, type: 'line', source: src, filter: MITTLINJE_FILTER as any,
          paint: { 'line-color': MITTLINJE_FARG, 'line-opacity': MITTLINJE_OPACITET as any, 'line-width': MITTLINJE_BREDD as any },
          layout: { 'line-cap': 'round', 'line-join': 'round', 'visibility': 'none' },
        });
      } catch (e) { console.error(`[Spår] ${id}:`, e); }
    }
    // Lagrens ordning (hyttspår under traktgräns och vägar, symboler över vägarna …) läggs av lib/lagerOrdning — en tabell för alla vyer, inte moveLayer-anrop här och där.
    console.log('[Körvy] immersion-layers setup klar');
}
