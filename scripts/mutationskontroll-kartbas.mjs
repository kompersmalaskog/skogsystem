// Mutationskontroll för kartbasens hooks (steg 4F-1: lib/hooks/useKartBasSynk.ts + lib/hooks/useKartLagerVisning.ts + sidans anrop; 4N-1 del 2: lib/hooks/useKartLagerVal.ts): varje beteende ska bli RÖTT när EN sak ändras.
// Motorn: scripts/mutationsmotor.mjs.
//
// Kör:  node scripts/mutationskontroll-kartbas.mjs   (EN tung körning åt gången: inte tillsammans med tsc/build/dev-server)
import { kor } from "./mutationsmotor.mjs";

const SYNK = "lib/hooks/useKartBasSynk.ts";
const VIS = "lib/hooks/useKartLagerVisning.ts";
const SIDA = "components/planering/PlannerKarna.tsx";
const KARTBAS = "lib/hooks/useKartBas.ts";
const KLV = "lib/hooks/useKartLagerVal.ts";   // steg 4N-1 del 2: skyddslagren, Klar-symbolerna, dampaPa/hogarPa och lagervisningen
const TESTER = ["lib/hooks/useKartBasLager.test.tsx", "lib/hooks/kartBas.vakter.test.ts", "lib/hooks/useKartBas.test.tsx", "lib/hooks/kartBasState.vakter.test.ts", "lib/hooks/useKartLagerVal.test.tsx", "lib/hooks/traktGeometri.vakter.test.ts", "lib/skotarHogar.test.ts", "lib/korvySkyddslager.test.ts", "lib/lagerMenyDubbletter.test.ts", "lib/lagerOpacitet.test.ts", "lib/gpsRender.vakter.test.ts"];

const M = [
  // kamerasynk
  ["move-lyssnaren tas inte bort vid avmontering", "map.off('move', onMove);", "", SYNK],
  ["varje move ger en egen omrendering (ingen throttle)", "if (rafIdRef.current === null) {", "if (true) {", SYNK],
  ["kartMoveRenderRef ignoreras", "if (!kartMoveRenderRef.current) return;", "", SYNK],
  ["kartMoveRenderRef börjar falsk", "const kartMoveRenderRef = useRef(true);", "const kartMoveRenderRef = useRef(false);", SYNK],
  ["väntande bildruta avbryts inte", "if (rafIdRef.current !== null) cancelAnimationFrame(rafIdRef.current);", "", SYNK],
  // bakgrund
  ["satellit följer fel typ", "setVis('satellite-layer', mapType === 'satellite');", "setVis('satellite-layer', mapType === 'osm');", SYNK],
  ["Lantmäteri följer fel typ", "setVis('lm-layer', mapType === 'lantmateriet');", "setVis('lm-layer', mapType === 'terrain');", SYNK],
  ["OSM tänds aldrig", "setVis('osm-layer', mapType === 'osm');", "setVis('osm-layer', false);", SYNK],
  ["terrängen tänds aldrig", "setVis('terrain-layer', mapType === 'terrain');", "setVis('terrain-layer', false);", SYNK],
  ["bakgrundsbyte körs inte om vid ny karta", "}, [mapType, mapLibreReady]);", "}, [mapType]);", SYNK],
  // Vidas kartbild
  ["Vidas bild signeras inte", "const signeradUrl = await signeraKartfil(valtObjekt.kartbild_url);", "const signeradUrl = valtObjekt.kartbild_url;", SYNK],
  ["avbruten signering skapar ändå källan", "if (avbruten || !signeradUrl) return;", "if (!signeradUrl) return;", SYNK],
  ["kartbilden placeras fel (hörn)", "[b[1][1], b[1][0]], // top-right", "[b[0][1], b[1][0]], // top-right", SYNK],
  ["den gamla bilden göms inte vid byte", "if (map.getLayer('vida-layer')) map.setLayoutProperty('vida-layer', 'visibility', 'none');\n      const b", "const b", SYNK],
  ["bilden uppdateras inte när källan finns", "(map.getSource('vida-overlay') as any).updateImage({", "(map.getSource('vida-overlay') as any).uppdateraInte({", SYNK],
  ["lagret läggs ovanpå ritade features", "}, firstLineLayer?.id);", "});", SYNK],
  ["lagret tänds aldrig efter laddning", "if (map.getLayer('vida-layer')) map.setLayoutProperty('vida-layer', 'visibility', 'visible');\n      })();", "})();", SYNK],
  ["bilden göms inte när lagret är av", "} else {\n      if (map.getLayer('vida-layer')) map.setLayoutProperty('vida-layer', 'visibility', 'none');\n    }", "} else {\n    }", SYNK],
  ["hooken lämnar inte tillbaka kartMoveRenderRef", "return { kartMoveRenderRef };", "return { kartMoveRenderRef: { current: true } };", SYNK],
  // WMS / högar / GROT
  ["fastighetsgränsens WMS styrs även här", "if (id === 'fastighetsgranser') return;", "", VIS],
  ["lager utan rad kan tändas", "overlays[id] && !LAGER_UTAN_RAD.has(id) ? 'visible' : 'none'", "overlays[id] ? 'visible' : 'none'", VIS],
  ["skyddslagen följer inte förarens val i körvyn", "if (korvyActive) tillampaSkyddslager(map, skyddSlackta);", "", VIS],
  ["skyddslagen tillämpas även utanför körvyn", "if (korvyActive) tillampaSkyddslager(map, skyddSlackta);", "tillampaSkyddslager(map, skyddSlackta);", VIS],
  ["skyddsvalet i beroendena saknas", "}, [overlays, mapLibreReady, lagerTick, korvyActive, skyddSlackta]);", "}, [overlays, mapLibreReady, lagerTick, korvyActive]);", VIS],
  ["lagerTick saknas i WMS-beroendena", "}, [overlays, mapLibreReady, lagerTick, korvyActive, skyddSlackta]);", "}, [overlays, mapLibreReady, korvyActive, skyddSlackta]);", VIS],
  ["tårtorna kan tändas", "const tartor = 'none';", "const tartor = vis;", VIS],
  ["högarnas träffyta följer inte hogarPa", "if (map.getLayer('hogar-hit')) map.setLayoutProperty('hogar-hit', 'visibility', vis);", "if (map.getLayer('hogar-hit')) map.setLayoutProperty('hogar-hit', 'visibility', 'visible');", VIS],
  ["klustren kan tändas", "if (map.getLayer('hogar-cluster')) map.setLayoutProperty('hogar-cluster', 'visibility', tartor);", "if (map.getLayer('hogar-cluster')) map.setLayoutProperty('hogar-cluster', 'visibility', vis);", VIS],
  ["GROT-skuggan följer inte lagret", "if (map.getLayer('grot-shadow')) map.setLayoutProperty('grot-shadow', 'visibility', vis);", "", VIS],
  ["GROT-cirkeln följer inte lagret", "if (map.getLayer('grot-circle')) map.setLayoutProperty('grot-circle', 'visibility', vis);", "", VIS],
  ["GROT-effekten kör inte om vid lagerTick", "}, [overlays.grothogar, mapLibreReady, lagerTick]);", "}, [overlays.grothogar, mapLibreReady]);", VIS],
  // sidan
  ["useKartBas ropar inte kamerasynken (4N-1)", "const { kartMoveRenderRef } = useKartBasSynk({ mapInstanceRef, mapLibreReady, mapType, valtObjekt, overlays });", "const kartMoveRenderRef = { current: true };", KARTBAS],
  // useKartLagerVal (4N-1 del 2)
  ["useKartLagerVal ropar inte lagervisningen", "  useKartLagerVisning({ mapInstanceRef, mapLibreReady, overlays, lagerTick, korvyActive, skyddSlackta: skyddSlackta, hogarPa, skotarKorvy });", "", KLV],
  ["useKartLagerVal skickar fel hogarPa", "overlays, lagerTick, korvyActive, skyddSlackta: skyddSlackta, hogarPa, skotarKorvy });", "overlays, lagerTick, korvyActive, skyddSlackta: skyddSlackta, hogarPa: true, skotarKorvy });", KLV],
  ["useKartLagerVal skickar inte skyddslagren till lagervisningen", "skyddSlackta: skyddSlackta, hogarPa, skotarKorvy });", "skyddSlackta: new Set<string>(), hogarPa, skotarKorvy });", KLV],
  ["useKartLagerVal ropar inte skyddslagren", "useKorvySkyddslager(maskinId, objektId);", "{ slackta: new Set<string>(), slacktaRef: { current: new Set<string>() }, vaxla: (_: string) => {} };", KLV],
  ["useKartLagerVal ropar inte Klar-hooken", "useKorvyKlar(maskinId, objektId);", "{ klara: new Set<string>(), vaxla: (_: string) => {} };", KLV],
  ["skyddslagren får fel objekt", "useKorvySkyddslager(maskinId, objektId)", "useKorvySkyddslager(maskinId, null)", KLV],
  ["skyddslagren får fel maskin", "useKorvySkyddslager(maskinId, objektId)", "useKorvySkyddslager(null, objektId)", KLV],
  ["Klar-hooken får fel objekt", "useKorvyKlar(maskinId, objektId)", "useKorvyKlar(maskinId, null)", KLV],
  ["Klar-hooken får fel maskin", "useKorvyKlar(maskinId, objektId)", "useKorvyKlar(null, objektId)", KLV],
  ["dampaPa gäller även skotarens körvy", "const dampaPa = korvyActive && !skotarKorvy;", "const dampaPa = korvyActive;", KLV],
  ["dampaPa gäller även planeringsvyn", "const dampaPa = korvyActive && !skotarKorvy;", "const dampaPa = !skotarKorvy;", KLV],
  ["hogarPa räknas utan skotarläget", "const hogarPa = hogarSynliga(overlays, skotarKorvy);", "const hogarPa = hogarSynliga(overlays, false);", KLV],
  ["hogarPa ger alltid sant", "const hogarPa = hogarSynliga(overlays, skotarKorvy);", "const hogarPa = true;", KLV],
  ["useKartLagerVal returnerar inte skyddslagren", "return { skyddSlackta, skyddSlacktaRef, vaxlaSkyddslager,", "return { skyddSlackta: new Set<string>(), skyddSlacktaRef, vaxlaSkyddslager,", KLV],
  ["useKartLagerVal returnerar fel växla-funktion", "vaxlaSkyddslager, klaraSymboler, vaxlaKlarSymbol,", "vaxlaSkyddslager: vaxlaKlarSymbol, klaraSymboler, vaxlaKlarSymbol,", KLV],
  ["useKartLagerVal returnerar inte Klar-symbolerna", "klaraSymboler, vaxlaKlarSymbol, dampaPa", "klaraSymboler: new Set<string>(), vaxlaKlarSymbol, dampaPa", KLV],
  // sidan
  ["sidan skickar fel maskin till useKartLagerVal", "maskinId: enhetMaskinId ?? maskinSomParam ?? null, objektId:", "maskinId: enhetMaskinId ?? null, objektId:", SIDA],
  ["sidan skickar fel objekt till useKartLagerVal", "objektId: valtObjekt?.id ? String(valtObjekt.id) : null,\n  });", "objektId: null,\n  });", SIDA],
  ["sidan skickar fel körvy till useKartLagerVal", "mapInstanceRef, mapLibreReady, overlays, lagerTick, korvyActive, skotarKorvy,\n    maskinId", "mapInstanceRef, mapLibreReady, overlays, lagerTick, korvyActive: false, skotarKorvy,\n    maskinId", SIDA],
  ["sidan tar inte emot dampaPa", "vaxlaKlarSymbol, dampaPa, hogarPa } = useKartLagerVal(", "vaxlaKlarSymbol, hogarPa } = useKartLagerVal(", SIDA],
];

kor({ filer: [SYNK, VIS, SIDA, KARTBAS, KLV], tester: TESTER, standardFil: SYNK, mutationer: M });
