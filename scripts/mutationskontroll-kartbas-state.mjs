// Mutationskontroll för useKartBas (steg 4N-1 del 1: lib/hooks/useKartBas.ts + sidans anrop): varje beteende ska bli RÖTT när EN sak ändras.
// Motorn: scripts/mutationsmotor.mjs.
//
// Kör:  node scripts/mutationskontroll-kartbas-state.mjs   (EN tung körning åt gången; rör components/planering/PlannerKarna.tsx — kör aldrig medan en golden-körning pågår)
import { kor } from "./mutationsmotor.mjs";

const HOOK = "lib/hooks/useKartBas.ts";
const SIDA = "components/planering/PlannerKarna.tsx";
const TESTER = ["lib/hooks/useKartBas.test.tsx", "lib/hooks/kartBasState.vakter.test.ts", "lib/hooks/kartBas.vakter.test.ts", "lib/hooks/traktGeometri.vakter.test.ts", "lib/kartlager.vakter.test.ts", "lib/kartanTydligare.vakter.test.ts"];

const M = [
  // hookens ordning och innehåll
  ["useMapLayers anropas före useKartReglage", "  const kartReglage = useKartReglage();\n", "  const [overlays, setOverlays] = useMapLayers();\n  const kartReglage = useKartReglage();\n", HOOK],
  ["useKartBasSynk anropas före brandrisk-effekten", "  const { kartMoveRenderRef } = useKartBasSynk({ mapInstanceRef, mapLibreReady, mapType, valtObjekt, overlays });\n", "", HOOK],
  ["useKartBasSynk får fel mapType", "useKartBasSynk({ mapInstanceRef, mapLibreReady, mapType, valtObjekt, overlays })", "useKartBasSynk({ mapInstanceRef, mapLibreReady, mapType: 'osm', valtObjekt, overlays })", HOOK],
  ["useKartBasSynk får fel objekt", "useKartBasSynk({ mapInstanceRef, mapLibreReady, mapType, valtObjekt, overlays })", "useKartBasSynk({ mapInstanceRef, mapLibreReady, mapType, valtObjekt: null, overlays })", HOOK],
  ["useKartBasSynk får inte kartinstansen", "useKartBasSynk({ mapInstanceRef, mapLibreReady, mapType, valtObjekt, overlays })", "useKartBasSynk({ mapInstanceRef: { current: null }, mapLibreReady, mapType, valtObjekt, overlays })", HOOK],
  // startvärden
  ["kartans startpunkt ändras", "useState({ lat: 57.1052, lng: 14.8261 })", "useState({ lat: 57.1, lng: 14.8 })", HOOK],
  ["startzoomen ändras", "const [mapZoom, setMapZoom] = useState(16);", "const [mapZoom, setMapZoom] = useState(15);", HOOK],
  ["kartan är dold från start", "const [showMap, setShowMap] = useState(true);", "const [showMap, setShowMap] = useState(false);", HOOK],
  ["mapLibreReady är sann från start", "const [mapLibreReady, setMapLibreReady] = useState(false);", "const [mapLibreReady, setMapLibreReady] = useState(true);", HOOK],
  ["lagerTick börjar inte på noll", "const [lagerTick, setLagerTick] = useState(0);", "const [lagerTick, setLagerTick] = useState(1);", HOOK],
  // brandrisken
  ["brandrisken läses även när lagret är av", "if (!overlays.brandrisk) { setBrandriskData(null); return; }", "", HOOK],
  ["brandrisken rundar mittpunkten fel", "const lng = mapCenter.lng.toFixed(1);", "const lng = mapCenter.lng.toFixed(2);", HOOK],
  ["brandriskens fel ger ett värde", ".catch(() => setBrandriskData(null));", ".catch(() => setBrandriskData({ fwiindex: 0, grassfire: 0, fwi: 0, date: '' }));", HOOK],
  ["brandrisken läser inte om vid ny mittpunkt", "}, [overlays.brandrisk, mapCenter.lat, mapCenter.lng]);", "}, [overlays.brandrisk]);", HOOK],
  ["brandriskens saknade index blir 0", "const fwiindex = today.parameters.find((p: any) => p.name === 'fwiindex')?.values[0] ?? -1;", "const fwiindex = today.parameters.find((p: any) => p.name === 'fwiindex')?.values[0] ?? 0;", HOOK],
  // rågång och etiketter
  ["rågången räknas inte om vid ny geometri", "const ragang = useMemo(() => byggRagang(traktGeo), [traktGeo]);", "const ragang = useMemo(() => byggRagang(traktGeo), []);", HOOK],
  ["ragangRef sätts inte", "  ragangRef.current = ragang;\n", "", HOOK],
  ["etiketterna räknas inte om vid ny geometri", "const vidaEtiketter = useMemo(() => vidaEtikettPunkter(traktGeo), [traktGeo]);", "const vidaEtiketter = useMemo(() => vidaEtikettPunkter(traktGeo), []);", HOOK],
  // utlämning
  ["hooken lämnar inte tillbaka mapInstanceRef", "ragang, ragangRef, vidaEtiketter, mapStyleConfig, mapInstanceRef, kartMoveRenderRef,", "ragang, ragangRef, vidaEtiketter, mapStyleConfig, kartMoveRenderRef,", HOOK],
  ["hooken lämnar inte tillbaka setOverlays", "mapType, setMapType, kartReglage, overlays, setOverlays, lagerTick, setLagerTick,", "mapType, setMapType, kartReglage, overlays, lagerTick, setLagerTick,", HOOK],
  // sidan
  ["sidan anropar inte useKartBas", "  } = useKartBas({ valtObjekt });\n", "  } = { mapInstanceRef: { current: null } } as any;\n", SIDA],
  ["sidan skickar fel objekt till useKartBas", "} = useKartBas({ valtObjekt });", "} = useKartBas({ valtObjekt: null });", SIDA],
  ["fartmätarens effekt hamnar efter useKartBas", "  useEffect(() => { try { setFartMatarePa(fartPa(window.location.search, window.localStorage)); } catch { /* */ } }, []);\n", "", SIDA],
  ["skärmstorlekens effekt hamnar före useKartBas", "  // === Kartans bas: kartans läge, bakgrunden, överlägg, reglage, MapLibre-tillstånd, SMHI-brandrisk och useKartBasSynk → lib/hooks/useKartBas (steg 4N-1 del 1) ===\n", "  useEffect(() => { setScreenSize({ width: window.innerWidth, height: window.innerHeight }); }, []);\n  // === Kartans bas: kartans läge, bakgrunden, överlägg, reglage, MapLibre-tillstånd, SMHI-brandrisk och useKartBasSynk → lib/hooks/useKartBas (steg 4N-1 del 1) ===\n", SIDA],
  ["sidan deklarerar kartinstansen igen", "  // Hämta skärmstorlek på klienten\n", "  const mapInstanceRef2 = useRef<any>(null);\n  // Hämta skärmstorlek på klienten\n", SIDA],
];

kor({ filer: [HOOK, SIDA], tester: TESTER, standardFil: HOOK, mutationer: M });
