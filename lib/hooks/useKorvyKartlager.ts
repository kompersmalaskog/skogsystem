'use client';

// Körvyns kartlager och synlighet (flyttat ordagrant ur components/planering/PlannerKarna.tsx, steg 3E-1 — bara flytt). Effekterna sitter på exakt samma plats i sidans
// hook-ordning som förut (varje hook anropas där dess första effekt stod), eftersom flera av dem beror på ordningen: whitelisten före Ritad, skyddsdefern efter
// Ritad, spårlagrens synlighet före visibility-togglen. Inga nya beroenden — beroendelistorna är de gamla.
import { useEffect, useRef } from 'react';
import { KARTLAGER_LAGER_ID, arRitadKarta, type Kartlager } from '@/lib/kartlager';
import { RITAD_LAGER } from '@/lib/ritadKarta/lager';
import { KORVY_SKYDDSLAGER, tillampaSkyddslager } from '@/lib/korvySkyddslager';
import { TECKEN_HORN_LAGER } from '@/lib/kommentarTecken';
import { planSparPa, PLANSPAR_NYCKEL } from '@/lib/planSparLager';
import { kartSpar, mittBredd } from '@/lib/sparStil';
import { BASVAG_SKEN_ID, forstaVagLagerId } from '@/lib/kartstil';

type MapRef = { current: any };

/** Block A ur page.tsx (rad 8005–8125). */
export function useKorvyIkonerOchWhitelist(p: { mapInstanceRef: MapRef; mapLibreReady: boolean; korvyActive: boolean; skotarKorvy: boolean; korvyBasKarta: Kartlager; setLagerTick: (f: (t: number) => number) => void }) {
  const { mapInstanceRef, mapLibreReady, korvyActive, skotarKorvy, korvyBasKarta, setLagerTick } = p;
  // 3) Större ikoner i Körvy via icon-size paint expression
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    if (!map.getLayer('markers-layer')) return;
    // 'zoom' måste vara top-level i interpolate/step — case-with-baseSize-fallback
    // är ogiltig (MapLibre 5 re-validerar hela layout vid setLayoutProperty och
    // kastar). Lyfter case inuti varje interpolate-stop istället.
    //   nearby  → base × 1.0 (no-op nu, kvar för framtida finjustering)
    //   default → base (zoom-progression)
    // Pulse + breath togs bort 2026-05 — Körvy 2D är Apple-platt utan extrusion
    // eller storleks-animationer. Symbol-opacity-blink (System B, 50m) kvar
    // oförändrad eftersom den signalerar akut varning subtilt.
    const baseStops: [number, number][] = [
      [10, 0.15], [12, 0.2], [13, 0.3], [14, 0.4],
      [15, 0.5], [16, 0.6], [17, 0.75], [19, 1.0],
    ];
    const sizeAt = (base: number): any => [
      'case',
      ['==', ['get', 'liten'], true], base * 0.6,   // högstubbe/evighetsträd: en liten riktig symbol
      ['==', ['get', 'withinRadius'], true], base * 1.5,  // inom fällningsradie → växer tydligt
      ['==', ['get', 'nearby'], true], base * 1.15,       // nära → växer lite
      base,
    ];
    const baseSize: any = ['interpolate', ['linear'], ['zoom'],
      ...baseStops.flatMap(([z, s]) => [z, s]),
    ];
    const korvyBoostedSize: any = ['interpolate', ['linear'], ['zoom'],
      ...baseStops.flatMap(([z, s]) => [z, sizeAt(s)]),
    ];
    try {
      map.setLayoutProperty('markers-layer', 'icon-size', korvyActive ? korvyBoostedSize : baseSize);
      if (map.getLayer(TECKEN_HORN_LAGER)) map.setLayoutProperty(TECKEN_HORN_LAGER, 'icon-size', korvyActive ? korvyBoostedSize : baseSize);   // tecknet följer symbolen
    } catch (e) { console.error('[Körvy] icon-size set failed:', e); }
  }, [korvyActive, mapLibreReady]);

  // 6) Whitelist-baserad layer-visibility: i Körvy, dölj alla overlays och basemap-rasters
  // utom våra egna data + bg-korvy + hillshade-korvy. Restore vid avsluta.
  const korvyPrevVisRef = useRef<Record<string, string> | null>(null);
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    if (korvyActive) {
      const allLayers = (map.getStyle()?.layers || []) as any[];
      // Spara nuvarande visibility för restore — ENDAST vid inträde (guarden). Utan den skulle
      // en bas-kart-växling (korvyBasKarta i deps) RE-spara det körvy-modifierade tillståndet →
      // utträde skulle "återställa" till körvy-läge och lämna körvy-lager synliga i planeringsvyn.
      if (!korvyPrevVisRef.current) {
        const prev: Record<string, string> = {};
        for (const l of allLayers) {
          try { prev[l.id] = (map.getLayoutProperty(l.id, 'visibility') as string) || 'visible'; } catch {}
        }
        korvyPrevVisRef.current = prev;
      }
      // WHITELIST: dessa renderas i Körvy. Allt annat döljs.
      // Apple-omdesign 2026-05: bytt från ['bg-korvy', 'hillshade-korvy',
      // 'lm-skuggning-layer', 'sks-markfuktighet-layer'] (mörk Tesla-bakgrund +
      // 1m DEM-skuggning + Lantmäteriet-skuggning + Skogsstyrelsen-markfuktighet)
      // till bara baskarte-lagret (Lantmäteriet). Matchar nu planeringsvyn +
      // som har Lantmäteriet som default-bas. Lm-skuggning
      // och sks-markfuktighet finns kvar i lager-menyn under 'Skogsstyrelsen
      // Raster' / 'Lantmäteriet' om föraren vill toggla på dem manuellt.
      // Bas-karta: Karta (LM dämpad) eller Topokarta (LM full färg) — växlas i toggeln.
      const SHOW = new Set<string>([KARTLAGER_LAGER_ID[korvyBasKarta]]);
      // Ritad: hela den ritade kartan (grund, skog, träd) — aldrig 3D-kronorna i körvyn (lib/ritadKarta/lager). Synligheten sätts sedan av useRitadKarta.
      if (arRitadKarta(korvyBasKarta)) for (const id of RITAD_LAGER) SHOW.add(id);   // Ritad och Mörk är samma ritade karta
      // Våra ritade data + immersion-layers. 'zone-' (singular) = de PLATTA zon-lagren
      // (zone-fill/zone-outline/zone-label) — MÅSTE vara med annars döljs zonerna i körvy. Förr
      // visades zoner i körvy bara via 'zones-korvy-*-extrusion' (3D-pelaren, nu borttagen); utan
      // 'zone-' i whitelisten försvann den platta zonen (RISA syntes i planering men ej i körvy).
      // 'trakt-' = Vida/SKS/RAÄ-referensgeometrin. Traktdelar alltid tända; hänsyn tänds i båda
      // körvyerna; nyckelbiotoper + lämningar tänds i körvyn. Synligheten per lager styrs av toggle-
      // effekten (som kör i planeringsläget); whitelisten släpper bara igenom dem så de inte döljs här.
      // 'measure-' + 'figur-etikett' = Mät/Rita-figuren (punkter, linje, yta, etikett). Utan dem döljs figuren i körvyn
      // (synlig i källan, osynlig på skärmen — testselens skärmbild avslöjade det).
      const KEEP_PREFIX = ['line-', 'lines-korvy-', 'zone-', 'zones-korvy-', 'eternitytree', 'maskin-', 'gps-', 'markers-', 'tma-roads-', 'drawing-', 'skotar-hogar-', 'skotar-nara-', 'hyttspar-', 'trakt-', 'grans-', 'yta-nr-', 'measure-', 'figur-etikett', 'omtrakten-', 'skotar-avlagg-', 'larm-', 'klart-'];
      for (const l of allLayers) {
        // Fastighetsgränsen (Vidas rågång trakt-ragang-* och Lantmäteri-paret wms-layer-fastighetsgranser*) hör till lagret "Fastighetsgränser", inte till körvyns
        // whitelist: släckt lager = vanlig karta också i körvyn. Synligheten sätts av lagereffekterna, som inte rörs av att körvyn öppnas.
        if (l.id.startsWith('trakt-ragang-') || l.id.startsWith('wms-layer-fastighetsgranser')) continue;
        // wms-layer-*: DEFERAS. Den kurerade skyddsmängden lämnas ORÖRD här och tänds av defer-
        // effekten en knapp EFTER öppning → basen (LM nedtonad) + symboler laddar okonkurrerat →
        // snabb start. Övriga WMS → av (ren tyst vy). Återställs på utträde via korvyPrevVisRef
        // → planeringsvyns overlay-val rörs INTE.
        if (l.id.startsWith('wms-layer-')) {
          const overlayId = l.id.replace('wms-layer-', '');
          if (KORVY_SKYDDSLAGER.has(overlayId)) continue;  // kurerad → defer-effekten sköter den
          try { map.setLayoutProperty(l.id, 'visibility', 'none'); } catch {}
          continue;
        }
        const keep = SHOW.has(l.id) || KEEP_PREFIX.some(pref => l.id.startsWith(pref));
        try { map.setLayoutProperty(l.id, 'visibility', keep ? 'visible' : 'none'); } catch {}
      }
      // SKOTARKÖRVY (punkt 4): göm GALLRINGSZONER — de ändrar inte skotarens körning. Övriga zoner
      // (RISA/blöt/kultur) + traktgräns/basvägar/faror/TMA visas som i skördarens körvy. GROT-högar
      // (grot-source, ej whitelistad) + dokument (ej lager) är redan borta. Gallring-fyllningen bor i
      // delade zone-fill → nolla dess opacity BARA för gallring; restore i else-grenen nedan.
      if (skotarKorvy) {
        for (const id of ['zone-outline-gallring', 'zone-outline-gallring-lov']) {
          try { if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'none'); } catch {}
        }
        try { if (map.getLayer('zone-fill')) map.setPaintProperty('zone-fill', 'fill-opacity', ['case', ['==', ['get', 'zoneType'], 'gallring'], 0, 0.2] as any); } catch {}
      }
    } else if (korvyPrevVisRef.current) {
      // Restore
      for (const [id, vis] of Object.entries(korvyPrevVisRef.current)) {
        if (id.startsWith('trakt-ragang-') || id.startsWith('wms-layer-fastighetsgranser')) continue;   // lagret "Fastighetsgränser" äger sin synlighet (även om det slagits av/på i körvyn)
        try { if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', vis); } catch {}
      }
      // Återställ zone-fill-opaciteten (gallring-nollningen ovan) till originalet gallringCase(0.75, 0.2).
      try { if (map.getLayer('zone-fill')) map.setPaintProperty('zone-fill', 'fill-opacity', ['case', ['==', ['get', 'zoneType'], 'gallring'], 0.75, 0.2] as any); } catch {}
      // Bytte föraren kartlager MEDAN körvyn var igång (+ › Alla › Lager › Bakgrundskarta) är den sparade synligheten från körvyns start föråldrad: det valda lagret gäller.
      for (const [kl, lagerId] of Object.entries(KARTLAGER_LAGER_ID)) {
        try { if (map.getLayer(lagerId)) map.setLayoutProperty(lagerId, 'visibility', kl === korvyBasKarta ? 'visible' : 'none'); } catch {}
      }
      korvyPrevVisRef.current = null;
    }
    // DET FÖRAREN TÄNT I MENYN ÄR TÄNT PÅ KARTAN (Martin 2026-11-12, Oskars maskin: markfuktigheten kom inte upp och högarna försvann tills man släckte och tände).
    // Whitelisten ovan släcker lager utan att titta på menyvalet; lagereffekterna (WMS, högar, GROT) körs därför om efteråt.
    setLagerTick((t) => t + 1);
  }, [korvyActive, skotarKorvy, mapLibreReady, korvyBasKarta]);
}

/** Block B ur page.tsx (rad 8150–8181). */
export function useKorvySkyddDefer(p: { mapInstanceRef: MapRef; mapLibreReady: boolean; korvyActive: boolean; skyddSlacktaRef: { current: Set<string> } }) {
  const { mapInstanceRef, mapLibreReady, korvyActive, skyddSlacktaRef } = p;
  // === KÖRVY: DEFERA skyddslagren — tänds en knapp EFTER öppning så basen (LM nedtonad) + symboler
  // laddar OKONKURRERAT → snabb start. De 7 gov-WMS congestar annars mobil-uppkopplingen vid
  // öppning. wms-proxyns timeout gör dem robusta om en server hänger (droppar snyggt, hänger ej).
  useEffect(() => {
    if (!korvyActive || !mapLibreReady) return;
    const map = mapInstanceRef.current;
    if (!map) return;
    const t = setTimeout(() => {
      // Bara de lager föraren inte släckt på det här objektet (läses ur refen: valet kan ha ändrats under de 500 ms).
      tillampaSkyddslager(map, skyddSlacktaRef.current);
    }, 500);
    return () => clearTimeout(t);
  }, [korvyActive, mapLibreReady]);

  // === Körvy-WMS cleanup: lm-skuggning-layer + sks-markfuktighet-layer är
  // EXKLUSIVT till för körvy-läge. De skapas i immersion-setup med
  // visibility 'none' men körvy-whitelist + restore-cykel kan lämna dem
  // 'visible' om timing eller historik råkar fel. Effekten tvingar dem
  // tillbaka till 'none' så snart korvyActive=false — inklusive vid initial
  // mount (korvyActive false från start). Detta löser bugg där markfuktighet
  // + Lantmäteriet-hillshade hängde kvar synliga i 2D-vyn och inte togglades
  // av lager-menyn (som bara styr 'wms-layer-*'-prefix).
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    if (korvyActive) return; // körvy-läge hanterar dem själv via whitelist
    for (const id of ['lm-skuggning-layer', 'sks-markfuktighet-layer']) {
      if (map.getLayer(id)) {
        try { map.setLayoutProperty(id, 'visibility', 'none'); } catch {}
      }
    }
  }, [korvyActive, mapLibreReady]);
}

/** Block C ur page.tsx (rad 9088–9123). */
export function usePlanSparLager(p: { mapInstanceRef: MapRef; mapLibreReady: boolean; korvyActive: boolean; skotarKorvy: boolean; valtObjekt: any; overlays: any; hyttRoll: any; andrasRoll: any; korspTjEff: any }) {
  const { mapInstanceRef, mapLibreReady, korvyActive, skotarKorvy, valtObjekt, overlays, hyttRoll, andrasRoll, korspTjEff } = p;
  // PLANERINGSVYNS hyttspår: synliga NÄR objekt valt OCH ej i körvy (körvyn har egen visning + whitelisten
  // döljer planspar-* ändå). Togglas vid körvy-in/ut och objektbyte.
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    for (const roll of ['skordare', 'skotare'] as const) {
      const visa = !korvyActive && !!valtObjekt?.id && planSparPa(overlays, roll);
      for (const suff of ['casing', 'line'] as const) {
        try { if (map.getLayer(`planspar-${roll}-${suff}`)) map.setLayoutProperty(`planspar-${roll}-${suff}`, 'visibility', visa ? 'visible' : 'none'); } catch { /* */ }
      }
    }
    // Mittlinjen (skotaren har kört här) syns när både skördarens och skotarens spår är påslagna.
    const visaMitt = !korvyActive && !!valtObjekt?.id && planSparPa(overlays, 'skordare') && planSparPa(overlays, 'skotare');
    try { if (map.getLayer('planspar-skordare-mitt')) map.setLayoutProperty('planspar-skordare-mitt', 'visibility', visaMitt ? 'visible' : 'none'); } catch { /* */ }
  }, [korvyActive, valtObjekt?.id, mapLibreReady, (overlays as any)[PLANSPAR_NYCKEL.skordare], (overlays as any)[PLANSPAR_NYCKEL.skotare]]);

  // KÖRVYNS ABSOLUTA rollfärger: eget-spårets (egen + hist) färg = FÖRARENS roll, andras-spårets färg =
  // MOTPARTENS roll — skotare turkos, skördare lila, SAMMA i båda körvyerna oberoende av vem som kör.
  // Eget/andras skiljs på OPACITET för SKOTAREN (egen/hist 0.95, andras 0.55), aldrig på färg. SKÖRDAREN är alltid full (sparStil).
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    const satt = (lager: string, prop: string, v: any) => { try { if (map.getLayer(lager)) map.setPaintProperty(lager, prop, v); } catch { /* */ } };
    // Stilen ur lib/sparStil kartSpar: bara skördarens stråk ritas (lila, alltid tydligt); skotaren syns som vit mittlinje (*-mitt). Tidigare dagar bleknar med åldern.
    // Skotarläget: skördarens stråk lite svagare (skotarlageSpar under kartSpar). Stråken ligger under basvägen (lib/lagerOrdning).
    const stila = (namn: string, roll: 'skordare' | 'skotare', art: 'egen' | 'hist' | 'andras') => {
      const s = kartSpar(art, skotarKorvy, korspTjEff);
      satt(`${namn}-line`, 'line-color', s.farg); satt(`${namn}-line`, 'line-width', s.bredd); satt(`${namn}-line`, 'line-opacity', s.opacitet);
      satt(`${namn}-line`, 'line-dasharray', s.streck ? [...s.streck] : null);
      satt(`${namn}-casing`, 'line-color', s.kantFarg); satt(`${namn}-casing`, 'line-width', s.kantBredd); satt(`${namn}-casing`, 'line-opacity', s.kantOpacitet); satt(`${namn}-casing`, 'line-blur', s.kantSudd);
    };
    if (hyttRoll) { stila('hyttspar-egen', hyttRoll, 'egen'); stila('hyttspar-hist', hyttRoll, 'hist'); }
    if (andrasRoll) stila('hyttspar-andras', andrasRoll, 'andras');
    // Den vita mittlinjen är skotarens spår → följer skotarens tjocklek (Mellan = som förut).
    for (const namn of ['hyttspar-egen', 'hyttspar-hist', 'hyttspar-andras']) satt(`${namn}-mitt`, 'line-width', mittBredd(korspTjEff));
  }, [hyttRoll, andrasRoll, mapLibreReady, korvyActive, skotarKorvy, korspTjEff?.skordare, korspTjEff?.skotare]);
}

/** Block D ur page.tsx (rad 9152–9233). */
export function useKorvyLagerSynlighet(p: { mapInstanceRef: MapRef; mapLibreReady: boolean; korvyActive: boolean; skotarKorvy: boolean; korvyBasKarta: Kartlager; overlays: any }) {
  const { mapInstanceRef, mapLibreReady, korvyActive, skotarKorvy, korvyBasKarta, overlays } = p;
  // === Körvy-lager-toggles: hyttspår (Mitt spår + andras spår) ===
  // KEEP_PREFIX-whitelisten tänder alla hyttspar-* när körvyn aktiveras; dessa toggles släcker
  // igen per enhet. korvyBasKarta i deps → applicera OM efter att whitelisten kört (körs efter
  // den i filordningen → vinner). Utanför körvyn hålls de släckta (planeringsvyn ritar planspår).
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    const mitt = (overlays.mittSpar && korvyActive) ? 'visible' : 'none';
    const andras = (overlays.andrasSpar && korvyActive) ? 'visible' : 'none';
    for (const id of ['hyttspar-egen-casing', 'hyttspar-egen-line', 'hyttspar-hist-casing', 'hyttspar-hist-line']) {
      try { if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', mitt); } catch { /* */ }
    }
    for (const id of ['hyttspar-andras-casing', 'hyttspar-andras-line']) {
      try { if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', andras); } catch { /* */ }
    }
    // Mittlinjen (skotaren har kört här) bygger på båda maskinernas spår → syns när båda är påslagna.
    const mittlinje = mitt === 'visible' && andras === 'visible' ? 'visible' : 'none';
    for (const id of ['hyttspar-egen-mitt', 'hyttspar-hist-mitt', 'hyttspar-andras-mitt']) {
      try { if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', mittlinje); } catch { /* */ }
    }
  }, [overlays.mittSpar, overlays.andrasSpar, korvyActive, korvyBasKarta, skotarKorvy, mapLibreReady]);

  // (Tryck-på-stråk för att "välja stråk" borttaget tillsammans med autopanelen — högarna +
  // hög-tryck-popupen är enda vägen; inget stråk-val, ingen emfas.)

  // === KÖRVY: visibility-toggle för alla immersion-layers + markers-layer alignment ===
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    const vis = korvyActive ? 'visible' : 'none';
    // Skenet ska ligga UNDER väglagren även om det skapades innan de fanns (ordningen avgörs här, vid varje körvy-växling).
    try {
      const forsta = forstaVagLagerId(map.getStyle().layers.map((l: any) => l.id));
      if (map.getLayer(BASVAG_SKEN_ID) && forsta && forsta !== BASVAG_SKEN_ID) map.moveLayer(BASVAG_SKEN_ID, forsta);
    } catch {}
    // Maskinen är EN pil (maskin-symbol). Käglan, strecket framåt (gps-cone-fill) och pricken (maskin-ring/-halo) tänds aldrig längre.
    const layers = [BASVAG_SKEN_ID, 'maskin-symbol', 'bg-korvy', 'hillshade-korvy'];
    for (const id of ['gps-cone-fill', 'maskin-halo', 'maskin-ring']) { try { if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'none'); } catch {} }
    for (const id of layers) {
      try { if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', vis); } catch {}
    }
    // Symbolerna är alltid billboards ('viewport'): raka mot skärmen, aldrig på sniskan eller roterade med kartan. Layer-definitionen (rad ~993-1013) lämnas orörd.
    // Edge-case: om markers-layer ännu inte finns (icons laddas async i marker-symbol-
    // setupen) hoppas toggle över — körvy fortsätter med viewport-default tills layern
    // dyker upp och nästa korvyActive-flip applicerar map-alignment.
    try {
      if (map.getLayer('markers-layer')) {
        const align = 'viewport';   // RAKA symboler överallt (Martin 2026-11-19): 'map' lade dem på sniskan i 3D och snurrade dem med kartan
        map.setLayoutProperty('markers-layer', 'icon-pitch-alignment', align);
        map.setLayoutProperty('markers-layer', 'icon-rotation-alignment', align);
      }
    } catch (e) { console.error('[Körvy] alignment-toggle failed:', e); }
    return () => {
      // Återställ till planeringsvyns default vid effekt-rerun + komponent-unmount.
      try {
        if (map.getLayer('markers-layer')) {
          map.setLayoutProperty('markers-layer', 'icon-pitch-alignment', 'viewport');
          map.setLayoutProperty('markers-layer', 'icon-rotation-alignment', 'viewport');
        }
      } catch {}
    };
  }, [korvyActive, mapLibreReady]);

  // === KÖRVY: platt mark + låg maxPitch (STEG 1) ===
  // Körvy 2D ska kännas som en platt, lätt lutad bilkarta. Tidigare bumpades terräng-
  // exaggeration till 1.8 + maxPitch 85 för en brant 3D-lutning (78°) — men det var
  // 3D-terrängen som förvrängde stenmurar/markeringar. Nu: exaggeration 1.0 (naturlig,
  // oförvrängd mark) och maxPitch 60 (den lätta 28°-lutningen behöver ingen brant tilt).
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    try {
      if (map.getSource('terrain-dem')) {
        map.setTerrain({ source: 'terrain-dem', exaggeration: 1.0 } as any);
      }
    } catch (e) { console.error('[Körvy] setTerrain:', e); }
    try {
      if (typeof (map as any).setMaxPitch === 'function') {
        (map as any).setMaxPitch(60);
      }
    } catch (e) { console.error('[Körvy] setMaxPitch:', e); }
  }, [korvyActive, mapLibreReady]);
}

/** Block E ur page.tsx (rad 9335–9347). */
export function useKorvyEtiketter(p: { mapInstanceRef: MapRef; mapLibreReady: boolean; korvyActive: boolean }) {
  const { mapInstanceRef, mapLibreReady, korvyActive } = p;
  // 5) Visa/dölj Körvy-labels (typ + avstånd) på markeringar inom 200m + lines emphasis
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    try {
      if (map.getLayer('markers-korvy-label')) {
        map.setLayoutProperty('markers-korvy-label', 'visibility', korvyActive ? 'visible' : 'none');
      }
      if (map.getLayer('lines-korvy-emphasis')) {
        map.setLayoutProperty('lines-korvy-emphasis', 'visibility', korvyActive ? 'visible' : 'none');
      }
    } catch { /* layer not ready */ }
  }, [korvyActive, mapLibreReady]);
}
