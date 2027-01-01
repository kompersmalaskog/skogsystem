// Mutationskontroll för trakt-geometrins hook (steg 4F-2: lib/hooks/useTraktGeometri.ts + sidans anrop): varje beteende ska bli RÖTT när EN sak ändras.
// Motorn: scripts/mutationsmotor.mjs.
//
// Kör:  node scripts/mutationskontroll-traktgeometri.mjs   (EN tung körning åt gången: inte tillsammans med tsc/build/dev-server)
import { kor } from "./mutationsmotor.mjs";

const HOOK = "lib/hooks/useTraktGeometri.ts";
const SIDA = "components/planering/PlannerKarna.tsx";
const TESTER = ["lib/hooks/useTraktGeometri.test.tsx", "lib/hooks/traktGeometri.vakter.test.ts", "lib/fokusTrakt.vakter.test.ts", "lib/traktTon.test.ts", "lib/kartanTydligare.vakter.test.ts", "lib/raaStil.test.ts"];

const M = [
  // hämtning och byte av trakt
  ["byte av trakt tömmer inte källan", "      src.setData({ type: 'FeatureCollection', features: [] });\n      setGeoTyper(new Set()); setGeoKategorier(new Set()); setTraktGeo(null); setTraktGeoHamtadFor(null);\n    }", "    }", HOOK],
  ["byte av trakt nollställer inte tillstånden", "      setGeoTyper(new Set()); setGeoKategorier(new Set()); setTraktGeo(null); setTraktGeoHamtadFor(null);\n    }", "    }", HOOK],
  ["inget objekt töms inte", "if (!valtObjekt?.id) { src.setData({ type: 'FeatureCollection', features: [] }); setGeoTyper", "if (!valtObjekt?.id) { setGeoTyper", HOOK],
  ["det sparade ritas inte direkt", "visa(sparad.geometri, true);", "", HOOK],
  ["serverfel river det sparade", "if (svar.status === 'fel' && visadVersion) {", "if (false) {", HOOK],
  ["samma version ritas om", "if (visadVersion && version === visadVersion) return;", "", HOOK],
  ["tomt svar för en Vida-trakt räknas som saknas", "forvantas: arVidaVo((valtObjekt as any).vo_nummer),", "forvantas: false,", HOOK],
  ["Vida-felet rapporteras inte", "vidaFel.rapportera(svar.status);", "", HOOK],
  ["GROT-jobbet hämtar sin egen geometri", "(valtObjekt as any).hor_till_objekt_id || valtObjekt.id;", "valtObjekt.id;", HOOK],
  ["geometrin får ingen stabil nyckel", "fc = medVidaNycklar(fc);", "", HOOK],
  ["geometrin får ingen fokus", "fc = medFokus(fc);", "", HOOK],
  ["ytor utan areal får ingen areal", "fc = medAreal(fc);", "", HOOK],
  ["svaret markeras inte som kommet", "setTraktGeoHamtadFor(valtObjekt.id);     // svaret kom: geometri FINNS", "                                           // svaret kom: geometri FINNS", HOOK],
  ["Övrigt räknas som hänsynsyta", "typer.add(arOvrigYta(f?.properties) ? 'ovrigtyta' : t)", "typer.add(t)", HOOK],
  ["kameran zoomar i planeringsvyn", "&& !korvyOppenRef.current && !objektListaVal) {", "&& !korvyOppenRef.current) {", HOOK],
  ["kameran zoomar medan startsekvensen äger den", "!startKameraLasRef.current && !korvyOppenRef.current", "!korvyOppenRef.current", HOOK],
  ["effekten kör inte om vid nytt försök", "[valtObjekt?.id, (valtObjekt as any)?.hor_till_objekt_id, mapLibreReady, vidaFel.forsok, geoOmTick]", "[valtObjekt?.id, (valtObjekt as any)?.hor_till_objekt_id, mapLibreReady]", HOOK],
  // hänsynsytor + synlighet
  ["körvyns hänsynsfyllning är planeringens", "fokusOpacitet(korvyActive ? KORVY_HANSYN_FYLLNING : PLAN_HANSYN_FYLLNING)", "fokusOpacitet(PLAN_HANSYN_FYLLNING)", HOOK],
  ["körvyns hänsynskant är planeringens", "korvyActive ? KORVY_HANSYN_KANT : PLAN_HANSYN_KANT", "PLAN_HANSYN_KANT", HOOK],
  ["traktdelarna följer en knapp", "set('trakt-gr-fill', true);", "set('trakt-gr-fill', !!overlays.hansyn);", HOOK],
  ["hänsynsknappen styr inte Övrigt", "set('trakt-ovrigt-fill', !!overlays.hansyn);", "", HOOK],
  ["nyckelbiotopen följer fel knapp", "set('trakt-nb-fill', !!overlays.traktNyckelbiotop);", "set('trakt-nb-fill', !!overlays.hansyn);", HOOK],
  ["fornlämningarna kan släckas", "for (const id of RAA_LAGER_ALLTID) set(id, true);", "for (const id of RAA_LAGER_ALLTID) set(id, !!overlays.traktLamning);", HOOK],
  ["Kör & fara styr inte kraftledningen", "for (const l of ['casing', 'line', 'stolpar', 'symbol']) set(`trakt-kraftledning-${l}`, !!overlays.korFara);", "", HOOK],
  ["Kör & fara styr inte träfflagret", "set('trakt-linje-hit', !!overlays.korFara);", "", HOOK],
  ["Kör & fara kan vara sparad släckt", "setOverlays(prev => prev.korFara ? prev : ({ ...prev, korFara: true }));", "", HOOK],
  ["Kör & fara forceras även utan objekt", "    if (!valtObjekt?.id) return;\n    setOverlays(", "    setOverlays(", HOOK],
  // fastighetsgräns
  ["rågången pumpas inte", "put(RAGANG_KALLOR.yta, ragang?.ytor);", "", HOOK],
  ["Vidas etiketter pumpas inte", "(map.getSource('trakt-etikett-source') as any)?.setData(vidaEtiketter);", "", HOOK],
  ["synligheten kör inte om när lagret byts", "}, [fastighetsSyn.vida, fastighetsSyn.lm, mapLibreReady]);", "}, [mapLibreReady]);", HOOK],
  ["Lantmäteri-gränsen tänds medan geometrin läses", "geometriLast: !valtObjekt?.id || traktGeoHamtadFor === valtObjekt.id,", "geometriLast: true,", HOOK],
  // reglagen
  ["bakgrundens styrka sätts inte på baslagren", "const paint = kartBasPaint(l, styrkaFor(kartReglage.styrkor, l));", "const paint = {};", HOOK],
  ["överläggens opacitet läggs inte på", "tillampaLagerOpacitet(map, kartReglage.lagerOp, skalaMinneRef.current);", "", HOOK],
  ["opacitetseffekten kör inte om vid ny geometri", "}, [kartReglage.lagerOp, overlays, mapLibreReady, valtObjekt?.id, korvyActive, traktGeoHamtadFor]);", "}, [kartReglage.lagerOp, overlays, mapLibreReady]);", HOOK],
  // delytor, numrering, justerade delar, nedtoning
  ["delytorna pumpas inte", "src.setData({\n      type: 'FeatureCollection',\n      features: traktdelDelar.map(d => ({", "src.setData({\n      type: 'FeatureCollection',\n      features: [].map((d: any) => ({", HOOK],
  ["traktgränsen tonar in varje gång", "traktTonatForRef.current !== oid) {", "true) {", HOOK],
  ["hänsyn räknas inte i nummerserien", "return k === 'hansyn' || k === 'ovrigt'; })", "return k === 'hansyn'; })", HOOK],
  ["egna ytor ingår inte i nummerserien", "m.isZone && m.zoneType && m.zoneType !== 'gallring'", "false", HOOK],
  ["numreringRef följer inte med", "useEffect(() => { numreringRef.current = objektNumrering; }, [objektNumrering]);", "", HOOK],
  ["traktdelDelarRef följer inte med", "useEffect(() => { traktdelDelarRef.current = traktdelDelar; }, [traktdelDelar]);", "", HOOK],
  ["nedtoningen räknas utan gräns-läsning", "if (!(traktGeoHamtadFor && valtObjekt?.id && traktGeoHamtadFor === valtObjekt.id)) return INGEN_TON;", "", HOOK],
  ["nedtoningen läggs ovanpå Vidas fastighetsnedtoning", "&& tonYta.features.length > 0 && !fastighetsSyn.vida ? 'visible' : 'none'", "&& tonYta.features.length > 0 ? 'visible' : 'none'", HOOK],
  ["justerade delar döljs inte", "const filter = ['!', ['in', ['get', '_partKey'], ['literal', hidden]]] as any;", "const filter = ['!', ['in', ['get', '_partKey'], ['literal', []]]] as any;", HOOK],
  ["justerade delar räknas på fel fält", "markers.filter((m: any) => m.fromVidaTd).map((m: any) => String(m.fromVidaTd))", "markers.filter((m: any) => m.fromVidaTd).map((m: any) => String(m.id))", HOOK],
  ["hooken lämnar inte tillbaka justeradeTraktdelar", "return { traktdelDelar, traktdelDelarRef, objektNumrering, numreringRef, justeradeTraktdelar };", "return { traktdelDelar, traktdelDelarRef, objektNumrering, numreringRef, justeradeTraktdelar: new Set<string>() };", HOOK],
  // sidan
  ["sidan ropar inte hooken", "  const { traktdelDelar, traktdelDelarRef, objektNumrering, numreringRef, justeradeTraktdelar } = useTraktGeometri({", "  const { traktdelDelar, traktdelDelarRef, objektNumrering, numreringRef, justeradeTraktdelar }: any = ({", SIDA],
];

kor({ filer: [HOOK, SIDA], tester: TESTER, standardFil: HOOK, mutationer: M });
