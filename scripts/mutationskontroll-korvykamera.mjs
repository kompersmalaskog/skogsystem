// Mutationskontroll för kamera/följ och minikartans koppling (steg 3E-3, lib/hooks/useKorvyKamera.ts + useMinikartaKoppling.ts): varje beteende ska bli RÖTT när EN sak ändras. Motorn: scripts/mutationsmotor.mjs.
//
// Kör:  node scripts/mutationskontroll-korvykamera.mjs   (EN tung körning åt gången: inte tillsammans med tsc/build/dev-server)
import { kor } from "./mutationsmotor.mjs";

const HOOK = "lib/hooks/useKorvyKamera.ts";
const MINI = "lib/hooks/useMinikartaKoppling.ts";
const TESTER = ["lib/hooks/useKorvyKamera.test.tsx", "lib/hooks/useMinikartaKoppling.test.tsx", "lib/hooks/korvyKamera.vakter.test.ts"];

const M = [
  ["kameran sparas aldrig vid öppning", "if (!korvyPrevCameraRef.current) {\n        const c = map.getCenter();", "if (false) {\n        const c = map.getCenter();", HOOK],
  ["startsekvensen äger inte kameran", "if (startKameraLasRef.current) return;   // sekvensen äger kameran", "", HOOK],
  ["körvyns pitch är fel", "pitch: 28,\n        bearing: liveKartBearing(),\n        padding: { top: topPad, bottom: 0, left: 0, right: 0 },\n        duration: 800,", "pitch: 0,\n        bearing: liveKartBearing(),\n        padding: { top: topPad, bottom: 0, left: 0, right: 0 },\n        duration: 800,", HOOK],
  ["starten använder standardzoomen i stället för förarens", "zoom: korvyGrundzoomRef.current,\n        // STEG 1", "zoom: 17.5,\n        // STEG 1", HOOK],
  ["kameran sätts inte tillbaka vid stängning", "korvyPrevCameraRef.current = null;\n    }\n    // eslint-disable-next-line react-hooks/exhaustive-deps\n  }, [korvyActive, mapLibreReady]);", "    }\n    // eslint-disable-next-line react-hooks/exhaustive-deps\n  }, [korvyActive, mapLibreReady]);", HOOK],
  ["kön tas med prickar", "&& !!m.isMarker && !arPrick(m.type));", "&& !!m.isMarker);", HOOK],
  ["kön tar fler än tre", "items.slice(0, 3)", "items.slice(0, 4)", HOOK],
  ["kön har fel kö-fönster", "if (dist > 300) continue;", "if (dist > 3000) continue;", HOOK],
  ["kön sorteras inte", "items.sort((a, b) => a.dist - b.dist);", "", HOOK],
  ["skotarläget får skördarens kö", "if (skotarKorvy) { korvyNextItemsRef.current = []; return; }", "", HOOK],
  ["följet rör kartan trots paus", "if (korvyFollowPaused) return;\n    // Startsekvensen", "\n    // Startsekvensen", HOOK],
  ["följet rör kartan under startsekvensen", "if (startKameraLasNu) return;\n    const map", "\n    const map", HOOK],
  ["närhets-zoomen lerpas inte", "korvyZoomRef.current += (rawZoom - korvyZoomRef.current) * 0.35;", "korvyZoomRef.current = rawZoom;", HOOK],
  ["följet hoppar aldrig över en för tidig fix", "if (fixNu !== foljFixRef.current && foljForraRef.current && nuMs - foljForraRef.current < foljMinMsRef.current) { rakna('foljHoppad'); return; }", "", HOOK],
  ["följet hoppar över även omkörningar av samma fix", "if (fixNu !== foljFixRef.current && foljForraRef.current", "if (foljForraRef.current", HOOK],
  ["följet glider med fast tid", "duration: foljTid(foljForraRef.current ? nuMs - foljForraRef.current : null),", "duration: 500,", HOOK],
  ["följet kör följ per fix inte alls (ingen GPS-effekt)", "useGpsEffekt(gps, mt('folj', () => {", "useEffect(mt('folj', () => {", HOOK],
  ["landar-rätt kör flera gånger", "startKameraAssertGjordRef.current = true;\n    korvyZoomRef.current", "korvyZoomRef.current", HOOK],
  ["drag pausar utan äkta gest", "if (korvyOppenRef.current && e && e.originalEvent) setKorvyFollowPaused(true);", "if (korvyOppenRef.current) setKorvyFollowPaused(true);", HOOK],
  ["hjulzoomen pausar inte", "map.on('zoom', onDrag);\n    return", "return", HOOK],
  ["nyp pausar inte", "map.on('zoomstart', onDrag);\n", "", HOOK],
  ["pausen släpps inte när körvyn stängs", "useEffect(() => { if (!korvyActive) setKorvyFollowPaused(false); }, [korvyActive]);", "", HOOK],
  ["Centrera släpper inte pausen", "setKorvyFollowPaused(false);\n      slappHandRotation();   // Centrera", "slappHandRotation();   // Centrera", HOOK],
  ["Centrera i körvyn använder standardzoomen", "const zoom = korvyProximityZoom(korvyNextItemsRef.current[0]?.dist ?? null, korvyGrundzoomRef.current);\n      korvyZoomRef.current = zoom;   // följet", "const zoom = korvyProximityZoom(korvyNextItemsRef.current[0]?.dist ?? null, 17.5);\n      korvyZoomRef.current = zoom;   // följet", HOOK],
  ["Centrera i planeringen zoomar ut", "zoom: Math.max(map.getZoom(), 16)", "zoom: 16", HOOK],
  ["Centrera i planeringen följer", "map.flyTo({ center: [pos.lon, pos.lat], zoom: Math.max(map.getZoom(), 16), duration: 600 });", "map.flyTo({ center: [pos.lon, pos.lat], zoom: Math.max(map.getZoom(), 16), duration: 600 }); setKorvyFollowPaused(false);", HOOK],
  ["Centrera utan position kraschar inte men gör något", "if (!map || !pos) return;\n    if (navigator.vibrate)", "if (!map) return;\n    if (navigator.vibrate)", HOOK],
  ["Spara zoomen sparar inte", "const z = sparaKorvyGrundzoom(map.getZoom());", "const z = 17.5 as number | null;", HOOK],
  ["Spara zoomen släpper inte pausen", "korvyZoomRef.current = z;\n    setKorvyFollowPaused(false);", "korvyZoomRef.current = z;", HOOK],
  ["Spara zoomen visar inget kvitto", "setZoomKvitto(true);\n  };", "};", HOOK],
  ["kvittot försvinner aldrig av sig själv", "const t = setTimeout(() => setZoomKvitto(false), ZOOM_KVITTO_MS);", "const t = setTimeout(() => {}, ZOOM_KVITTO_MS);", HOOK],
  ["zoomvalet stängs inte när Centrera försvinner", "useEffect(() => { if (!korvyActive || !centreraSynlig) setZoomValOppen(false); }, [korvyActive, centreraSynlig]);", "", HOOK],
  ["kompassen släpps inte vid kompasstryck", "const slappHandRotation = hand.slapp;\n  const kompassTryck = () => {\n    const map = mapInstanceRef.current;\n    slappHandRotation();", "const slappHandRotation = hand.slapp;\n  const kompassTryck = () => {\n    const map = mapInstanceRef.current;", HOOK],
  ["kompassen pausar inte följet", "() => setKorvyFollowPaused(true));\n  const slappHandRotation", "() => {});\n  const slappHandRotation", HOOK],
  ["tillbaka-till-följ släpper inte pausen", "if (!map || !pos) return;\n    setKorvyFollowPaused(false);\n    const zoom = korvyProximityZoom", "if (!map || !pos) return;\n    const zoom = korvyProximityZoom", HOOK],
  ["markhöjden städar inte intervallet", "return () => { clearInterval(iv); try {", "return () => { try {", HOOK],
  ["markhöjden rättas under startsekvensen", "const jamka = () => { if (!startKameraLasRef.current) jamkaMarkhojd(map); };", "const jamka = () => { jamkaMarkhojd(map); };", HOOK],
  ["Centrera-knappen syns i körvyn utan paus", "centreraKnappSynlig({ korvy: korvyActive, harPosition: harGpsPos, foljningPausad: korvyFollowPaused, kartaFranPosition })", "centreraKnappSynlig({ korvy: korvyActive, harPosition: harGpsPos, foljningPausad: true, kartaFranPosition })", HOOK],
  ["minikartan tillåts utanför maskinläget", "tillatet: !!(maskinlage || maskinSomParam),", "tillatet: true,", MINI],
  ["testläget flaggas inte", "testlage: !!testlage,", "testlage: false,", MINI],
  ["maskinen är enhetens trots testläge", "const miniMaskinId = testlage?.maskinId ?? enhetMaskinId;", "const miniMaskinId = enhetMaskinId;", MINI],
  ["körvyn gäller utan objekt", "korvyActive: !!(korvyActive && valtObjekt),", "korvyActive: !!korvyActive,", MINI],
  ["egna traktgränser tas inte med", "...markers.filter((m: any) => m.isLine && m.lineType === 'boundary' && m.path?.length > 2)", "...([] as any[])", MINI],
  ["Stora kartan stänger inte maskinlådan", "tillStora: () => { setMaskinMenyOppen(false); aterFoljKarta(); },", "tillStora: () => { aterFoljKarta(); },", MINI],
  ["Stora kartan sätter inte tillbaka följet", "tillStora: () => { setMaskinMenyOppen(false); aterFoljKarta(); },", "tillStora: () => { setMaskinMenyOppen(false); },", MINI],
  ["kortet stängs inte när maskinen börjar köra", "borjadeKora: () => { stangTraktKort(); setMarkerMenuOpen(null); },", "borjadeKora: () => { setMarkerMenuOpen(null); },", MINI],
  ["kort ritas alltid i stora fönstret", "mini.kartaIMini && mini.handtag ? createPortal(n, mini.handtag.doc.body) : n", "n", MINI],
  ["kort ritas i minifönstret även när kartan är i stora", "mini.kartaIMini && mini.handtag ? createPortal", "mini.handtag ? createPortal", MINI],
  ["kartan läses vid första renderingen", "karta: () => mapInstanceRef.current,", "karta: ((k) => () => k)(mapInstanceRef.current),", MINI],
];

kor({ filer: [HOOK, MINI], tester: TESTER, standardFil: HOOK, mutationer: M });
