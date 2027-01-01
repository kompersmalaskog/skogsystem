// Mutationskontroll för skotarlägets avläggs-kartlager (steg 4B, lib/hooks/useAvlaggKarta.ts): varje beteende ska bli RÖTT när EN sak ändras. Motorn: scripts/mutationsmotor.mjs.
//
// Kör:  node scripts/mutationskontroll-avlaggkarta.mjs   (EN tung körning åt gången: inte tillsammans med tsc/build/dev-server)
import { kor } from "./mutationsmotor.mjs";

const HOOK = "lib/hooks/useAvlaggKarta.ts";
const SIDA = "components/planering/PlannerKarna.tsx";
const TESTER = ["lib/hooks/useAvlaggKarta.test.tsx", "lib/hooks/avlaggKarta.vakter.test.ts"];

const M = [
  ["lagren läggs aldrig till", "try { skotarOrigFilterRef.current = laggTillAvlaggslager(map); }", "try { skotarOrigFilterRef.current = {}; }", HOOK],
  ["lagren läggs till utan skotarläge", "if (!map || !mapLibreReady || !skotarLassAktiv) return;\n    try { skotarOrigFilterRef", "if (!map || !mapLibreReady) return;\n    try { skotarOrigFilterRef", HOOK],
  ["lagren tas inte bort", "try { taBortAvlaggslager(map, skotarOrigFilterRef.current); skotarOrigFilterRef.current = {}; }", "try { skotarOrigFilterRef.current = {}; }", HOOK],
  ["gamla filtren sätts inte tillbaka", "try { taBortAvlaggslager(map, skotarOrigFilterRef.current); skotarOrigFilterRef.current = {}; }", "try { taBortAvlaggslager(map, {}); skotarOrigFilterRef.current = {}; }", HOOK],
  ["lagren läggs inte om vid baskartebyte", "}, [skotarLassAktiv, mapLibreReady, korvyBasKarta]);\n  useEffect(() => {\n    const map = mapInstanceRef.current;\n    if (!map || !mapLibreReady || !skotarLassAktiv) return;\n    const src", "}, [skotarLassAktiv, mapLibreReady]);\n  useEffect(() => {\n    const map = mapInstanceRef.current;\n    if (!map || !mapLibreReady || !skotarLassAktiv) return;\n    const src", HOOK],
  ["källan får aldrig data", "src.setData(avlaggFeatures(avlagg, skotarValtAvlagg));", "", HOOK],
  ["valt avlägg syns inte i källan", "src.setData(avlaggFeatures(avlagg, skotarValtAvlagg));", "src.setData(avlaggFeatures(avlagg, null));", HOOK],
  ["källan skrivs inte om när avläggen ändras", "}, [skotarLassAktiv, mapLibreReady, korvyBasKarta, avlagg, skotarValtAvlagg]);", "}, [skotarLassAktiv, mapLibreReady, korvyBasKarta, skotarValtAvlagg]);", HOOK],
  ["källan skrivs inte om när valt ändras", "}, [skotarLassAktiv, mapLibreReady, korvyBasKarta, avlagg, skotarValtAvlagg]);", "}, [skotarLassAktiv, mapLibreReady, korvyBasKarta, avlagg]);", HOOK],
  ["tryck lyssnas inte", "map.on('click', 'skotar-avlagg-hit', onKlick);", "", HOOK],
  ["tryck-lyssnaren städas inte", "return () => { try { map.off('click', 'skotar-avlagg-hit', onKlick); } catch { /* */ } };", "return () => {};", HOOK],
  ["tryck gäller utan skotarläge", "if (!map || !mapLibreReady || !skotarLassAktiv) return;\n    const onKlick", "if (!map || !mapLibreReady) return;\n    const onKlick", HOOK],
  ["ritläge stänger inte trycket", "|| plusRadOppenRef.current || ritlageRef.current) return;\n      const id", "|| plusRadOppenRef.current) return;\n      const id", HOOK],
  ["plusdockan stänger inte trycket", "|| selectedSymbolRef.current || plusRadOppenRef.current ||", "|| selectedSymbolRef.current ||", HOOK],
  ["vald symbol stänger inte trycket", "|| korvyFigurAktivRef.current || selectedSymbolRef.current ||", "|| korvyFigurAktivRef.current ||", HOOK],
  ["figur/mät stänger inte trycket", "|| hornEditActiveRef.current || korvyFigurAktivRef.current ||", "|| hornEditActiveRef.current ||", HOOK],
  ["hörnredigering stänger inte trycket", "|| omradeRitningRef.current || hornEditActiveRef.current ||", "|| omradeRitningRef.current ||", HOOK],
  ["områdesritning stänger inte trycket", "if (skotningDrawingRef.current || omradeRitningRef.current ||", "if (skotningDrawingRef.current ||", HOOK],
  ["skotningsritning stänger inte trycket", "if (skotningDrawingRef.current || omradeRitningRef.current", "if (omradeRitningRef.current", HOOK],
  ["tryck utan id gör något", "if (!id) return;\n      featureClickedRef.current = true;", "featureClickedRef.current = true;", HOOK],
  ["featureClicked sätts aldrig", "if (!id) return;\n      featureClickedRef.current = true;\n      setSkotarValtAvlagg(id);", "if (!id) return;\n      setSkotarValtAvlagg(id);", HOOK],
  ["valt avlägg sätts aldrig", "      setSkotarValtAvlagg(id);\n      if (id.startsWith('egen:'))", "      if (id.startsWith('egen:'))", HOOK],
  ["egna avlägg öppnar inte markörmenyn", "setMarkerMenuOpen(Number(id.slice(5)) as any); return; }", "return; }", HOOK],
  ["egna avlägg öppnar även trakt-kortet", "setMarkerMenuOpen(Number(id.slice(5)) as any); return; }", "setMarkerMenuOpen(Number(id.slice(5)) as any); }", HOOK],
  ["Vida-avlägget hittas på fel nummer", "visaAvlaggNummer(String(x.properties.EXTRA_LABE ?? x.properties.LOPNR ?? '')) === nr", "visaAvlaggNummer(String(x.properties.LOPNR ?? '')) === nr", HOOK],
  ["Vida-avlägget hittas bland andra typer", "x?.properties?._typ === 'punkt' &&", "", HOOK],
  ["trakt-kortet byggs inte", "setTraktInfo(byggTraktKort(props));", "", HOOK],
  ["trakt-kortets nyckel sätts inte", "setTraktKortNyckel(nyckel);", "", HOOK],
  ["Vida-läget nollas inte", "setTraktKortVida(null);", "", HOOK],
  ["utkastet läses inte ur anteckningarna", "setAnteckningUtkast(nyckel ? (anteckningarRef.current[nyckel]?.text || '') : '');", "setAnteckningUtkast('');", HOOK],
  ["skrivläget nollas inte", "setAnteckningSkrivlage(false);", "", HOOK],
  ["svepet nollas inte", "setTraktKortSvepY(0);", "", HOOK],
  ["sidan flyttar tillbaka lager-logiken", "useAvlaggKarta({", "useAvlaggKartaX({", SIDA],
  ["ringen släcks aldrig", "if (skotarValtAvlagg && !traktInfo && !markerMenuOpen) setSkotarValtAvlagg(null);", "", SIDA],
];

kor({ filer: [HOOK, SIDA], tester: TESTER, standardFil: HOOK, mutationer: M });
