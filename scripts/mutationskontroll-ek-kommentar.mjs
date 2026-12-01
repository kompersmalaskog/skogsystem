// Mutationskontroll för planerarens kommentarer i egenkontrollens rundvy (2026-12-01, Martin: "allt ska vara med från vida
// och våra egna och kommentaren också allt hur ska vi annars kunna kolla så det stämmer").
// Varje regel ska bli RÖD när EN sak ändras tillbaka. Motorn: scripts/mutationsmotor.mjs.
//
// Kör:  node scripts/mutationskontroll-ek-kommentar.mjs   (EN tung körning åt gången: inte tillsammans med tsc/build/dev-server)
import { kor } from "./mutationsmotor.mjs";

const MODELL = "lib/egenkontrollKommentar.ts";
const KARTA = "app/egenkontroll/RundKarta.tsx";
const SIDA = "app/egenkontroll/[objektId]/page.tsx";
const KORT = "app/egenkontroll/KommentarKort.tsx";

const TESTER = [
  "lib/egenkontrollKommentar.test.ts",
  "lib/egenkontrollKommentar.vakter.test.ts",
  "app/egenkontroll/[objektId]/page.kartkommentar.render.test.tsx",
];

const M = [
  // ── nyckeln: tecknet måste stå på den nyckel kortet LÄSER ──
  ["eget område får marker: i stället för omrade:", "return `${d.lineType === 'boundary' ? 'omrade' : 'marker'}:${markerId}`;", "return `marker:${markerId}`;", MODELL],
  ["en markering utan id får en gissad nyckel", "if (markerId == null || String(markerId) === '') return null;", "if (markerId == null) return null;", MODELL],

  // ── tecknet ──
  ["markeringens gamla kommentarfält räknas inte", "return kommentarTecken(!!i.harText || i.nycklar.has(nyckel), !!i.harFoto, !!i.viktigt?.has(nyckel));", "return kommentarTecken(i.nycklar.has(nyckel), !!i.harFoto, !!i.viktigt?.has(nyckel));", MODELL],
  ["Viktigt ger ingen orange bubbla", "return kommentarTecken(!!i.harText || i.nycklar.has(nyckel), !!i.harFoto, !!i.viktigt?.has(nyckel));", "return kommentarTecken(!!i.harText || i.nycklar.has(nyckel), !!i.harFoto, false);", MODELL],
  ["fotot ger ingen kamera", "return kommentarTecken(!!i.harText || i.nycklar.has(nyckel), !!i.harFoto, !!i.viktigt?.has(nyckel));", "return kommentarTecken(!!i.harText || i.nycklar.has(nyckel), false, !!i.viktigt?.has(nyckel));", MODELL],
  ["en markering utan något får ändå en bubbla", "  if (!nyckel) return null;\n  return kommentarTecken(", "  if (!nyckel) return null;\n  if (true) return 'text';\n  return kommentarTecken(", MODELL],

  // ── de fristående bubblorna ──
  ["symboler får en fristående bubbla också (dubbel bubbla)", "if (kind !== 'linje' && kind !== 'zon') continue;", "if (kind === 'punkt_som_inte_finns') continue;", MODELL],
  ["ytans ring läses som en linje (bubblan hamnar i ett hörn)", "const coords: [number, number][] = kind === 'zon' ? (g?.coordinates?.[0] ?? []) : (g?.coordinates ?? []);", "const coords: [number, number][] = (g?.coordinates ?? []) as [number, number][];", MODELL],
  // `id` på posten är ett dubbelt skydd (teckenPunkter läser `nyckel ?? marker:<id>`, och nyckel sätts alltid) — mutationen
  // måste därför röra NYCKELN för att betyda något: ett eget område skulle då få `marker:` och kortet säga "inget skrivet".
  ["den fristående bubblan får marker: i stället för sin egen nyckel", "ut.push({ id: p.nyckel, nyckel: p.nyckel,", "ut.push({ id: p.nyckel, nyckel: `marker:${p.feature.properties?.id ?? ''}`,", MODELL],

  // ── lagren ──
  ["bara ETT hörnlager: halva kommentarerna tappar sin bubbla", "    teckenHornLager(storlek, KONTEXT_KALLA, KOMMENTAR_HORN_KONTEXT),\n    teckenHornLager(storlek, KONTROLL_KALLA, KOMMENTAR_HORN_KONTROLL),\n", "    teckenHornLager(storlek, KONTEXT_KALLA, KOMMENTAR_HORN_KONTEXT),\n", MODELL],
  ["bubblorna får ingen träffyta", "return [teckenFriLager(KOMMENTAR_KALLA, KOMMENTAR_FRI_LAGER), ...teckenTraffLager(KOMMENTAR_KALLA, KOMMENTAR_TRAFF_LAGERLISTA)];", "return [teckenFriLager(KOMMENTAR_KALLA, KOMMENTAR_FRI_LAGER)];", MODELL],
  ["hörnlagret ligger på planeringsvyns källa, inte rundvyns", "teckenHornLager(storlek, KONTROLL_KALLA, KOMMENTAR_HORN_KONTROLL),", "teckenHornLager(storlek),", MODELL],

  // ── kortet ──
  ["kortet visar en ANNAN markerings kommentarer", ".filter((r) => r.yta_nyckel === i.nyckel)", ".filter(() => true)", MODELL],
  ["en kommentar med bara Viktigt faller bort", ".filter((r) => !!r.text.trim() || !!r.viktigt)", ".filter((r) => !!r.text.trim())", MODELL],
  ["markeringens äldre kommentar visas inte", "if (gammal) rader.push({ id: `aldre:${i.nyckel}`, text: gammal, viktigt: null, forfattare: null, aldre: true });", "", MODELL],
  ["den äldre kommentaren påstås ha en författare", "forfattare: r.aldre ? null : i.forfattare(r.namn, r.skapad_at),", "forfattare: i.forfattare(r.namn, r.skapad_at),", MODELL],
  ["ett TOMT kort öppnas", "if (rader.length === 0 && !photoPath) return null;", "", MODELL],
  ["ett foto utan text går inte att öppna", "if (rader.length === 0 && !photoPath) return null;", "if (rader.length === 0) return null;", MODELL],
  ["ytans rubrik blir kartans etikett i stället för namnet ('Risa' i stället för 'Blött')", "    ?? slag(YTA_NAMN, d.zoneType)", "    ?? slag(VIDA_ETIKETT as any, d.zoneType)", MODELL],
  ["Vidas hänsyn får ingen rubrik med sitt nummer", "if (nyckel.startsWith('hansyn:')) return `${VIDA_ETIKETT.hansynsyta} ${nyckel.slice('hansyn:'.length)}`;", "", MODELL],

  // ── inkopplingen i kartan ──
  ["bubblan går inte före det den ligger på", "          if (n) { onValjKommentarRef.current(n); return; }", "          if (n) { onValjKommentarRef.current(n); }", KARTA],
  ["bubblornas träffytor frågas inte alls", "        const bubbelIdn = KOMMENTAR_TRAFF_LAGERLISTA.filter((id) => map.getLayer(id));", "        const bubbelIdn: string[] = [];", KARTA],
  ["en kontrollpunkts kommentar går inte att öppna", "        if (n) onValjKommentarRef.current?.(n);", "", KARTA],
  ["kontrollpunktens nyckel skrivs inte på featuren", "{ r.feature.properties.kommentar = tecken; r.feature.properties.kommentarNyckel = nyckel; }", "{ r.feature.properties.kommentar = tecken; }", KARTA],
  ["en kontextsymbol med kommentar går inte att öppna", "      if (!traff) { kontextKommentar(map, e.point); return; }", "      if (!traff) { return; }", KARTA],
  ["bilderna registreras aldrig", "      laggTillTeckenBilder(map);\n      map.addSource(KOMMENTAR_KALLA", "      map.addSource(KOMMENTAR_KALLA", KARTA],
  ["Vidas objekt får inga bubblor", "      vida: { features: vidaRaa as any[] },\n", "", KARTA],
  ["traktdelarnas bubblor faller bort", "      traktdelar: traktdelDelytor(vidaRaa as any[]).map((d) => ({ partKey: d.partKey, ring: d.ringLngLat as [number, number][] })),\n", "", KARTA],

  // ── sidan ──
  ["kartan får inga nycklar — inga bubblor alls", "              kommentarNycklar={kommentarNycklar}\n", "", SIDA],
  ["Viktigt-nycklarna når inte kartan", "              viktigtNycklar={viktigtNycklar}\n", "", SIDA],
  ["ett tryck på en bubbla öppnar ingenting", "              onValjKommentar={setKommentarNyckel}\n", "", SIDA],
  ["en kontrollpunkts markering slås inte upp", "      ?? vy?.punkter.map((p) => ({ data: p.geometri_snapshot, marker_id: p.markering_marker_id }))\n        .find((m) => kommentarNyckelFor(m.data, m.marker_id) === kommentarNyckel)\n", "", SIDA],
  ["en läsning som faller blir tyst", "data-testid=\"ek-kommentar-fel\"", "data-testid=\"ek-kommentar-fel-borta\"", SIDA],
  ["kortet ritas inte", "              <KommentarKort vy={kommentarKort} bottenPx={mat.bottom} onStang={() => setKommentarNyckel(null)} />", "              <span />", SIDA],

  // ── kortet (komponenten) ──
  ["kortet visar inte texten", "        <KommentarVisning key={r.id} forfattare={r.forfattare} text={r.text} viktigt={r.viktigt} />", "        <span key={r.id} />", KORT],
  ["Viktigt-raden visas inte", "<KommentarVisning key={r.id} forfattare={r.forfattare} text={r.text} viktigt={r.viktigt} />", "<KommentarVisning key={r.id} forfattare={r.forfattare} text={r.text} viktigt={null} />", KORT],
  ["kortet går inte att stänga", `type="button" onClick={onStang} aria-label="Stäng"`, `type="button" aria-label="Stäng"`, KORT],
  ["rubriken saknas", `<div data-testid="ek-kommentar-rubrik"`, `<div data-testid="ek-kommentar-rubrik-borta"`, KORT],
];

kor({
  filer: [MODELL, KARTA, SIDA, KORT],
  tester: TESTER,
  standardFil: MODELL,
  mutationer: M,
});
