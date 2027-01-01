// Mutationskontroll för "Symboler och kommentarer ska aldrig försvinna eller dubbleras" (Martin 2026-12-05): dubbeltrycksskyddet, föräldralösa kommentarer, frågan före
// radering och raderingsloggens vem/vy. Varje regel ska bli RÖD när EN sak ändras tillbaka. Motorn: scripts/mutationsmotor.mjs.
// SQL-delen (migrationen) har sin egen kontroll: sh supabase/tests/markeringar_foraldralosa_lokal/kor.sh
//
// Kör:  node scripts/mutationskontroll-markeringar.mjs   (EN tung körning åt gången)
import { kor } from "./mutationsmotor.mjs";

const SKYDD = "lib/markeringSkydd.ts";
const SYNK = "lib/markeringSynk.ts";
const KO = "lib/markeringSynkKo.ts";
const SERVER = "lib/markeringSkyddServer.ts";
const HOOK = "lib/hooks/useKartkommentarer.ts";
const FRAGA = "components/planering/RaderaKommentarFraga.tsx";
const LISTA = "components/planering/ForaldralosaKommentarer.tsx";
const MODELL = "lib/kartkommentar.ts";
const SIDA = "components/planering/PlannerKarna.tsx";
const KORT = "components/planering/ObjektKort.tsx";
const RUTT = "app/api/markeringar/foraldralosa/route.ts";

const TESTER = [
  "lib/markeringSkydd.test.ts",
  "lib/markeringSkyddServer.test.ts",
  "lib/markeringSkydd.vakter.test.ts",
  "lib/markeringSynkKo.radera.test.ts",
  "lib/kartkommentar.radera.test.ts",
  "lib/hooks/useKartkommentarer.flytta.test.tsx",
  "components/planering/RaderaKommentarFraga.render.test.tsx",
  "components/planering/ForaldralosaKommentarer.render.test.tsx",
];

const M = [
  // ── dubbeltryck ──
  ["dubblettfönstret är 30 s i stället för 3 s", "export const DUBBEL_MS = 3000;", "export const DUBBEL_MS = 30000;", SKYDD],
  ["dubblettavståndet är 20 m i stället för 2 m", "export const DUBBEL_M = 2;", "export const DUBBEL_M = 20;", SKYDD],
  ["en annan typ räknas som dubblett", "if (!m || m.type !== ny.typ) continue;", "if (!m) continue;", SKYDD],
  ["ett id som inte är en tidpunkt räknas som dubblett", "if (!Number.isFinite(t) || t < 1e12) continue;", "if (!Number.isFinite(t)) continue;", SKYDD],
  ["tidsgränsen kontrolleras inte", "if (Math.abs(nuMs - t) > DUBBEL_MS) continue;", "", SKYDD],
  ["placeraSymbol kollar inte dubblett", "    if (dubblett) {\n      loggaHamtning('markering:dubbeltryck'", "    if (false as boolean && dubblett) {\n      loggaHamtning('markering:dubbeltryck'", SIDA],
  ["dubbletten visar inget kvitto med Ångra", "visaKvitto(kvittoRubrik(symbolNamn(typ)), 'ok', Number(dubblett.id));   // samma kvitto", "void 0;   // samma kvitto", SIDA],
  ["nyss satta markeringar (samma bildruta) räknas inte", "    senastSattRef.current.push({ id, type: typ, x, y });\n", "", SIDA],

  // ── föräldralösa kommentarer ──
  ["en kommentar på en markering som finns räknas som föräldralös", "    if (markerIds.has(m[2])) continue;\n", "", SKYDD],
  ["Vidas nycklar räknas som föräldralösa", "const EGEN_NYCKEL = /^(marker|omrade):(.+)$/;", "const EGEN_NYCKEL = /^(marker|omrade|hansyn|linje|traktdel):(.+)$/;", SKYDD],
  ["listan räknas innan markeringarna lästs från servern", " || markeringarLaddarInte || markersUppdateradAt == null) return [];", " || markeringarLaddarInte) return [];", SIDA],
  ["en annan trakts kommentarer räknas som föräldralösa", "kk.rader.filter((r) => r.objekt_id === oid && !r.vantar)", "kk.rader.filter((r) => !r.vantar)", SIDA],
  ["alla ser listan, inte bara planeraren", "foraldralosa: foraldralosa.length > 0 && kortRoll === 'planerare' && !maskinlage && !maskinSomParam", "foraldralosa: foraldralosa.length > 0", SIDA],
  ["raden på kortet visar inte antalet", "`Kommentarer utan symbol · ${p.foraldralosa.antal}`", "`Kommentarer utan symbol`", KORT],
  ["återställningen ändrar id", "return { ...resten, id };", "return { ...resten, id: logg.marker_id };", SKYDD],
  ["återställningen tar inte bort gammal ändringsstämpel", "const { andradTs: _bort, ...resten } = d;", "const resten = d;", SKYDD],
  ["Återställ finns utan data i loggen", "const kanAterstalla = !!l && !!markeringUrLogg(l);", "const kanAterstalla = !!l;", LISTA],
  ["Ta bort kommentaren finns för alla", "const kanTaBort = g.kommentarer.every((k) => kanRaderaKommentar(k, minId, arAdmin));", "const kanTaBort = true;", LISTA],
  ["återställningen lägger inte tillbaka symbolen", "setMarkers((prev: any[]) => (prev.some((x: any) => String(x.id) === grupp.markerId) ? prev : [...prev, m]));", "void m;", SIDA],
  ["Ta bort kommentaren tar inte bort något", "for (const k of grupp.kommentarer) kkRef.current.radera(k.id);", "", SIDA],

  // ── frågan före radering / flytt ──
  ["prick-kortets Ta bort går förbi frågan", "medKommentarFraga((markersRef.current as any[]).find((m: any) => String(m.id) === String(id)) ?? { id }, gor);", "gor();", SIDA],
  ["Förläng går förbi frågan", "medKommentarFraga(marker, () => {   // linjen ritas om", "((fn: () => void) => fn())(() => {   // linjen ritas om", SIDA],
  ["Flytta-valet saknas", "onFlytta={raderaKommentarFraga.rader.some((r) => !r.aldre) ? raderaOchFlytta : undefined}", "onFlytta={undefined}", SIDA],
  ["Ta bort erbjuds även när kommentaren inte får tas bort", "kanTaBort={raderaKommentarFraga.rader.filter((r) => !r.aldre).every((r) => r.kanRadera)}", "kanTaBort", SIDA],
  ["Ta bort-knappen visas alltid i frågan", "{kanTaBort && <button type=\"button\" data-testid=\"radera-kommentar-ja\"", "{true && <button type=\"button\" data-testid=\"radera-kommentar-ja\"", FRAGA],
  ["Flytta-knappen saknas i frågan", "{onFlytta && <button type=\"button\" data-testid=\"radera-kommentar-flytta\"", "{false && <button type=\"button\" data-testid=\"radera-kommentar-flytta\"", FRAGA],
  ["kommentaren tas bort direkt, Ångra kan inte ge tillbaka den", "kommentarStadRef.current.set(f.markerId, setTimeout(stada, BORTTAGEN_MS + 700));", "stada();", SIDA],
  ["Ångra avbryter inte kommentarens borttagning", "const stad = kommentarStadRef.current.get(stadId); if (stad) { clearTimeout(stad); kommentarStadRef.current.delete(stadId); }", "", SIDA],
  ["Ångra avbryter inte den parkerade flytten", "if (parkeradKommentarRef.current?.fran === nyckelFor(b.marker)) parkeradKommentarRef.current = null;", "", SIDA],
  ["en markering från en annan skärm tar kommentaren", "Number(m.id) >= p.tid && !m.andradAv && (m.isMarker", "Number(m.id) >= p.tid && (m.isMarker", SIDA],
  ["en äldre markering tar kommentaren", "Number(m.id) >= p.tid && !m.andradAv", "!m.andradAv", SIDA],
  ["flytten körs aldrig", "void flyttaKommentar(p.fran, nyckelFor(ny)).then(", "void Promise.resolve(1).then(", SIDA],
  ["sammanslagna basvägar tappar den absorberades kommentarer", "      void flyttaKommentar(markerNyckel(absorberad.id), markerNyckel(overlevare.id));", "", SIDA],
  ["hooken flyttar med fel funktion", "rpc('kartkommentar_flytta',", "rpc('kartkommentar_flytta_fel',", HOOK],
  ["flytten väntar inte på att raderingen når servern", "    try { await skickaVantandeForst(8000); } catch { /* kön försöker igen själv */ }\n    return kkRef.current.flytta(fran, till);", "    return kkRef.current.flytta(fran, till);", SIDA],
  ["hooken försöker inte igen när markeringen finns kvar", "if (error.code === '55000') {", "if (error.code === 'XXXXX') {", HOOK],
  ["hooken försöker igen på vilket fel som helst", "if (error.code === '55000') {", "if (error) {", HOOK],
  ["hooken läser inte om efter flytten", "        void las();\n        return typeof data === 'number' ? data : 0;", "        return typeof data === 'number' ? data : 0;", HOOK],
  ["raderingsraden saknar vem som får radera", "kanRadera: r.kanRadera, aldre: r.aldre }));", "kanRadera: true, aldre: false }));", MODELL],

  // ── raderingsloggen ──
  ["sidan skickar ingen vy med raderingen", "      vy: raderingsVy({ testlage: !!testlage, maskinlage, korvyActive, skotarKorvy }),", "      vy: '',", SIDA],
  ["kön tappar vy och maskin", "data: kontext ? { raderad: { vy: kontext.vy, maskin: kontext.maskin } } : null,", "data: null,", SYNK],
  ["kön skickar inte vy och maskin vidare", "d.skrivDelete(v.objektId, v.markerId, kontextUr(v))", "d.skrivDelete(v.objektId, v.markerId)", SYNK],
  ["raderingen går inte via funktionen", "            if (!kontext) return direkt();\n", "            return direkt();\n", KO],
  ["vyn skickas inte till funktionen", "p_vy: kontext.vy, p_maskin: kontext.maskin", "p_vy: null, p_maskin: kontext.maskin", KO],
  ["maskinen skickas inte till funktionen", "p_vy: kontext.vy, p_maskin: kontext.maskin", "p_vy: kontext.vy, p_maskin: null", KO],
  ["saknad funktion faller inte tillbaka på vanlig radering", "r.error.code === 'PGRST202' || r.error.code === '42883'", "false", KO],
  ["varje fel faller tillbaka på direkt radering (döljer fel)", "if (r.error && (r.error.code === 'PGRST202' || r.error.code === '42883')) return direkt();", "if (r.error) return direkt();", KO],
  ["testläget loggas inte som test", "if (i.testlage) return 'test';", "", SKYDD],
  ["maskinläget skiljer inte skördare och skotare", "return i.skotarKorvy ? 'maskin-skotare' : 'maskin-skordare';", "return 'maskin-skordare';", SKYDD],
  ["raderingstexten säger inte vem", "`Raderad ${tidText(logg.raderad_at, nu)}${logg.raderad_av_namn ? ` av ${logg.raderad_av_namn}` : ''}`", "`Raderad ${tidText(logg.raderad_at, nu)}`", SKYDD],
  ["raderingstexten säger inte vilken vy", "if (logg.raderad_vy) delar.push(", "if (false as boolean) delar.push(", SKYDD],
  ["loggen läser inte bara det här objektet", ".eq('objekt_id', objektId).in('marker_id', ids)", ".in('marker_id', ids)", SERVER],
  ["loggen släpper igenom osäkra id:n", "/^[A-Za-z0-9_.-]{1,64}$/", "/^.+$/", SERVER],
  ["loggen visar äldsta i stället för senaste raderingen", "if (!senaste.has(String(r.marker_id))) senaste.set(String(r.marker_id), r);", "senaste.set(String(r.marker_id), r);", SERVER],
  ["loggen faller inte tillbaka när migrationen inte körts", "if (error && (error.code === '42703' || /raderad_/.test(String(error.message ?? '')))) {", "if (false as boolean) {", SERVER],
  ["loggrutten saknar adminspärr", "  const vakt = await kravRoll(ADMIN_ROLLER);\n  if (!vakt.ok) return vakt.res;\n", "", RUTT],
];

kor({
  filer: [SKYDD, SYNK, KO, SERVER, HOOK, FRAGA, LISTA, MODELL, SIDA, KORT, RUTT],
  tester: TESTER,
  standardFil: SKYDD,
  mutationer: M,
});
