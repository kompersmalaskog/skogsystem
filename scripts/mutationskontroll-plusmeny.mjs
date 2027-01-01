// Mutationskontroll för plus-menyn och lagerpanelen (steg 4L, lib/hooks/usePlusMeny.tsx): varje beteende ska bli RÖTT när EN sak ändras.
// Motorn: scripts/mutationsmotor.mjs.
//
// Kör:  node scripts/mutationskontroll-plusmeny.mjs   (EN tung körning åt gången: inte tillsammans med tsc/build/dev-server)
import { kor } from "./mutationsmotor.mjs";

const HOOK = "lib/hooks/usePlusMeny.tsx";
const SIDA = "components/planering/PlannerKarna.tsx";
const TESTER = ["lib/hooks/usePlusMeny.test.tsx", "lib/hooks/plusMeny.vakter.test.ts", "lib/plusArk.vakter.test.ts", "lib/korvyMeny.test.ts"];

const M = [
  // trycken
  ["lager-raden stänger dockan", "vaxlaLager(post.id); noteraPlus(post); return; }", "vaxlaLager(post.id); noteraPlus(post); }", HOOK],
  ["lager-raden noterar inte användningen", "vaxlaLager(post.id); noteraPlus(post); return; }", "vaxlaLager(post.id); return; }", HOOK],
  ["trycket stänger inte dockan", "    setPlusRadOppen(false);\n    avslutaPagaendeLage();\n    const punkt", "    avslutaPagaendeLage();\n    const punkt", HOOK],
  ["trycket avslutar inte pågående läge", "    setPlusRadOppen(false);\n    avslutaPagaendeLage();\n    const punkt", "    setPlusRadOppen(false);\n    const punkt", HOOK],
  ["långtrycket ignoreras", "if (punkt) placeraSymbol(post.id, punkt.lat, punkt.lng);", "if (false) placeraSymbol(post.id, punkt.lat, punkt.lng);", HOOK],
  ["långtryckspunkten nollas inte", "    const punkt = langtryckPunkt;\n    setLangtryckPunkt(null);", "    const punkt = langtryckPunkt;", HOOK],
  ["Rita yta öppnar linjetyperna", "else if (yta) { setActiveCategory('zones'); setMenuOpen(true); }", "else if (yta) { setActiveCategory('lines'); setMenuOpen(true); }", HOOK],
  ["Rita linje öppnar inte linjetyperna direkt", "setSubMenu('draw-lines'); setMenuOpen(true); }   // Rita linje", "setMenuOpen(true); }   // Rita linje", HOOK],
  ["Mät yta startar en sträcka", "startaFigur(yta);", "startaFigur(false);", HOOK],
  ["Rita/Mät noteras inte", "    noteraPlus(post);\n    const yta = post.id === 'yta';", "    const yta = post.id === 'yta';", HOOK],
  ["rita med okänt id godtas", "if (typ === 'rita' && (id === 'linje' || id === 'yta')) return { typ, id };", "if (typ === 'rita') return { typ, id } as any;", HOOK],
  ["symbol som inte finns godtas", "const p = { typ, id } as PlusPost; return postFinns(p) ? p : null;", "const p = { typ, id } as PlusPost; return p;", HOOK],
  ["lager som inte finns godtas som post", "lagerPoster.some((l: any) => l.id === p.id) : true);", "true : true);", HOOK],
  // öppna / stäng
  ["stangPlus nollar inte långtrycket", "const stangPlus = () => { setPlusRadOppen(false); setLangtryckPunkt(null); setPlusArkStart(null); };", "const stangPlus = () => { setPlusRadOppen(false); setPlusArkStart(null); };", HOOK],
  ["stangPlus nollar inte startfliken", "const stangPlus = () => { setPlusRadOppen(false); setLangtryckPunkt(null); setPlusArkStart(null); };", "const stangPlus = () => { setPlusRadOppen(false); setLangtryckPunkt(null); };", HOOK],
  ["oppnaPlusArk sätter ingen flik", "setLangtryckPunkt(null); setPlusArkStart(flik); setPlusRadOppen(true);", "setLangtryckPunkt(null); setPlusRadOppen(true);", HOOK],
  ["oppnaPlusArk öppnar inte", "setPlusArkStart(flik); setPlusRadOppen(true); };", "setPlusArkStart(flik); };", HOOK],
  // dockan
  ["ny öppning räknas inte som ny epok", "if (plusRadOppen && !plusForraOppenRef.current) plusEpokRef.current += 1;", "", HOOK],
  ["innehållet byggs även medan plus är stängt", "  if (plusRadOppen) {\n    const { poster, ark } = byggPlusRad();", "  if (true) {\n    const { poster, ark } = byggPlusRad();", HOOK],
  ["fliken ingår inte i nyckeln", "nyckel: `${plusEpokRef.current}:${plusArkStart ?? 'docka'}`", "nyckel: `${plusEpokRef.current}:docka`", HOOK],
  ["fast dock vägras inte", "r.skal === 'full' ?", "false ?", HOOK],
  ["att fästa skriver inte dockan", "uppdateraPlusRad(() => r.state);\n    return { ok: true", "return { ok: true", HOOK],
  ["posten som inte finns fästs ändå", "if (!post) return { ok: false, text: 'Hittar inte posten' };", "", HOOK],
  ["dockans platser sparar symboler som inte finns", ".filter((p): p is PlusPost => !!p && postFinns(p))", ".filter((p): p is PlusPost => !!p)", HOOK],
  ["återställ frågar aldrig", "okLabel: 'Återställ', cancelLabel: 'Avbryt',", "okLabel: 'Ok', cancelLabel: 'Avbryt',", HOOK],
  ["återställ skriver inte dockan", "onOk: () => { uppdateraPlusRad((s: any) => aterstallDocka(s)); klart(); },", "onOk: () => { klart(); },", HOOK],
  ["dockans poster bygger inte på plusRadState", "poster: beraknaRad(plusRadState, postFinns)", "poster: beraknaRad(tomtState, postFinns)", HOOK],
  // Rita & mät
  ["Avvikelse visas utan objekt", "...(valtObjekt?.id ? [{ id: 'avvikelse'", "...(true ? [{ id: 'avvikelse'", HOOK],
  ["Avvikelse öppnar inte kameran", "avvikelseFlodeRef.current?.oppna(); stangPlus(); avslutaPagaendeLage();", "stangPlus(); avslutaPagaendeLage();", HOOK],
  ["Redigera linjer finns i körvyn", "...(korvyActive ? [] : [{ id: 'redigera'", "...(false ? [] : [{ id: 'redigera'", HOOK],
  ["Redigera linjer öppnar inte suddläget", "linjeRed.oppna('sudda');", "", HOOK],
  ["Högar i ett område utan prickläge", "...(prickLage && hogarPa ? [{ id: 'hogstreck'", "...(hogarPa ? [{ id: 'hogstreck'", HOOK],
  ["Högar i ett område utan högar", "...(prickLage && hogarPa ? [{ id: 'hogstreck'", "...(prickLage ? [{ id: 'hogstreck'", HOOK],
  ["Nytt område vänder inte kartan", "const map = mapInstanceRef.current; setOmradeRitning(true); if (map) map.easeTo({ pitch: 0, bearing: 0, duration: 400 }); } }", "setOmradeRitning(true); } }", HOOK],
  ["Körordning nollar inte förslaget", "setKorForslagNej(false); setKorLage(true);", "setKorLage(true);", HOOK],
  ["snitslingen står inte först på gallring", "return gallring ? [...alla.filter", "return false ? [...alla.filter", HOOK],
  ["Spåra med GPS öppnar inte GPS-menyn", "setSubMenu('gps-lines'); setMenuOpen(true);", "setMenuOpen(true);", HOOK],
  // Lager
  ["kompassraden visas på maskindatorn", "if (!(serialGpsAktiv || testlage || maskinlage)) g.push({", "if (true) g.push({", HOOK],
  ["kompassraden saknas på telefonen", "if (!(serialGpsAktiv || testlage || maskinlage)) g.push({", "if (false) g.push({", HOOK],
  ["bakgrundsvalet sätter fel karta", "onTryck: () => setMapType(t.id),", "onTryck: () => setMapType('osm'),", HOOK],
  ["valt bakgrundslager är inte på", "pa: mapType === t.id,", "pa: false,", HOOK],
  ["körvyns skyddslager växlas som vanliga överlägg", "arKorvySkydd(l.id) ? () => vaxlaLager(l.id) : sla(l.id)", "sla(l.id)", HOOK],
  ["skyddslagrens läge läses ur overlays", "arKorvySkydd(l.id) ? lagerPa(l.id) : !!(overlays as any)[l.id]", "!!(overlays as any)[l.id]", HOOK],
  ["Trakten-gruppen visas utanför skotarläget", "if (skotarLassAktiv) {", "if (true) {", HOOK],
  ["Färdigskotad öppnar inte arket", "setSkotarFardigOppet(true);", "", HOOK],
  ["zontyperna visas när zoner är av", "if (visibleLayers.zones) {", "if (true) {", HOOK],
  ["linjetyperna visas när linjer är av", "if (visibleLayers.lines) {", "if (true) {", HOOK],
  ["stickvägar listas som linjetyp", "lineTypes.filter((l: any) => !l.id.includes('sideRoad'))", "lineTypes.filter((l: any) => true)", HOOK],
  ["körvyn visar planeringens spår", "...(korvyActive ? [\n          vaxel('mittSpar'", "...(false ? [\n          vaxel('mittSpar'", HOOK],
  ["Kartan-riktning även utan förarens karta", "if (korvyActive && foraresKarta) {\n      g.push({\n        id: 'kartan-riktning'", "if (korvyActive) {\n      g.push({\n        id: 'kartan-riktning'", HOOK],
  ["högarnas val visas utan högar", "if ((skotarKorvy || !korvyActive) && hogarPa) {", "if (skotarKorvy || !korvyActive) {", HOOK],
  ["ikonstorleken ignorerar skärmen", "const ikonPx = smalSkarm ? 28 : 36;", "const ikonPx = 36;", HOOK],
  // sidan
  ["sidan flyttar tillbaka plus-menyn", "= usePlusMeny({", "= usePlusMenyX({", SIDA],
  ["sidan skickar inte avslutaPagaendeLage", "avslutaPagaendeLage: () => avslutaPagaendeLage(),", "avslutaPagaendeLage: () => {},", SIDA],
  ["sidan skickar fel yta till startaFigur", "startaFigur: (yta: boolean) => startaFigur(yta),", "startaFigur: (yta: boolean) => startaFigur(false),", SIDA],
];

kor({ filer: [HOOK, SIDA], tester: TESTER, standardFil: HOOK, mutationer: M });
