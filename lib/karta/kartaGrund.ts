// Flyttad ur components/planering/PlannerKarna.tsx (uppdelningen, steg 2B-4) — ordagrant, ingen ändring av innehållet.
// Kartans grund: alla källor och lager som läggs när kartan är klar (handleMapReady i PlannerPage). Sidan äger kartinstansen, refarna och
// `setMapLibreReady`; den här funktionen lägger bara källor, lager och bilder. Golden-test: `kartaGrund.golden.test.ts` mot
// `__fixtures__/kartaGrund_golden.json` (alla anrop mot kartan i ordning, inspelade ur originalkoden före flytten).
import { VAG_SORT_KEY } from '../lagerOrdning'
import { ragangKallor, ragangLager, lmGransLager, forstaVektorLagerId, TRAKTGRANS_BREDD, TRAKTGRANS_KANT_BREDD, TRAKTGRANS_KANT_FARG } from '../fastighetsgransKarta'
import { FARG_FARA, FARG_KULTUR, FARG_NATUR, FARG_STENMUR } from '../larm/grupper'
import { GROT_FARG } from '../tradslag'
import { TRAFF_RADIE_PX } from '../egenkontrollTryck'
import { FORBJUDNA_ZONTYPER, HANSYNSYTA_FILTER, OVRIGT_YTA_FILTER, OVRIGT_YTA_STIL, SNEDSTRECK_GRUPPER, VIDA_ETIKETT, YTA_ETIKETT, YTA_ETIKETT_STIL, YTA_ETIKETT_STORLEK, snedstreckBild, snedstreckId } from '@/lib/ytaStil'
import { FOKUS_HATCH_OPACITET, fokusEtikettFilter, fokusOpacitet } from '@/lib/fokusTrakt'
import { vagBandPaint, VAG_BAND_KALLA, VAG_BAND_LAGER } from '../vagRisk'
import { raaLinjeLager, raaPunktLager } from '../raaStil'
import { TRAKT_FYLL_OPACITET } from '../kartTona'
import { BASVAG_FARG_UTTRYCK, BASVAG_UTAN_FARG } from '../basvag'
import { BACKVAG_STRECK_FARGER } from '../backvag'
import { backvagIkonNamn, backvagStreckLager, ritaBackvagStreck, kraftledningLager, ritaStolpeIkon, KRAFTLEDNING_STOLPE_BILD, BASVAG_STRECK_DASH, BASVAG_STRECK_LAYOUT, VAG_KANT_FARG, arStickvag, forstaVagLagerId, NATURVARD_BREDD, NATURVARD_KANT_BREDD, dikeLager, LEGEND, ritaPilIkon } from '../kartstil'
import { LINJE_TRAFF_PX } from '../linjeTryck'
import { TYP } from '../design/tokens'
import { korBredd, korFarg, korPunktLager, korPilAnimLager, korSkenLager, KOR_OPACITET, KOR_INTE_KLAR, KOR_KALLA, KOR_PIL_ANIM_KALLA, KOR_PIL_BILD, KOR_PIL_FARG } from '../korordningKarta'
import { TRAD_KALLA, TRAD_BILD, TRAD_BILD_VALD, TRAD_BILD_MATT, ritaTradBild, tradLager } from '../fallTrad'
import { TVATRYCK_KALLA, tvaTryckLager } from '../tvaTryck'
import { laggLinjeRedigeringLager } from '../hooks/useLinjeRedigering'
import { KORUPP_KALLA, KORUPP_SPETS_BILD, KORUPP_SPETS_MATT, korUppLager, ritaSpetsBild } from '../korUpp'
import { UTANFOR_TON_FARG, UTANFOR_TON_OPACITET, UTANFOR_TON_LAGER, UTANFOR_TON_KALLA, INGEN_TON } from '../traktTon'
import { KLART_FARG, KLART_YTA_KANT_BREDD, KLART_YTA_KANT_OPACITET, KLART_KALLA, KLART_KANT_LAGER, INGA_YTOR } from '../kartKlart'
import { lagerMaxZoom } from '@/lib/lagerRutor'
import { markerIconDefs, loadMarkerImageForMaplibre, loadMarkerCanvas, canvasToMapLibreImage } from '@/lib/marker-icons'
import { RAA_BILDER, ritaRaaIkon } from '../raaIkon'
import { kommentarTecken, laggTillTeckenBilder, teckenHornLager, teckenFriLager, teckenTraffLager, TECKEN_KALLA } from '../kommentarTecken'
import { markersLayerSpec, markersPrickSpec, markersHitSpec, markersKorvyLabelSpec } from './markorLager'
import { BLOTT_ORD_FRAN_ZOOM, laggTillHogPrickar } from './hogLager'
import { Point, Marker } from './typer'

export function laggTillKartaGrund(map: any, mapType: string): void {
    // === GeoJSON Sources för linjer, zoner och ritning ===
    map.addSource('lines-source', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addSource('backvag-source', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });   // dubbla tvärstreck i hinderänden av en backväg (lib/backvag)
    map.addSource('zones-source', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addSource('zones-etikett-source', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });   // en etikettpunkt per zon (zone-label)
    map.addSource('drawing-source', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addSource('drawing-points-source', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addSource(VAG_BAND_KALLA, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });

    // === Zone layers (zoom-interpolerade bredder) ===
    const zoneWidth = ['interpolate', ['linear'], ['zoom'], 10, 1.5, 13, 3, 15, 5, 17, 6] as any;
    const zoneCasingWidth = ['interpolate', ['linear'], ['zoom'], 10, 3, 13, 5, 15, 7, 17, 8] as any;
    // Gallringszoner talar genom FYLLNINGEN (0.75) — kanten är TYST (ingen streckning; dash = linjernas
    // alfabet: boundary/dike/nature/stonewall → casing + vit dash filtreras BORT för gallring). Löv/björk
    // är VIT även här (samma färgspråk överallt) → synligheten bärs av en BRED mörkgrå ram (edgeColor
    // #4d4b45, ~2.5× tall/gran) som håller FORMEN där färgen möter kartvitt. Tall/gran = sin mörka nyans,
    // tunn kant. Knivskarpa miter-hörn.
    //
    // VIKTIGT (bugg #449, hittad via riktig MapLibre-render): kanten ligger i TRE lager, inte ett.
    // MapLibre tillåter BARA EN zoom-baserad interpolate per uttryck — ett enda zone-outline med
    // ['case', … zoomInterpolateLov, zoomInterpolateGallring, zoomInterpolateZoneWidth] AVVISAS tyst
    // ("Only one zoom-based interpolate subexpression may be used") → kanten renderades ALDRIG. Därför:
    // icke-gallring behåller sitt lager (zoneWidth), och gallring får två egna lager (löv bred / tall+gran
    // tunn), var och en med EN interpolate. Övriga zoner (wet/steep/…) HELT oförändrade.
    const GALLRING_FILL_OPACITY = 0.75;
    const zoneOutlineWidthGallring = ['interpolate', ['linear'], ['zoom'], 10, 1.2, 13, 1.8, 15, 2.4, 17, 3] as any; // tall/gran: tunn kant
    const zoneOutlineWidthLov = ['interpolate', ['linear'], ['zoom'], 10, 3, 13, 4.5, 15, 6, 17, 7.5] as any; // löv: bred ram (~2.5×) bär den vita ytan
    const gallringCase = (gallringVal: any, defaultVal: any) => ['case', ['==', ['get', 'zoneType'], 'gallring'], gallringVal, defaultVal] as any;
    const ejGallring = ['!=', ['get', 'zoneType'], 'gallring'] as any; // casing/dash/outline för ALLA UTOM gallring
    const gallringLov = ['all', ['==', ['get', 'zoneType'], 'gallring'], ['==', ['get', 'tradslag'], 'lov']] as any;
    const gallringEjLov = ['all', ['==', ['get', 'zoneType'], 'gallring'], ['!=', ['get', 'tradslag'], 'lov']] as any;
    // SKOTAD YTA = klart = grått (Kartan lugnare, lib/kartKlart): de sparade skotningsuttagens polygoner ritas som en tunn grå KANT under alla ytor, vägar och symboler — ingen fyllning, fotot inne i trakten gråas aldrig ner.
    // Prefixet 'klart-' står i körvyns KEEP_PREFIX. Datan läses av en egen effekt (skotning_uttag.polygon_coords); läsfel = ingen grå yta, aldrig en påhittad.
    map.addSource(KLART_KALLA, { type: 'geojson', data: INGA_YTOR as any });
    map.addLayer({ id: KLART_KANT_LAGER, type: 'line', source: KLART_KALLA, paint: { 'line-color': KLART_FARG, 'line-width': KLART_YTA_KANT_BREDD, 'line-opacity': KLART_YTA_KANT_OPACITET }, layout: { 'line-join': 'round' } });
    map.addLayer({ id: 'zone-fill', type: 'fill', source: 'zones-source', paint: { 'fill-color': ['get', 'color'], 'fill-opacity': gallringCase(GALLRING_FILL_OPACITY, 0.2) } });
    // Ytor man inte får köra in i (Hänsyn, Fornlämning, Ej framkomlig) snedstreckas i gruppens färg; övriga är heldragna (lib/ytaStil).
    for (const grupp of SNEDSTRECK_GRUPPER) {
      if (!map.hasImage(snedstreckId(grupp))) map.addImage(snedstreckId(grupp), snedstreckBild(grupp));
      map.addLayer({ id: `zone-hatch-${grupp}`, type: 'fill', source: 'zones-source', filter: ['in', ['get', 'zoneType'], ['literal', FORBJUDNA_ZONTYPER(grupp)]], paint: { 'fill-pattern': snedstreckId(grupp) } });
    }
    map.addLayer({ id: 'zone-outline-casing', type: 'line', source: 'zones-source', filter: ejGallring, paint: { 'line-color': 'rgba(0,0,0,0.6)', 'line-width': zoneCasingWidth }, layout: { 'line-cap': 'round', 'line-join': 'miter' } });
    map.addLayer({ id: 'zone-outline', type: 'line', source: 'zones-source', filter: ejGallring, paint: { 'line-color': ['get', 'color'], 'line-width': zoneWidth }, layout: { 'line-cap': 'round', 'line-join': 'miter' } });
    map.addLayer({ id: 'zone-outline-gallring', type: 'line', source: 'zones-source', filter: gallringEjLov, paint: { 'line-color': ['get', 'edgeColor'], 'line-width': zoneOutlineWidthGallring }, layout: { 'line-cap': 'round', 'line-join': 'miter' } });
    map.addLayer({ id: 'zone-outline-gallring-lov', type: 'line', source: 'zones-source', filter: gallringLov, paint: { 'line-color': ['get', 'edgeColor'], 'line-width': zoneOutlineWidthLov }, layout: { 'line-cap': 'round', 'line-join': 'miter' } });
    // Ingen vit streckning på ytkanten: ytans färg kommer ur färggruppen (lib/larm/grupper) och en vit streckning lade sig över den (Hänsyn läste vit i stället för grön).
    // Zon-etikett: namnet mitt på ytan, i vanlig text. Blött heter "Risa" (instruktionen på EN blick); övriga varningsytor heter sitt namn, för att
    // Kulturmiljö och Fornlämning har samma brun (färggrupp Kultur) — färgen är aldrig ensam bärare. Gallringszonen har ingen etikett.
    // Placeras på polygonens punkt-på-ytan (symbol-placement 'point').
    map.addLayer({
      id: 'zone-label',
      type: 'symbol',
      source: 'zones-etikett-source',
      filter: ['in', ['get', 'zoneType'], ['literal', Object.keys(YTA_ETIKETT)]],
      layout: {
        'text-field': ['concat', ['match', ['get', 'zoneType'], ...Object.entries(YTA_ETIKETT).flat(), ''],
          ['case', ['==', ['to-string', ['coalesce', ['get', 'nr'], '']], ''], '', ['concat', ' ', ['to-string', ['get', 'nr']]]]],
        'text-font': ['Open Sans Semibold', 'Open Sans Regular', 'Arial Unicode MS Regular'],
        'text-size': YTA_ETIKETT_STORLEK as any,
        'text-allow-overlap': true,
        'text-ignore-placement': true,
        'symbol-placement': 'point',
        'text-anchor': 'center',
      },
      paint: {
        'text-color': YTA_ETIKETT_STIL.text,
        'text-halo-color': YTA_ETIKETT_STIL.kant,
        'text-halo-width': YTA_ETIKETT_STIL.kantBredd,
        // Blött-ordet först inzoomat (Martin 2026-11-06: ett ord är dyrt på kartan); strecken/ytan syns alltid. Övriga ytor som förut.
        'text-opacity': ['step', ['zoom'], ['case', ['==', ['get', 'zoneType'], 'wet'], 0, 1], BLOTT_ORD_FRAN_ZOOM, 1] as any,
      },
    });

    // === Line layers per type ===
    const lineTypeDefs = [
      { id: 'boundary', color: LEGEND.fara, color2: LEGEND.gul, striped: true },
      { id: 'mainRoad', color: LEGEND.vatten, color2: LEGEND.gul, striped: true },
      { id: 'sideRoadRed', color: LEGEND.fara },
      { id: 'sideRoadYellow', color: LEGEND.gul },
      { id: 'sideRoadBlue', color: LEGEND.vatten },
      // Naturvård: tunn, heldragen grön — ingen röd rand (rött betyder fara; Martin 2026-10-28: den röd/gröna linjen runt hänsyn såg ut som en fara).
      { id: 'nature', color: LEGEND.naturvard, solid: true, tunn: true },
      { id: 'ditch', color: LEGEND.dike, dike: true },
      { id: 'trail', color: LEGEND.vit, dashed: true },
      { id: 'stonewall', color: FARG_STENMUR, stonewall: true },
      { id: 'powerline', color: FARG_FARA, kraftledning: true },
    ];
    // Stolpe-bilden för ledningar (egna och Vidas): läggs en gång, före första ledningslagret.
    try {
      if (!map.hasImage(KRAFTLEDNING_STOLPE_BILD)) { const b = canvasToMapLibreImage(ritaStolpeIkon()); if (b) map.addImage(KRAFTLEDNING_STOLPE_BILD, b); }
    } catch (e) { console.error('[MapLibre] kraftledning-stolpe:', e); }
    lineTypeDefs.forEach((lt: any) => {
      // El-ledning som linje: ritas som en LEDNING (lib/kartstil kraftledningLager) — exakt som Vidas Kraftledning. Prefix 'line-' → med i körvyn.
      if (lt.id === 'powerline') {
        for (const l of kraftledningLager('lines-source', 'line-powerline', ['==', ['get', 'lineType'], 'powerline'], true)) map.addLayer(l);
        return;
      }
      // Dike: en fåra med vatten i (mörk kant, jordkant, fåra, smal blå vattenlinje) — lib/kartstil dikeLager, samma som egenkontrollens karta.
      if (lt.dike) {
        for (const l of dikeLager('lines-source', 'line-ditch-base', ['==', ['get', 'lineType'], 'ditch'])) map.addLayer(l);
        return;
      }
      // Stenmur: eget block-streckat utseende (butt-cap), skilt från generiska loopen. Kultur = brun (lib/larm/grupper) med mörk kant under
      // (samma färg i planering och körvy — ingen växling; kanten bär den mot ljus och mörk karta).
      if (lt.id === 'stonewall') {
        map.addLayer({
          id: 'line-stonewall-casing', type: 'line', source: 'lines-source',
          filter: ['==', ['get', 'lineType'], 'stonewall'],
          paint: { 'line-color': 'rgba(0,0,0,0.9)', 'line-opacity': 1, 'line-width': ['interpolate', ['linear'], ['zoom'], 5, 8, 8, 9, 11, 10, 13, 11, 15, 12, 17, 14] },   // = stenmurens bredd + STENMUR_KANT_EXTRA (5): kraftig kant
          layout: { 'line-cap': 'round', 'line-join': 'round' },
        });
        map.addLayer({
          id: 'line-stonewall-base', type: 'line', source: 'lines-source',
          filter: ['==', ['get', 'lineType'], 'stonewall'],
          paint: {
            'line-color': FARG_STENMUR,   // gruppens färg (Kultur, brun) — ingen egen nyans
            'line-width': ['interpolate', ['linear'], ['zoom'], 5, 3, 8, 4, 11, 5, 13, 6, 15, 7, 17, 9],
            'line-dasharray': [2, 0.85], // ~12/5 px vid ~6px bredd → läser som stenar på rad
          },
          layout: { 'line-cap': 'butt', 'line-join': 'miter' },
        });
        return;
      }
      const isBoundary = lt.id === 'boundary';
      const isTrail = lt.id === 'trail';
      const isMainRoad = lt.id === 'mainRoad';
      // Zoom-interpolerade linjebredder
      // Traktgräns: alltid tydlig — minst 4px vid utzoom
      // Traktgräns = Vidas traktdel: EN stil (TRAKTGRANS_BREDD / _KANT_*, samma som trakt-gr-*) — en justerad kopia och Vidas egen del ska inte se ut som två sorters traktgräns.
      const lw = isBoundary
        ? [...TRAKTGRANS_BREDD]
        : lt.tunn ? [...NATURVARD_BREDD]
        : ['interpolate', ['linear'], ['zoom'], 5, 2, 8, 2, 11, 3, 13, 4, 15, 6, 17, 7];
      const cwLw = isBoundary
        ? [...TRAKTGRANS_KANT_BREDD]
        : lt.tunn ? [...NATURVARD_KANT_BREDD]
        : ['interpolate', ['linear'], ['zoom'], 5, 4, 8, 4, 11, 5, 13, 6, 15, 8, 17, 9];
      // Mörk kant bakom varje linje. Vägarna (basväg och stickväg) behåller sin snitselfärg (röd/gul/blå, blå med gula streck) och får samma kraftiga mörka kant som
      // traktgräns och stig, så de syns mot det nedtonade fotot (Kartan lugnare). VAG_KANT_FARG bor i lib/kartstil.
      const casingColor = isBoundary ? TRAKTGRANS_KANT_FARG : (isMainRoad || isTrail || arStickvag(lt.id)) ? VAG_KANT_FARG : 'rgba(0,0,0,0.5)';
      // Körordning: en väg i ordningen ritas tunnare (nästa, kommande) eller grå och svagare (körd) — property `kor` på featuren (lib/korordningKarta).
      const arVag = isMainRoad || arStickvag(lt.id);
      map.addLayer({
        id: `line-${lt.id}-casing`, type: 'line', source: 'lines-source',
        filter: ['==', ['get', 'lineType'], lt.id],
        paint: { 'line-color': casingColor, 'line-width': (arVag ? korBredd(cwLw) : cwLw) as any },
        layout: { 'line-cap': 'round', 'line-join': 'miter', ...(arVag ? { 'line-sort-key': VAG_SORT_KEY } : {}) }   // nu-vägen överst bland vägarna av samma sort
      });
      map.addLayer({
        id: `line-${lt.id}-base`, type: 'line', source: 'lines-source',
        filter: ['==', ['get', 'lineType'], lt.id],
        paint: { 'line-color': arVag ? korFarg(isMainRoad ? (BASVAG_FARG_UTTRYCK as any) : lt.color) : (isMainRoad ? (BASVAG_FARG_UTTRYCK as any) : lt.color), 'line-width': (arVag ? korBredd(lw) : lw) as any, ...(arVag ? { 'line-opacity': KOR_OPACITET } : {}), ...(lt.dashed ? { 'line-dasharray': [3, 2] } : {}), ...(!lt.striped && !lt.dashed && !lt.solid ? { 'line-dasharray': [2.5, 1.5] } : {}) },
        layout: { 'line-cap': 'round', 'line-join': 'miter', ...(arVag ? { 'line-sort-key': VAG_SORT_KEY } : {}) }
      });
      if (lt.striped && lt.color2) {
        map.addLayer({
          id: `line-${lt.id}-stripe`, type: 'line', source: 'lines-source',
          // Basväg MED färg är heldragen i färgen: de gula strecken ritas bara på basväg utan färg (allt som ritades före färgvalet).
          filter: isMainRoad ? ['all', ['==', ['get', 'lineType'], lt.id], BASVAG_UTAN_FARG as any, KOR_INTE_KLAR] : ['==', ['get', 'lineType'], lt.id],
          // Blå/gul basväg: platta ändar + lika långa streck = hälften blått, hälften gult (kartstil.ts BASVAG_STRECK_*). Övriga randade linjer som förut.
          paint: { 'line-color': lt.color2, 'line-width': (isMainRoad ? korBredd(lw) : lw) as any, 'line-dasharray': isMainRoad ? [...BASVAG_STRECK_DASH] : [2, 2] },
          layout: (isMainRoad ? { ...BASVAG_STRECK_LAYOUT, 'line-sort-key': VAG_SORT_KEY } : { 'line-cap': 'round', 'line-join': 'miter' }) as any
        });
      }
    });

    // === Basväg RISA-delsträcka: blå (samma #3b82f6 som RISA-zonen) ovanpå vägen. ===
    // Prefix 'line-' → med i körvyns KEEP_PREFIX-whitelist, syns alltså i körvyn.
    // Martin 2026-11-02: blått utan kant försvann mot markfuktigheten och mot en blå/gul basväg. Nu: MÖRK KANT (täcker markfuktigheten just där), blått,
    // och vita TVÄRSTRECK som en kavling — "kör på ris" i vilken bakgrund som helst. Tvärstrecken är en bred linje med korta streck (butt-ändar).
    map.addLayer({
      id: 'line-mainroad-risa-kant', type: 'line', source: 'lines-source',
      filter: ['==', ['get', 'isRisa'], true],
      paint: { 'line-color': 'rgba(0,0,0,0.9)', 'line-width': ['interpolate', ['linear'], ['zoom'], 5, 5, 11, 7, 13, 9, 15, 12, 17, 14] as any },
      layout: { 'line-cap': 'round', 'line-join': 'miter' },
    });
    map.addLayer({
      id: 'line-mainroad-risa', type: 'line', source: 'lines-source',
      filter: ['==', ['get', 'isRisa'], true],
      paint: { 'line-color': '#3b82f6', 'line-width': ['interpolate', ['linear'], ['zoom'], 5, 2, 11, 3, 13, 4, 15, 6, 17, 7] as any },
      layout: { 'line-cap': 'round', 'line-join': 'miter' },
    });
    map.addLayer({
      id: 'line-mainroad-risa-streck', type: 'line', source: 'lines-source',
      filter: ['==', ['get', 'isRisa'], true],
      paint: { 'line-color': '#ffffff', 'line-width': ['interpolate', ['linear'], ['zoom'], 5, 4, 11, 6, 13, 8, 15, 11, 17, 13] as any, 'line-dasharray': [0.25, 1.25] },
      layout: { 'line-cap': 'butt', 'line-join': 'miter' },
    });
    // Basvägen har INGEN fast etikett på kartan (Kartan lugnare, 2026-10-24): nummer och längd ("Basväg 3 röd · 640 m") visas först när man trycker på vägen (markeringskortet).
    // Den fasta texten på kartan är bara namnet inne i ytor (HÄNSYN 3, RISA …) och avläggets nummer.

    // === Backväg: DUBBLA tvärstreck (‖) i hinderänden, i vägens egen färg med mörk kant. Vägen själv rörs inte. ===
    // Prefix 'line-' → med i körvyns KEEP_PREFIX-whitelist, syns alltså i körvyn och skotarläget. Klipps inte på zoom (SYMBOL_UNDANTAG): det är en del av linjen.
    try {
      for (const f of BACKVAG_STRECK_FARGER) {
        const namn = backvagIkonNamn(f);
        const bild = map.hasImage(namn) ? null : canvasToMapLibreImage(ritaBackvagStreck(f));
        if (bild) map.addImage(namn, bild);
      }
      map.addLayer(backvagStreckLager('backvag-source', 'line'));
    } catch (e) { console.error('[MapLibre] line-backvag error:', e); }

    // === Körordning: skenet under vägarna (nu) + pilar, siffra och "m kvar" i EN punktkälla. Prefix 'line-' → med i körvyns whitelist; klipps inte på zoom (SYMBOL_UNDANTAG). ===
    try {
      if (!map.getSource(KOR_KALLA)) map.addSource(KOR_KALLA, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      if (!map.hasImage(KOR_PIL_BILD)) { const b = canvasToMapLibreImage(ritaPilIkon(KOR_PIL_FARG)); if (b) map.addImage(KOR_PIL_BILD, b); }
      map.addLayer(korSkenLager('lines-source'), forstaVagLagerId(map.getStyle().layers.map((l: any) => l.id)));
      for (const l of korPunktLager()) map.addLayer(l);
      // De glidande pilarna (körvyn) har en EGEN källa: platserna skrivs en gång per väg och klockan (lib/korPilAnim) flyttar bara vilka som syns — kartan läser ingen ny data.
      if (!map.getSource(KOR_PIL_ANIM_KALLA)) map.addSource(KOR_PIL_ANIM_KALLA, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      map.addLayer(korPilAnimLager());
    } catch (e) { console.error('[MapLibre] körordning error:', e); }

    // === Fällträd (liggande träd = fällriktning) och kör upp och backa (vit dubbelpil). Prefix 'line-' → med i körvyns whitelist. Bilderna har pixelRatio 2 (skarpa). ===
    try {
      for (const k of [TRAD_KALLA, KORUPP_KALLA, TVATRYCK_KALLA]) if (!map.getSource(k)) map.addSource(k, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      const laggBild = (namn: string, canvas: HTMLCanvasElement, pixelRatio: number) => { if (map.hasImage(namn)) return; const b = canvasToMapLibreImage(canvas); if (b) map.addImage(namn, b, { pixelRatio }); };
      laggBild(TRAD_BILD, ritaTradBild(false), TRAD_BILD_MATT.pixelRatio);
      laggBild(TRAD_BILD_VALD, ritaTradBild(true), TRAD_BILD_MATT.pixelRatio);
      laggBild(KORUPP_SPETS_BILD, ritaSpetsBild(), KORUPP_SPETS_MATT.pixelRatio);
      for (const l of [...korUppLager(), ...tradLager(), ...tvaTryckLager()]) if (!map.getLayer(l.id)) map.addLayer(l);
    } catch (e) { console.error('[MapLibre] fällträd/kör upp error:', e); }

    // === Redigera linjer (sudda, förläng, koppla ihop): ändhandtag, spöken (dolda delar av Vidas linjer) och förhandsvisningen medan man drar. Prefix 'line-linjered-'. ===
    try { laggLinjeRedigeringLager(map); } catch (e) { console.error('[MapLibre] redigera linjer error:', e); }

    // === Fotspår-ikon för stig/led (symbol-placement: 'line') ===
    {
      const fpSize = 24;
      const fpSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${fpSize}" height="${fpSize}" viewBox="0 0 24 24">
        <ellipse cx="12" cy="16" rx="4" ry="6" fill="#ffffff"/>
        <ellipse cx="8" cy="8" rx="1.6" ry="2" fill="#ffffff"/>
        <ellipse cx="10.5" cy="7" rx="1.4" ry="1.8" fill="#ffffff"/>
        <ellipse cx="13.5" cy="7" rx="1.4" ry="1.8" fill="#ffffff"/>
        <ellipse cx="16" cy="8" rx="1.6" ry="2" fill="#ffffff"/>
      </svg>`;
      const fpImg = new Image();
      fpImg.onload = () => {
        try {
          const c = document.createElement('canvas');
          c.width = fpSize; c.height = fpSize;
          const ctx = c.getContext('2d');
          if (ctx) ctx.drawImage(fpImg, 0, 0, fpSize, fpSize);
          const mapImg = canvasToMapLibreImage(c);
          if (mapImg && !map.hasImage('footprint-icon')) {
            map.addImage('footprint-icon', mapImg);
            map.addLayer({
              id: 'trail-footprints', type: 'symbol', source: 'lines-source',
              filter: ['==', ['get', 'lineType'], 'trail'],
              layout: {
                'icon-image': 'footprint-icon',
                'icon-size': ['interpolate', ['linear'], ['zoom'], 8, 0.4, 13, 0.7, 15, 1.0, 17, 1.2],
                'symbol-placement': 'line',
                'symbol-spacing': 50,
                'icon-allow-overlap': true,
                'icon-rotation-alignment': 'map',
                'icon-pitch-alignment': 'map',
              },
              paint: { 'icon-opacity': 0.9 },
            });
            console.log('[MapLibre] Footprint icon + layer added for trail');
          }
        } catch (e) { console.error('[MapLibre] Footprint icon error:', e); }
      };
      fpImg.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(fpSvg);
    }

    // === Line hitbox layer ===
    // Osynlig träffyta: LINJE_TRAFF_PX (44 px) bred oavsett hur tunn linjen ritas (lib/linjeTryck).
    map.addLayer({ id: 'line-hitbox', type: 'line', source: 'lines-source', paint: { 'line-color': 'rgba(0,0,0,0)', 'line-width': LINJE_TRAFF_PX } });

    // KÖRVY emphasis: vit halo under linjer inom 200m, 2× width. Default dold.
    try {
      map.addLayer({
        id: 'lines-korvy-emphasis',
        type: 'line',
        source: 'lines-source',
        filter: ['==', ['get', 'nearby'], true],
        paint: {
          'line-color': '#fff',
          'line-opacity': 0.55,
          'line-width': ['interpolate', ['linear'], ['zoom'], 14, 6, 17, 12, 19, 18],
          'line-blur': 2,
        },
        layout: { 'line-cap': 'round', 'line-join': 'round', 'visibility': 'none' },
      });
    } catch (e) {
      console.error('[MapLibre] lines-korvy-emphasis error:', e);
    }
    // Försök att flytta emphasis under första line-base så den ligger som halo bakom linjer
    try {
      const layers = map.getStyle()?.layers || [];
      const firstLineBase = layers.find((l: any) => /^line-.*-base$/.test(l.id));
      if (firstLineBase && map.getLayer('lines-korvy-emphasis')) {
        map.moveLayer('lines-korvy-emphasis', firstLineBase.id);
      }
    } catch { /* layers not ready */ }

    // === Vägvarning: ETT brett, halvgenomskinligt band över vägen i riskbedömningens färg (lib/vagRisk) — orange = ej riskbedömd, rött = hög risk, inget band vid låg risk.
    // Bredden är i meter (inte en tunn linje, så det inte förväxlas med traktgränsen). ⚠ (ej bedömd/hög risk) ritas som markör PÅ vägen; traktgränsen har ingen egen varning längre.
    map.addLayer({ id: VAG_BAND_LAGER, type: 'line', source: VAG_BAND_KALLA, paint: vagBandPaint() as any, layout: { 'line-cap': 'round', 'line-join': 'round' } });

    // === Drawing preview layers ===
    map.addLayer({ id: 'drawing-fill', type: 'fill', source: 'drawing-source', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': '#7cba3f', 'fill-opacity': 0.15 } });
    map.addLayer({ id: 'drawing-glow', type: 'line', source: 'drawing-source', paint: { 'line-color': '#7cba3f', 'line-width': 12, 'line-opacity': 0.3, 'line-blur': 4 }, layout: { 'line-cap': 'round', 'line-join': 'miter' } });
    map.addLayer({ id: 'drawing-line', type: 'line', source: 'drawing-source', paint: { 'line-color': '#7cba3f', 'line-width': 4 }, layout: { 'line-cap': 'round', 'line-join': 'miter' } });
    map.addLayer({ id: 'drawing-points-layer', type: 'circle', source: 'drawing-points-source', paint: { 'circle-radius': 6, 'circle-color': '#fff', 'circle-stroke-color': '#7cba3f', 'circle-stroke-width': 2 } });
    // Streckad stängningslinje (sista→första punkt)
    map.addSource('drawing-close-source', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({ id: 'drawing-close-line', type: 'line', source: 'drawing-close-source', paint: { 'line-color': '#7cba3f', 'line-width': 3, 'line-dasharray': [4, 4], 'line-opacity': 0.6 }, layout: { 'line-cap': 'round', 'line-join': 'round' } });

    // Mätverktyg (avstånd + yta) — geo-låst geometri, MapLibre projicerar per frame.
    map.addSource('measure-source', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addSource('arrows-source', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({ id: 'measure-fill', type: 'fill', source: 'measure-source', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': '#0a84ff', 'fill-opacity': 0.18 } });
    map.addLayer({ id: 'measure-line', type: 'line', source: 'measure-source', filter: ['!=', ['geometry-type'], 'Point'], paint: { 'line-color': '#0a84ff', 'line-width': 4 }, layout: { 'line-cap': 'round', 'line-join': 'round' } });
    map.addLayer({ id: 'measure-vertices', type: 'circle', source: 'measure-source', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 5, 'circle-color': '#fff', 'circle-stroke-color': '#0a84ff', 'circle-stroke-width': 3 } });
    // Etikett i figuren (körvyns Mät/Rita): "0,89 ha" mitt i ytan, "384 m" mitt på linjen. En BILD per text (pillen i appens typsnitt,
    // sitter i figuren även i 3D-terräng — se lib/figurEtikettBild.ts). Egen punktkälla, uppdateras medan man ritar.
    map.addSource('figur-etikett-source', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({ id: 'figur-etikett', type: 'symbol', source: 'figur-etikett-source', layout: { 'icon-image': ['get', 'bild'], 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-pitch-alignment': 'viewport', 'icon-rotation-alignment': 'viewport' } });

    // === WMS overlay sources + layers ===
    const wmsLayerDefs = [
      { id: 'nyckelbiotoper', tiles: ['/api/wms-proxy?layer=nyckelbiotoper&bbox={bbox-epsg-3857}&width=256&height=256'] },
      { id: 'naturvarde', tiles: ['https://geodpags.skogsstyrelsen.se/arcgis/services/Geodataportal/GeodataportalVisaObjektnaturvarde/MapServer/WmsServer?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=Objektnaturvarde_Skogsstyrelsen&STYLES=&FORMAT=image/png&TRANSPARENT=true&SRS=EPSG:3857&BBOX={bbox-epsg-3857}&WIDTH=256&HEIGHT=256'] },
      { id: 'sumpskog', tiles: ['/api/wms-proxy?layer=sumpskog&bbox={bbox-epsg-3857}&width=256&height=256'] },
      { id: 'wetlands', tiles: ['https://geodpags.skogsstyrelsen.se/arcgis/services/Geodataportal/GeodataportalVisaSumpskog/MapServer/WmsServer?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=Sumpskog_Skogsstyrelsen&STYLES=&FORMAT=image/png&TRANSPARENT=true&SRS=EPSG:3857&BBOX={bbox-epsg-3857}&WIDTH=256&HEIGHT=256'] },
      { id: 'biotopskydd', tiles: ['/api/wms-proxy?layer=biotopskydd&bbox={bbox-epsg-3857}&width=256&height=256'] },
      { id: 'naturvardsavtal', tiles: ['https://geodpags.skogsstyrelsen.se/arcgis/services/Geodataportal/GeodataportalVisaNaturvardsavtal/MapServer/WmsServer?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=Naturvardsavtal_Skogsstyrelsen&STYLES=&FORMAT=image/png&TRANSPARENT=true&SRS=EPSG:3857&BBOX={bbox-epsg-3857}&WIDTH=256&HEIGHT=256'] },
      { id: 'skoghistoria', tiles: ['https://geodpags.skogsstyrelsen.se/arcgis/services/Geodataportal/GeodataportalVisaSkoghistoria/MapServer/WmsServer?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=SkoghistoriaYta_Skogsstyrelsen,SkoghistoriaLinje_Skogsstyrelsen,SkoghistoriaPunkt_Skogsstyrelsen&STYLES=&FORMAT=image/png&TRANSPARENT=true&SRS=EPSG:3857&BBOX={bbox-epsg-3857}&WIDTH=256&HEIGHT=256'] },
      { id: 'avverkningsanmalan', tiles: ['https://geodpags.skogsstyrelsen.se/arcgis/services/Geodataportal/GeodataportalVisaAvverkningsanmalan/MapServer/WmsServer?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=Avverkningsanmalan_Skogsstyrelsen&STYLES=&FORMAT=image/png&TRANSPARENT=true&SRS=EPSG:3857&BBOX={bbox-epsg-3857}&WIDTH=256&HEIGHT=256'] },
      { id: 'utfordavverkning', tiles: ['https://geodpags.skogsstyrelsen.se/arcgis/services/Geodataportal/GeodataportalVisaUtfordavverkning/MapServer/WmsServer?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=UtfordAvverkning_Skogsstyrelsen&STYLES=&FORMAT=image/png&TRANSPARENT=true&SRS=EPSG:3857&BBOX={bbox-epsg-3857}&WIDTH=256&HEIGHT=256'] },
      { id: 'fornlamningar', tiles: ['/api/wms-proxy?layer=raa_lamningar&bbox={bbox-epsg-3857}&width=256&height=256'] },
      { id: 'naturreservat', tiles: ['/api/wms-proxy?layer=naturreservat&bbox={bbox-epsg-3857}&width=256&height=256'] },
      { id: 'natura2000', tiles: ['/api/wms-proxy?layer=natura2000&bbox={bbox-epsg-3857}&width=256&height=256'] },
      { id: 'vattenskydd', tiles: ['/api/wms-proxy?layer=vattenskydd&bbox={bbox-epsg-3857}&width=256&height=256'] },
      { id: 'oversvamning', tiles: ['https://inspire.msb.se/oversvamning/wms?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=NZ_Oversvamning_100,NZ_Oversvamning_200,NZ_Oversvamning_BHF&STYLES=&FORMAT=image/png&TRANSPARENT=true&SRS=EPSG:3857&BBOX={bbox-epsg-3857}&WIDTH=256&HEIGHT=256'] },
      { id: 'jordarter', tiles: ['https://maps3.sgu.se/geoserver/jord/ows?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=jord:SE.GOV.SGU.JORD.GRUNDLAGER.25K&STYLES=&FORMAT=image/png&TRANSPARENT=true&SRS=EPSG:3857&BBOX={bbox-epsg-3857}&WIDTH=256&HEIGHT=256'] },
      { id: 'barighet', tiles: ['https://geo-netinfo.trafikverket.se/mapservice/wms.axd/NetInfo_1_8?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=Barighet&STYLES=&FORMAT=image/png&TRANSPARENT=true&SRS=EPSG:3857&BBOX={bbox-epsg-3857}&WIDTH=256&HEIGHT=256'] },
      { id: 'kraftledningar', tiles: ['/api/wms-proxy?layer=kraftledningar&bbox={bbox-epsg-3857}&width=256&height=256'] },
      { id: 'sks_markfuktighet', tiles: ['/api/wms-proxy?layer=sks_markfuktighet&bbox={bbox-epsg-3857}&width=256&height=256'] },
      { id: 'sks_diken', tiles: ['/api/wms-proxy?layer=sks_diken&bbox={bbox-epsg-3857}&width=256&height=256'], opacity: 0.9 },
      { id: 'sks_virkesvolym', tiles: ['/api/wms-proxy?layer=sks_virkesvolym&bbox={bbox-epsg-3857}&width=256&height=256'] },
      { id: 'sks_tradhojd', tiles: ['/api/wms-proxy?layer=sks_tradhojd&bbox={bbox-epsg-3857}&width=256&height=256'] },
      { id: 'sks_lutning', tiles: ['/api/wms-proxy?layer=sks_lutning&bbox={bbox-epsg-3857}&width=256&height=256'] },
      { id: 'sks_gallringsindex', tiles: ['/api/wms-proxy?layer=sks_gallringsindex&bbox={bbox-epsg-3857}&width=256&height=256'] },
      // Lantmäteriet
      { id: 'lm_skuggning', tiles: ['/api/wms-proxy?layer=lm_skuggning&bbox={bbox-epsg-3857}&width=256&height=256'], opacity: 0.35 },
      { id: 'lm_ortofoto', tiles: ['/api/wms-proxy?layer=lm_ortofoto&bbox={bbox-epsg-3857}&width=256&height=256'], opacity: 1.0 },
      { id: 'lm_ortofoto_ir', tiles: ['/api/wms-proxy?layer=lm_ortofoto_ir&bbox={bbox-epsg-3857}&width=256&height=256'], opacity: 1.0 },
      { id: 'nmd_tradslag', tiles: ['/api/wms-proxy?layer=nmd_tradslag&bbox={bbox-epsg-3857}&width=256&height=256'], opacity: 0.65 },
      { id: 'hydrografi', tiles: ['https://geodpags.skogsstyrelsen.se/arcgis/services/Geodataportal/GeodataportalVisaFlodesackumulation/MapServer/WmsServer?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=Vattenyta,Fl%C3%B6desackumulation__70ha41670,Fl%C3%B6desackumulation_20ha-70ha48822,Fl%C3%B6desackumulation_10ha-20ha19752&STYLES=&FORMAT=image/png&TRANSPARENT=true&SRS=EPSG:3857&BBOX={bbox-epsg-3857}&WIDTH=256&HEIGHT=256'], opacity: 0.7 },
    ];
    wmsLayerDefs.forEach((def: { id: string; tiles: string[]; maxzoom?: number; opacity?: number }) => {
      try {
        const sourceOpts: any = { type: 'raster', tiles: def.tiles, tileSize: 256 };
        // Tak på zoomen (lib/lagerRutor): ett lager hämtas aldrig skarpare än det är — färre rutor att hämta i maskinen, och de återanvänds när man zoomar in.
        const tak = lagerMaxZoom(def.id);
        if (tak != null) sourceOpts.maxzoom = tak;
        map.addSource(`wms-${def.id}`, sourceOpts);
        map.addLayer({ id: `wms-layer-${def.id}`, type: 'raster', source: `wms-${def.id}`, paint: { 'raster-opacity': def.opacity ?? 0.7 }, layout: { visibility: 'none' } }, 'zone-fill');
        console.log(`[MapLibre] WMS layer created: wms-layer-${def.id}`);
      } catch (e) { console.error(`[MapLibre] WMS ${def.id} error:`, e); }
    });

    // Fastighetsgräns från Lantmäteriet (när Vida inte levererat fastighetsytor): SAMMA stil som Vidas rågång — vit kärna med mörk kant (lib/fastighetsgransKarta lmGransLager).
    // Kanten ligger under kärnan; båda börjar osynliga och styrs av lagret "Fastighetsgränser" (effekten [overlays.fastighetsgrans …]).
    try {
      const lm = lmGransLager();
      for (const [id, spec] of lm.kallor) map.addSource(id, spec);
      for (const spec of lm.lager) map.addLayer(spec, 'zone-fill');
    } catch (e) { console.error('[MapLibre] Lantmäteri-gräns error:', e); }

    // Körbarhetstiles
    try {
      map.addSource('wms-korbarhet', { type: 'raster', tiles: ['/api/korbarhet-tiles?bbox={bbox-epsg-3857}&width=256&height=256'], tileSize: 256 });
      map.addLayer({ id: 'wms-layer-korbarhet', type: 'raster', source: 'wms-korbarhet', paint: { 'raster-opacity': 0.7 }, layout: { visibility: 'none' } }, 'zone-fill');
    } catch (e) { console.error('[MapLibre] korbarhet error:', e); }

    // === Produktionshögar (HPR-data) — pie chart-ikoner med klustring ===
    map.addSource('hogar-source', {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
      cluster: true,
      clusterRadius: 60,
      clusterMaxZoom: 13,
      clusterProperties: { totalVolym: ['+', ['get', 'volym']] },
    });
    // Kluster-lager (visas vid zoom < 14)
    map.addLayer({
      id: 'hogar-cluster',
      type: 'circle',
      source: 'hogar-source',
      filter: ['has', 'point_count'],
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['get', 'totalVolym'], 0, 16, 50, 24, 200, 38],
        'circle-color': '#1d9e75',
        'circle-opacity': 0.8,
        'circle-stroke-width': 2.5,
        'circle-stroke-color': 'rgba(255,255,255,0.8)',
      },
      layout: { visibility: 'none' },
    });
    // Klustrens m³ skrivs inte ut på kartan (Kartan lugnare): en hög visar volymen när man trycker på den, ett kluster zoomar in.
    // Hitdetection-cirkel (osynlig, fast radie för klick — UNDER pie charts)
    map.addLayer({
      id: 'hogar-hit',
      type: 'circle',
      source: 'hogar-source',
      filter: ['!', ['has', 'point_count']],
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['get', 'volym'], 0, 10, 5, 14, 20, 20, 50, 26],
        'circle-color': 'transparent',
        'circle-opacity': 0,
      },
      layout: { visibility: 'none' },
    });
    // Enskilda högar (pie charts, visas vid zoom >= 14)
    map.addLayer({
      id: 'hogar-circle',
      type: 'symbol',
      source: 'hogar-source',
      filter: ['!', ['has', 'point_count']],
      layout: {
        'icon-image': ['get', 'pieIcon'],
        // Mindre när man zoomar ut (2026-10-28: på översiktsnivå täckte högarna trakten). Från zoom 17 samma storlek som förut. Ingen klustring ändrad.
        'icon-size': ['interpolate', ['linear'], ['zoom'],
          14, ['interpolate', ['linear'], ['get', 'volym'], 0, 0.24, 5, 0.36, 20, 0.54, 50, 0.72],
          17, ['interpolate', ['linear'], ['get', 'volym'], 0, 0.4, 5, 0.6, 20, 0.9, 50, 1.2]],
        'icon-allow-overlap': true,
        visibility: 'none',
      },
    });
    laggTillHogPrickar(map);

    // === GROT-högar (separat lager) ===
    map.addSource('grot-source', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    const grotRadius = [
      'interpolate', ['linear'], ['get', 'volym'],
      0, 8, 5, 12, 20, 18, 50, 25,
    ] as any;
    // GROT skugga
    map.addLayer({
      id: 'grot-shadow',
      type: 'circle',
      source: 'grot-source',
      paint: {
        'circle-radius': grotRadius,
        'circle-color': 'rgba(0,0,0,0.3)',
        'circle-translate': [0, 2],
        'circle-blur': 0.4,
      },
      layout: { visibility: 'none' },
    });
    map.addLayer({
      id: 'grot-circle',
      type: 'circle',
      source: 'grot-source',
      paint: {
        'circle-radius': grotRadius,
        'circle-color': GROT_FARG,
        'circle-opacity': 0.85,
        'circle-stroke-width': 2.5,
        'circle-stroke-color': 'rgba(255,255,255,0.8)',
      },
      layout: { visibility: 'none' },
    });
    // === Trakt-geometri (envz: objekt_geometri, GeoJSON i WGS84) ===
    // EN källa, filtrerade lager per _typ. Data pumpas in av effekten [valtObjekt?.id] nedan,
    // synlighet av toggle-effekten. Alla börjar 'none'. Lagren läggs sist -> ovanpå VIDA-
    // kartbilden (som infogas under zone-/line-lagren) så geometrin syns på kartbilden.
    map.addSource('trakt-geo-source', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    // Egen källa för traktdelarnas ENSKILDA delytor — varje MultiPolygon-del blir en Polygon-feature med
    // stabil _partKey (<TRDEL_ID>:<idx>). Krävs för att kunna tappa/analysera/dölja PER del (Martin: alla
    // bitar, inte bara största). trakt-gr-* renderas från denna, ej från trakt-geo-source.
    map.addSource('traktdel-parts-source', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    // Etiketterna för Vidas ytor läses ur EN punkt per yta (inte ur polygonen): en polygonetikett placeras per kartruta och per del och blev dubbel/avklippt.
    map.addSource('trakt-etikett-source', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    const FLB = ['downcase', ['to-string', ['coalesce', ['get', 'FLBESKR'], '']]] as any;
    // Traktdelar (L_TRAKTDEL, Vida) — ritas som en EGENRITAD TRAKTGRÄNS (röd/gul snitsel), inte ett
    // eget tunt lager. Faint fyllning kvar BARA för tappbarhet (hela ytan öppnar kortet). Snitseln =
    // svart casing + röd bas (LEGEND.fara) + gul streckad (LEGEND.gul), samma recept som line-boundary-*.
    // Filtrerar på _lager (SV_BESKRIVNINGSENHET_FL delar _typ='traktgräns' men ska ALDRIG renderas).
    // Fastighetsgränsen (rågång) ligger UNDER traktgränsen: vit linje med mörk kant och nedtoning av fastigheter trakten inte ligger på (de andra lämnas orörda), beteckningar (lib/fastighetsgransKarta).
    // Källorna fylls av effekten [ragang]; lagren börjar osynliga. Skimret läggs under alla vektorlager, resten ritas före traktgränsen (nedan) så den hamnar ovanpå.
    for (const [id, spec] of ragangKallor()) map.addSource(id, spec as any);
    const forstaVektorId = forstaVektorLagerId(map.getStyle().layers as any);
    for (const { spec, nedre } of ragangLager()) map.addLayer(spec, nedre ? forstaVektorId : undefined);
    // Traktgränsen OVANPÅ rågången: smal, med bara en tunn mörk kant (förut 3/5/8 px med en bred svart kant som täckte rågången under).
    const trTdW = TRAKTGRANS_BREDD as any;
    const trTdCasingW = TRAKTGRANS_KANT_BREDD as any;
    // NEDTONING UTANFÖR TRAKTEN (lib/traktTon): lätt svart (25 %) över allt > 50 m från traktgränsen, så trakten är det ljusaste på kartan. Läggs precis över bakgrunden
    // av lib/lagerOrdning. Ingen traktgräns = ingen yta = ingen nedtoning. Kopplingen till objektet är effekten [traktGeo] längre ned.
    map.addSource(UTANFOR_TON_KALLA, { type: 'geojson', data: INGEN_TON as any });
    map.addLayer({ id: UTANFOR_TON_LAGER, type: 'fill', source: UTANFOR_TON_KALLA, paint: { 'fill-color': UTANFOR_TON_FARG, 'fill-opacity': UTANFOR_TON_OPACITET, 'fill-antialias': false }, layout: { visibility: 'none' } });
    map.addLayer({ id: 'trakt-gr-fill', type: 'fill', source: 'traktdel-parts-source', paint: { 'fill-color': LEGEND.fara, 'fill-opacity': TRAKT_FYLL_OPACITET }, layout: { visibility: 'none' } });
    map.addLayer({ id: 'trakt-gr-casing', type: 'line', source: 'traktdel-parts-source', paint: { 'line-color': TRAKTGRANS_KANT_FARG, 'line-width': trTdCasingW }, layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' } });
    map.addLayer({ id: 'trakt-gr-line', type: 'line', source: 'traktdel-parts-source', paint: { 'line-color': LEGEND.fara, 'line-width': trTdW }, layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' } });
    map.addLayer({ id: 'trakt-gr-stripe', type: 'line', source: 'traktdel-parts-source', paint: { 'line-color': LEGEND.gul, 'line-width': trTdW, 'line-dasharray': [2, 2] }, layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' } });
    // Hänsynsytor — grön fylld yta + kontur (Natur; Vidas egen _farg används inte: färgen kommer ur färggruppen)
    map.addLayer({ id: 'trakt-hansyn-fill', type: 'fill', source: 'trakt-geo-source', filter: HANSYNSYTA_FILTER as any, paint: { 'fill-color': FARG_NATUR, 'fill-opacity': fokusOpacitet(0.18) as any }, layout: { visibility: 'none' } });
    map.addLayer({ id: 'trakt-hansyn-hatch', type: 'fill', source: 'trakt-geo-source', filter: HANSYNSYTA_FILTER as any, paint: { 'fill-pattern': snedstreckId('natur'), 'fill-opacity': FOKUS_HATCH_OPACITET as any }, layout: { visibility: 'none' } });
    map.addLayer({ id: 'trakt-hansyn-line', type: 'line', source: 'trakt-geo-source', filter: HANSYNSYTA_FILTER as any, paint: { 'line-color': FARG_NATUR, 'line-width': 1.5, 'line-opacity': fokusOpacitet(1) as any }, layout: { visibility: 'none' } });
    // LOPNR mitt i varje hänsynsyta (symbol på polygon = centroid). Numret kopplar ytan till
    // traktdirektivets hänsynstabell; tryck på ytan öppnar åtgärdstexten (se handleTraktKlick).
    map.addLayer({ id: 'trakt-hansyn-label', type: 'symbol', source: 'trakt-etikett-source', filter: fokusEtikettFilter(HANSYNSYTA_FILTER as any) as any, layout: { 'text-field': ['concat', VIDA_ETIKETT.hansynsyta, ' ', ['to-string', ['coalesce', ['get', 'LOPNR'], '']]], 'text-size': YTA_ETIKETT_STORLEK as any, 'text-font': ['Open Sans Semibold', 'Open Sans Regular', 'Arial Unicode MS Regular'], 'text-allow-overlap': true, visibility: 'none' }, paint: { 'text-color': YTA_ETIKETT_STIL.text, 'text-halo-color': YTA_ETIKETT_STIL.kant, 'text-halo-width': YTA_ETIKETT_STIL.kantBredd } });
    // Övrigt (Vidas TYP 71) — INGEN hänsyn (lib/vidaYtaTyp): tunn streckad ljus kant, ingen fyllning, ingen snedstreckning, inget larm. Fyllningen är en osynlig träffyta så ytan går att trycka på.
    map.addLayer({ id: 'trakt-ovrigt-fill', type: 'fill', source: 'trakt-geo-source', filter: OVRIGT_YTA_FILTER as any, paint: { 'fill-color': OVRIGT_YTA_STIL.farg, 'fill-opacity': OVRIGT_YTA_STIL.traffFyllning }, layout: { visibility: 'none' } });
    map.addLayer({ id: 'trakt-ovrigt-line', type: 'line', source: 'trakt-geo-source', filter: OVRIGT_YTA_FILTER as any, paint: { 'line-color': OVRIGT_YTA_STIL.farg, 'line-width': OVRIGT_YTA_STIL.kantBredd, 'line-dasharray': [...OVRIGT_YTA_STIL.streck], 'line-opacity': fokusOpacitet(1) as any }, layout: { visibility: 'none' } });
    map.addLayer({ id: 'trakt-ovrigt-label', type: 'symbol', source: 'trakt-etikett-source', filter: fokusEtikettFilter(OVRIGT_YTA_FILTER as any) as any, layout: { 'text-field': ['concat', VIDA_ETIKETT.ovrigt, ' ', ['to-string', ['coalesce', ['get', 'LOPNR'], '']]], 'text-size': YTA_ETIKETT_STORLEK as any, 'text-font': ['Open Sans Semibold', 'Open Sans Regular', 'Arial Unicode MS Regular'], 'text-allow-overlap': true, visibility: 'none' }, paint: { 'text-color': YTA_ETIKETT_STIL.text, 'text-halo-color': YTA_ETIKETT_STIL.kant, 'text-halo-width': YTA_ETIKETT_STIL.kantBredd } });
    // Kör & fara — basväg (brun HELDRAGEN, tjock) vs kraftledning (röd STRECKAD, tunnare).
    // Två lager: streckning kan inte vara datadriven. FLBESKR avgör vilket -> visuellt distinkt.
    map.addLayer({ id: 'trakt-basvag-line', type: 'line', source: 'trakt-geo-source', filter: ['all', ['==', ['get', '_typ'], 'linje'], ['!', ['in', 'kraftled', FLB]]], paint: { 'line-color': ['coalesce', ['get', '_farg'], '#a16207'], 'line-width': 4 }, layout: { visibility: 'none', 'line-cap': 'round' } });
    // UNDANTAG: kraftledning använder INTE _farg. VIDA:s TColor för TYP 37 är SVART (rgb(0,0,0)),
    // och ett svart streck på gråskalig bakgrund i solljus är oläsbart — och det är den enda
    // linjen som kan döda någon. Alltid gruppens röd. Ändra inte till _farg.
    // Ser ut som en LEDNING (lib/kartstil kraftledningLager): röd linje med mörk kant, korta stolpar (tvärstreck) var ~40:e px och farosymbolen
    // (triangel med blixt, bilden marker-powerline) var ~250:e px. Samma funktion ritar en egen ledning som linje.
    try {
      if (!map.hasImage(KRAFTLEDNING_STOLPE_BILD)) { const b = canvasToMapLibreImage(ritaStolpeIkon()); if (b) map.addImage(KRAFTLEDNING_STOLPE_BILD, b); }
    } catch (e) { console.error('[MapLibre] kraftledning-stolpe:', e); }
    for (const l of kraftledningLager('trakt-geo-source', 'trakt-kraftledning', ['all', ['==', ['get', '_typ'], 'linje'], ['in', 'kraftled', FLB]], false)) map.addLayer(l);
    // Träffyta för ALLA Vidas linjer (kraftledning + basväg): osynlig, LINJE_TRAFF_PX bred — samma som egna linjer. Tänds/släcks med Kör & fara.
    map.addLayer({ id: 'trakt-linje-hit', type: 'line', source: 'trakt-geo-source', filter: ['==', ['get', '_typ'], 'linje'], paint: { 'line-color': 'rgba(0,0,0,0)', 'line-width': LINJE_TRAFF_PX }, layout: { visibility: 'none' } });
    // Kör & fara — punkter, ENDAST avlägg. Vidas avlägg ritas med VÅR avläggssymbol (samma bild som ett eget avlägg, `marker-landing`) och behåller Vidas nummer som etikett
    // (EXTRA_LABE); att de kommer från Vida syns bara i kortet vid tryck, aldrig på kartan. Larmkoordinaten ritas av det befintliga larm-pin-lagret (rött, överst) —
    // vi ritar INTE en dubblett här, därför filtrerar vi bort larm (['!', ['in','larm',FLB]]). Avlägget ligger ofta ~3 m från larmet: avläggssymbolen är en mörk
    // cirkel med vit kant, larmet en röd pin — olika form och färg. larm-pin moveLayer:as överst separat. Bilden `marker-landing` laddas med markeringsikonerna; ett lager
    // som refererar en bild som inte finns ännu ritar inget tills den kommit.
    map.addLayer({ id: 'trakt-punkt-circle', type: 'symbol', source: 'trakt-geo-source', filter: ['all', ['==', ['get', '_typ'], 'punkt'], ['!', ['in', 'larm', FLB]]], layout: { 'icon-image': 'marker-landing', 'icon-size': ['interpolate', ['linear'], ['zoom'], 10, 0.15, 12, 0.2, 13, 0.3, 14, 0.4, 15, 0.5, 16, 0.6, 17, 0.75], 'icon-anchor': 'center', 'icon-allow-overlap': true, 'icon-ignore-placement': true, visibility: 'none' }, paint: { 'icon-opacity': fokusOpacitet(1) as any } });
    // Etikett UNDER avläggsmarkören (larmets "Larm" ligger OVANFÖR sin pin). Höjdseparation gör
    // att "01-1" och "Larm" aldrig krockar när avlägg och larm sammanfaller — de växer åt var sitt håll.
    map.addLayer({ id: 'trakt-punkt-label', type: 'symbol', source: 'trakt-geo-source', filter: fokusEtikettFilter(['all', ['==', ['get', '_typ'], 'punkt'], ['!', ['in', 'larm', FLB]]]) as any, layout: { 'text-field': ['to-string', ['coalesce', ['get', 'EXTRA_LABE'], ['get', 'LOPNR'], '']], 'text-size': 11, 'text-font': ['Open Sans Bold'], 'text-offset': [0, 2.4], 'text-anchor': 'top', 'text-allow-overlap': true, 'text-optional': true, visibility: 'none' }, paint: { 'text-color': '#fff', 'text-halo-color': 'rgba(0,0,0,0.7)', 'text-halo-width': 1.2 } });

    // === Nyckelbiotoper (SV_SKS_NYCKELBIOTOP_101, Skogsstyrelsen) — svag grön fyllning + STRECKAD kontur ===
    // Streckningen skiljer dem från traktdelens heldragna gröna kontur. Tappbara → gemensamt kort.
    map.addLayer({ id: 'trakt-nb-fill', type: 'fill', source: 'trakt-geo-source', filter: ['==', ['get', '_lager'], 'SV_SKS_NYCKELBIOTOP_101'], paint: { 'fill-color': FARG_NATUR, 'fill-opacity': fokusOpacitet(0.10) as any }, layout: { visibility: 'none' } });
    map.addLayer({ id: 'trakt-nb-line', type: 'line', source: 'trakt-geo-source', filter: ['==', ['get', '_lager'], 'SV_SKS_NYCKELBIOTOP_101'], paint: { 'line-color': FARG_NATUR, 'line-width': 2.5, 'line-opacity': fokusOpacitet(1) as any }, layout: { visibility: 'none' } });
    map.addLayer({ id: 'trakt-nb-hatch', type: 'fill', source: 'trakt-geo-source', filter: ['==', ['get', '_lager'], 'SV_SKS_NYCKELBIOTOP_101'], paint: { 'fill-pattern': snedstreckId('natur'), 'fill-opacity': FOKUS_HATCH_OPACITET as any }, layout: { visibility: 'none' } });
    map.addLayer({ id: 'trakt-nb-label', type: 'symbol', source: 'trakt-etikett-source', filter: fokusEtikettFilter(['==', ['get', '_lager'], 'SV_SKS_NYCKELBIOTOP_101']) as any, layout: { 'text-field': VIDA_ETIKETT.nyckelbiotop, 'text-size': YTA_ETIKETT_STORLEK as any, 'text-font': ['Open Sans Semibold', 'Open Sans Regular', 'Arial Unicode MS Regular'], 'text-allow-overlap': true, visibility: 'none' }, paint: { 'text-color': YTA_ETIKETT_STIL.text, 'text-halo-color': YTA_ETIKETT_STIL.kant, 'text-halo-width': YTA_ETIKETT_STIL.kantBredd } });

    // === RAÄ-lämningar (L_RAA_POLY/LINE/POINT_101, Riksantikvarieämbetet) — brun kontur/symbol (Kultur) ===
    // Poly: svag fyllning + kontur. Line: brunt streck. Point: liten brun prick med mörk kant.
    // Samma brun som fornlämning och kulturminne (lib/larm/grupper). Tappbara → gemensamt kort.
    map.addLayer({ id: 'trakt-raa-fill', type: 'fill', source: 'trakt-geo-source', filter: ['==', ['get', '_lager'], 'L_RAA_POLY_101'], paint: { 'fill-color': FARG_KULTUR, 'fill-opacity': fokusOpacitet(0.14) as any }, layout: { visibility: 'visible' } });
    map.addLayer({ id: 'trakt-raa-hatch', type: 'fill', source: 'trakt-geo-source', filter: ['==', ['get', '_lager'], 'L_RAA_POLY_101'], paint: { 'fill-pattern': snedstreckId('kultur'), 'fill-opacity': FOKUS_HATCH_OPACITET as any }, layout: { visibility: 'visible' } });
    map.addLayer({ id: 'trakt-raa-label', type: 'symbol', source: 'trakt-etikett-source', filter: fokusEtikettFilter(['==', ['get', '_lager'], 'L_RAA_POLY_101']) as any, layout: { 'text-field': VIDA_ETIKETT.raa_yta, 'text-size': YTA_ETIKETT_STORLEK as any, 'text-font': ['Open Sans Semibold', 'Open Sans Regular', 'Arial Unicode MS Regular'], 'text-allow-overlap': true, visibility: 'visible' }, paint: { 'text-color': YTA_ETIKETT_STIL.text, 'text-halo-color': YTA_ETIKETT_STIL.kant, 'text-halo-width': YTA_ETIKETT_STIL.kantBredd } });
    // RAÄ-linje och -punkt (lib/raaStil, Martin 2026-11-29): linjen i kulturfärgen med VIT kant, punkten som appens kultursymbol (marker-culturemonument), båda med 44 px träffyta, ALLTID synliga och aldrig tonade
    // (varken av lagerknapp, reglage, skyddslager-av, Klar eller fokus på trakten: bara ytans konturlinje följer fokus). Bilden laddas med markeringsikonerna.
    for (const l of raaLinjeLager('trakt-geo-source', fokusOpacitet(1))) map.addLayer(l as any);
    for (const l of raaPunktLager('trakt-geo-source')) map.addLayer(l as any);

    // Traktdelsnummer (TRDEL_NR_K) i mitten av varje traktdel — läggs SIST så det ligger överst.
    // (bit-numret ritas via yta-nr-source — en punkt per del, aldrig dubblerat vid inzoomning)

    // === Pulsring för vald hög ===
    map.addSource('pulse-source', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({
      id: 'hogar-pulse',
      type: 'circle',
      source: 'pulse-source',
      paint: {
        'circle-radius': 20,
        'circle-color': 'transparent',
        'circle-opacity': 0,
        'circle-stroke-width': 3,
        'circle-stroke-color': '#1d9e75',
        'circle-stroke-opacity': 0.6,
      },
    });

    // === Multi-select högar (grön ring runt valda) ===
    map.addSource('hogar-selected-source', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({
      id: 'hogar-selected-ring',
      type: 'circle',
      source: 'hogar-selected-source',
      paint: {
        'circle-radius': 22,
        'circle-color': 'transparent',
        'circle-stroke-width': 3,
        'circle-stroke-color': '#30d158',
        'circle-stroke-opacity': 0.9,
      },
    });

    // === Skotning-markering (polygon) ===
    map.addSource('skotning-source', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({
      id: 'skotning-fill', type: 'fill', source: 'skotning-source',
      paint: { 'fill-color': 'rgba(29,158,117,0.2)' },
    });
    map.addLayer({
      id: 'skotning-line', type: 'line', source: 'skotning-source',
      paint: { 'line-color': '#1d9e75', 'line-width': 3 },
      layout: { 'line-cap': 'round', 'line-join': 'round' },
    });
    map.addSource('skotning-dash-source', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({
      id: 'skotning-dash', type: 'line', source: 'skotning-dash-source',
      paint: { 'line-color': '#1d9e75', 'line-width': 2, 'line-dasharray': [4, 4] },
      layout: { 'line-cap': 'round' },
    });

    // === Egna områden / traktgränser = boundary-markörer: osynlig yta-fyllning (tappyta) ===
    // Snitsel-KONTUREN ritas av line-boundary-* (från lines-source). HÄR ligger en nästan osynlig fyllning
    // (som Vida-bitarnas trakt-gr-fill) så HELA ytan är tappbar (öppnar traktInfo-kortet via oppnaGranskort),
    // inte bara linjen. Siffran ligger på yta-nr-source (punktkälla, centroid) — aldrig på polygonen.
    map.addSource('grans-source', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    // Bara den osynliga tappytan (fyllningen). fill-outline-color transparent → INGEN tunn orange kant;
    // snitseln ritas enbart av line-boundary-*. Siffran ligger på egen punktkälla (yta-nr-source), ej här.
    map.addLayer({ id: 'grans-fill', type: 'fill', source: 'grans-source', paint: { 'fill-color': LEGEND.fara, 'fill-opacity': TRAKT_FYLL_OPACITET, 'fill-outline-color': 'rgba(0,0,0,0)' } });

    // === Yta-nummer (bitar + egna gränser) på EN punktkälla (centroid) — en siffra per yta, ingen dubblering ===
    // Symbol på polygon dubblerar etiketten när polygonen spänner flera tiles (två 8:or vid inzoomning).
    // Därför: en Point per yta vid centroiden → exakt en etikett oavsett zoom. Bit + gräns i samma källa.
    map.addSource('yta-nr-source', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    // Osynlig träffyta runt siffran (radie 22 px = 44 px diameter) — HÖGST prioritet efter larmet:
    // tryck på numret öppnar alltid ytkortet, även när högar täcker ytan. Ritas FÖRE label så
    // siffran syns ovanpå; klick-prioriteten styrs av lib/klickPrioritet, inte lagerordning.
    map.addLayer({ id: 'yta-nr-hit', type: 'circle', source: 'yta-nr-source', paint: { 'circle-radius': 22, 'circle-color': 'rgba(0,0,0,0)' } });
    map.addLayer({ id: 'yta-nr-label', type: 'symbol', source: 'yta-nr-source', layout: { 'text-field': ['to-string', ['coalesce', ['get', 'nr'], '']], 'text-size': 15, 'text-font': ['Open Sans Bold'], 'text-allow-overlap': true }, paint: { 'text-color': '#fff', 'text-halo-color': 'rgba(0,0,0,0.85)', 'text-halo-width': 1.8 } });

    // === "Redigera hörn" (dra hörnen): live-preview (snitsel + siffra) + hörn-/mittpunkts-handtag. ===
    // Tomma källor tills corner-drag är aktivt (hornEditActive) → inget ritas annars. Layren flyttas överst
    // vid aktivering så handtagen är tappbara. Snitsel = polygonens outline (casing+bas+streck).
    map.addSource('hornedit-poly-source', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({ id: 'hornedit-fill', type: 'fill', source: 'hornedit-poly-source', paint: { 'fill-color': LEGEND.fara, 'fill-opacity': 0.06, 'fill-outline-color': 'rgba(0,0,0,0)' } });
    map.addLayer({ id: 'hornedit-casing', type: 'line', source: 'hornedit-poly-source', paint: { 'line-color': 'rgba(0,0,0,0.9)', 'line-width': ['interpolate', ['linear'], ['zoom'], 5, 5, 13, 7, 17, 10] as any }, layout: { 'line-cap': 'round', 'line-join': 'round' } });
    map.addLayer({ id: 'hornedit-base', type: 'line', source: 'hornedit-poly-source', paint: { 'line-color': LEGEND.fara, 'line-width': ['interpolate', ['linear'], ['zoom'], 5, 3, 13, 5, 17, 8] as any }, layout: { 'line-cap': 'round', 'line-join': 'round' } });
    map.addLayer({ id: 'hornedit-stripe', type: 'line', source: 'hornedit-poly-source', paint: { 'line-color': LEGEND.gul, 'line-width': ['interpolate', ['linear'], ['zoom'], 5, 3, 13, 5, 17, 8] as any, 'line-dasharray': [2, 2] }, layout: { 'line-cap': 'round', 'line-join': 'round' } });
    map.addSource('hornedit-pts-source', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    // Mittpunkterna är tydliga (men mindre än hörnen) på alla segment, också långa — dra en för ett nytt hörn, eller tryck var som helst på linjen; hörnen är vita med snitselfärgad kant. Markerat hörn = större med mörk ring; det dragna = störst.
    map.addLayer({ id: 'hornedit-mid', type: 'circle', source: 'hornedit-pts-source', filter: ['==', ['get', 'kind'], 'mid'], paint: { 'circle-radius': 6, 'circle-color': 'rgba(255,255,255,0.85)', 'circle-stroke-color': 'rgba(0,0,0,0.75)', 'circle-stroke-width': 1.5 } });
    map.addLayer({ id: 'hornedit-stem', type: 'line', source: 'hornedit-pts-source', filter: ['==', ['get', 'kind'], 'stem'], paint: { 'line-color': 'rgba(255,255,255,0.7)', 'line-width': 1.5, 'line-dasharray': [2, 2] } });
    map.addLayer({ id: 'hornedit-vertex', type: 'circle', source: 'hornedit-pts-source', filter: ['==', ['get', 'kind'], 'vertex'], paint: {
      'circle-radius': ['case', ['==', ['get', 'drag'], true], 11, ['==', ['get', 'sel'], true], 10, 7],
      'circle-color': '#fff',
      'circle-stroke-color': ['case', ['==', ['get', 'sel'], true], '#000', LEGEND.fara],
      'circle-stroke-width': ['case', ['==', ['get', 'sel'], true], 3, 2.5] } });
    map.addLayer({ id: 'hornedit-finger', type: 'circle', source: 'hornedit-pts-source', filter: ['==', ['get', 'kind'], 'finger'], paint: { 'circle-radius': 7, 'circle-color': 'rgba(255,255,255,0.25)', 'circle-stroke-color': 'rgba(255,255,255,0.8)', 'circle-stroke-width': 1.5 } });
    map.addLayer({ id: 'hornedit-nr', type: 'symbol', source: 'hornedit-pts-source', filter: ['==', ['get', 'kind'], 'nr'], layout: { 'text-field': ['to-string', ['coalesce', ['get', 'nr'], '']], 'text-size': 15, 'text-font': ['Open Sans Bold'], 'text-allow-overlap': true }, paint: { 'text-color': '#fff', 'text-halo-color': 'rgba(0,0,0,0.85)', 'text-halo-width': 1.8 } });

    // Ensure base map layer visibility matches current mapType.
    // Tidigare hårdkodade satellite=visible/terrain=none här — det överskred
    // mapType-state och gjorde att terrain-default inte syntes (bug 2026-05).
    // Läser nu mapType (fångad i useCallback-closure vid mount = initial default).
    // Senare runtime-ändringar hanteras av useEffect [mapType, mapLibreReady].
    const setBaseVis = (id: string, vis: boolean) => {
      if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', vis ? 'visible' : 'none');
    };
    setBaseVis('satellite-layer', mapType === 'satellite');
    setBaseVis('osm-layer', mapType === 'osm');
    setBaseVis('terrain-layer', mapType === 'terrain');
    setBaseVis('lm-layer', mapType === 'lantmateriet');
    console.log('[MapLibre] Base layers initialized — mapType:', mapType);

    // === Marker symbol layer (GPU-renderad, smidig i 3D) ===
    map.addSource('markers-source', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });

    // Generera ikon-bilder för varje symboltyp via delad helper.
    // markerIconDefs (severity-färgsystem) + iconSvgPaths + canvas-builder
    // ligger nu i lib/marker-icons.ts — exakt samma källa som Cesium 3D Körvy
    // (CesiumScene.tsx) använder för billboard-ikoner. ~120 rader inline-data
    // borttagen, historik finns i git.
    const loadIconPromises = markerIconDefs.map(async (def) => {
      const mapImg = await loadMarkerImageForMaplibre(def.id);
      if (mapImg && !map.hasImage(`marker-${def.id}`)) {
        map.addImage(`marker-${def.id}`, mapImg);
      }
    });

    // RAÄ-lämningarnas bilder (lib/raaIkon): kultursymbolen med R-märke, fornlämningen i tjock ring, och R-brickan ensam för linjerna. Ritas ur appens egen kulturlämningsbild.
    loadMarkerCanvas('culturemonument').then((bas) => {
      for (const [id, variant] of RAA_BILDER) {
        if (map.hasImage(id)) continue;
        const img = canvasToMapLibreImage(ritaRaaIkon(variant, bas));
        if (img) map.addImage(id, img);
      }
    }).catch(() => {});

    Promise.all(loadIconPromises).then(() => {
      console.log('[MapLibre] All marker icons loaded');
      // Lägg till symbol layer efter att alla ikoner laddats
      try {
        map.addLayer(markersLayerSpec());
        console.log('[MapLibre] markers-layer added');
        // KOMMENTAR-TECKEN i symbolens hörn (lib/kommentarTecken): pratbubbla = någon har skrivit, kamera = foto. Samma storlek och styrka som symbolen.
        laggTillTeckenBilder(map);
        if (!map.getLayer('markers-kommentar')) map.addLayer(teckenHornLager(['interpolate', ['linear'], ['zoom'], 10, 0.15, 12, 0.2, 13, 0.3, 14, 0.4, 15, 0.5, 16, 0.6, 17, 0.75]));
        if (!map.getSource(TECKEN_KALLA)) map.addSource(TECKEN_KALLA, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
        if (!map.getLayer('markers-kommentar-fri')) map.addLayer(teckenFriLager());   // linjens mitt och ytans namn
        // Träffytan på varje fristående bubbla (lib/kommentarTecken): ett tryck på bubblan öppnar bubblans egen markering (kategorin 'kommentar', lib/klickPrioritet).
        for (const l of teckenTraffLager()) if (!map.getLayer(l.id)) map.addLayer(l);
        // PRICKARNA: ca 6 px, grön (Natur, båda typerna), ingen ikon/etikett. Bara körvyns features bär prick=true.
        map.addLayer(markersPrickSpec());
      } catch (e) {
        console.error('[MapLibre] markers-layer error:', e);
      }
      // Osynlig träffyta för symbol-TAP (symboler går inte att dra längre). Circle-lager ger en
      // pålitlig touch-yta oberoende av ikonstorlek; klicket binds i click-effekten → öppnar kortet.
      // Ligger ovanpå ikon-lagret. Draget är borttaget, så inget nyp/pan fastnar på symbolen.
      try {
        if (!map.getLayer('markers-hit')) {
          map.addLayer(markersHitSpec());
        }
      } catch (e) { console.error('[MapLibre] markers-hit error:', e); }
      // KÖRVY-label: BARA danger-typer (powerline/manualfelling/warning/steep),
      // alltid synliga (inte begränsade till 100 m). Apple-clean — bara svenska typnamn, ingen dist, inget kort.
      // Andra markörer får ingen text i Körvy 2D — för rörigt annars.
      // Synka danger-listan med markerIconDefs + körvy-icon-size-effekten.
      try {
        map.addLayer(markersKorvyLabelSpec());
      } catch (e) {
        console.error('[MapLibre] markers-korvy-label error:', e);
      }

      // Pilar (Fällriktning/Körriktning) — geo-låst MapLibre-symbol-layer, samma mönster som
      // symboler. icon-rotation-alignment 'map' → pilen behåller sin VERKLIGA riktning när
      // kartan roterar (körvy heading-up). icon-size = samma zoom-interpolering som symboler
      // (skalar inte längre med skärmen). Två statiska ikoner (grön fällriktning / blå körriktning).
      try {
        ([
          { id: 'fellingdirection', color: LEGEND.naturvard },
          { id: 'drivedirection', color: LEGEND.vatten },
        ]).forEach(a => {
          if (map.hasImage(`arrow-${a.id}`)) return;
          const img = canvasToMapLibreImage(ritaPilIkon(a.color));
          if (img) map.addImage(`arrow-${a.id}`, img);
        });
        map.addLayer({
          id: 'arrows-layer',
          type: 'symbol',
          source: 'arrows-source',
          layout: {
            'icon-image': ['concat', 'arrow-', ['get', 'arrowType']],
            'icon-size': ['interpolate', ['linear'], ['zoom'], 10, 0.15, 12, 0.2, 13, 0.3, 14, 0.4, 15, 0.5, 16, 0.6, 17, 0.75],
            'icon-rotate': ['number', ['get', 'rotation'], 0],
            'icon-rotation-alignment': 'map',
            'icon-pitch-alignment': 'viewport',
            'icon-allow-overlap': true,
            'icon-ignore-placement': true,
            'icon-anchor': 'center',
          },
          paint: {
            'icon-opacity': ['number', ['get', 'opacity'], 1],
          },
        });
        console.log('[MapLibre] arrows-layer added');
      } catch (e) {
        console.error('[MapLibre] arrows-layer error:', e);
      }
      // Osynlig träffyta för pil-TAP (pilar går inte att dra längre — rotation via kortets knapp).
      try {
        if (!map.getLayer('arrows-hit')) {
          map.addLayer({
            id: 'arrows-hit', type: 'circle', source: 'arrows-source',
            paint: { 'circle-radius': TRAFF_RADIE_PX, 'circle-color': 'rgba(0,0,0,0)' },
          });
        }
      } catch (e) { console.error('[MapLibre] arrows-hit error:', e); }
    });
}
