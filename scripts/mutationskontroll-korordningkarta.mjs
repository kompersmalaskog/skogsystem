// Mutationskontroll för körordningens kartkod (steg 4C, lib/hooks/useKorordningKarta.ts): varje beteende ska bli RÖTT när EN sak ändras. Motorn: scripts/mutationsmotor.mjs.
//
// Kör:  node scripts/mutationskontroll-korordningkarta.mjs   (EN tung körning åt gången: inte tillsammans med tsc/build/dev-server)
import { kor } from "./mutationsmotor.mjs";

const HOOK = "lib/hooks/useKorordningKarta.ts";
const SIDA = "app/planering/page.tsx";
const TESTER = ["lib/hooks/useKorordningKarta.test.tsx", "lib/hooks/korordningKarta.vakter.test.ts"];

const M = [
  ["källan får aldrig data", "try { src.setData(data); korStatiskSkrivenRef.current = { src, sig }; }", "try { korStatiskSkrivenRef.current = { src, sig }; }", HOOK],
  ["samma data skrivs om varje gång", "if (senast && senast.src === src && senast.sig === sig) return;", "", HOOK],
  ["körvyn räknas som planering", "const lage = korvyActive ? 'korvy' : 'planering';", "const lage = 'planering';", HOOK],
  ["planeringen räknas som körvy", "const lage = korvyActive ? 'korvy' : 'planering';", "const lage = 'korvy';", HOOK],
  ["nu-vägen hittas inte i källan", "const nu = korvyActive ? ordnade(korVagar).find((v) => !v.klar) : undefined;\n    const animerad", "const nu = undefined as any;\n    const animerad", HOOK],
  ["pilarna glider även vid minskad rörelse", "const animerad = !!nu && !minskad;", "const animerad = !!nu;", HOOK],
  ["objekt utan position får data", "const data = objektSaknarPosition ? { type: 'FeatureCollection', features: [] } : korPunkter(", "const data = korPunkter(", HOOK],
  ["källan skrivs inte om när vägarna ändras", "}, [korVagar, korvyActive, mapLibreReady, objektSaknarPosition]);\n  // Klockan", "}, [korvyActive, mapLibreReady, objektSaknarPosition]);\n  // Klockan", HOOK],
  ["klockan startar utan körvy", "if (!map || !mapLibreReady || !korvyActive || !nu || objektSaknarPosition) return;", "if (!map || !mapLibreReady || !nu || objektSaknarPosition) return;", HOOK],
  ["klockan startar utan position", "if (!map || !mapLibreReady || !korvyActive || !nu || objektSaknarPosition) return;", "if (!map || !mapLibreReady || !korvyActive || !nu) return;", HOOK],
  ["klockan startar inte om vid väg-byte", "}, [korNuNyckel, korvyActive, mapLibreReady, objektSaknarPosition]);", "}, [korvyActive, mapLibreReady, objektSaknarPosition]);", HOOK],
  ["klockan städas inte", "return () => { clearInterval(iv); anim.stop(); };", "return () => { clearInterval(iv); };", HOOK],
  ["klockan tickar aldrig", "const iv = setInterval(() => anim.tickFram(Date.now()), PIL_ANIM.TICK_MS);", "const iv = setInterval(() => {}, PIL_ANIM.TICK_MS);", HOOK],
  ["nu-vägens nyckel ändras inte med riktningen", "${korNuVag.bak ? 1 : 0}", "0", HOOK],
  ["körd väg är fortfarande nu", "ordnade(korVagar).find((v) => !v.klar) : undefined, [korVagar, korvyActive]", "ordnade(korVagar)[0] : undefined, [korVagar, korvyActive]", HOOK],
  ["vägen blir grå i testläget", "if (!korvyActive || testlageAktivRef.current || !pos) return;", "if (!korvyActive || !pos) return;", HOOK],
  ["vägen blir grå utanför körvyn", "if (!korvyActive || testlageAktivRef.current || !pos) return;", "if (testlageAktivRef.current || !pos) return;", HOOK],
  ["position läses inte", "const fix: KorLngLat = [pos.lon, pos.lat];", "const fix: KorLngLat = [pos.lat, pos.lon];", HOOK],
  ["täckningen nollas varje fix", "laggTillFix(t, cur.prev, fix);", "laggTillFix(t, null, fix);", HOOK],
  ["förra fixen minns inte", "cur.prev = fix;", "", HOOK],
  ["vägen blir klar utan täckning", "if (!st.klar || !t.tackt.some(Boolean)) return;", "if (!st.klar) return;", HOOK],
  ["vägen blir aldrig klar", "if (!st.klar || !t.tackt.some(Boolean)) return;", "return;", HOOK],
  ["körd väg skrivs över", "if (!m || m.korKlar) return;", "if (!m) return;", HOOK],
  ["markeringen sparas inte", "saveMarkerToDb(nytt);", "", HOOK],
  ["minnet uppdateras inte", "setMarkers((prev: any[]) => prev.map((x) => (String(x.id) === nu.id ? nytt : x)));", "", HOOK],
  ["fel markering sparas", "const m = markersRef.current.find((x) => String(x.id) === nu.id);", "const m = markersRef.current[0];", HOOK],
  ["täckningen gäller fel väg efter byte", "if (cur && cur.id === v.id && cur.nyckel === nyckel) return cur.t;", "if (cur && cur.nyckel === nyckel) return cur.t;", HOOK],
  ["sidan flyttar tillbaka körordningen", "useKorordningKarta({", "useKorordningKartaX({", SIDA],
];

kor({ filer: [HOOK, SIDA], tester: TESTER, standardFil: HOOK, mutationer: M });
