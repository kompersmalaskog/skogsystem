// Mutationskontroll för "markeringar får aldrig utebli tyst" (2026-12-03). Varje återförsök, loggrad och 10 s-regel ska bli RÖD när EN sak ändras tillbaka.
// Motorn: scripts/mutationsmotor.mjs.   Kör: node scripts/mutationskontroll-hamtning.mjs   (EN tung körning åt gången)
import { kor } from "./mutationsmotor.mjs";

const HAMT = "lib/hamtning.ts";
const HOOK = "lib/hooks/useMarkeringarSynk.ts";
const KON = "lib/markeringSynk.ts";
const KO = "lib/markeringSynkKo.ts";
const FORSLAG = "lib/skordarForslag.ts";
const SIDA = "components/planering/PlannerKarna.tsx";

const TESTER = [
  "lib/hamtning.test.ts",
  "lib/hamtning.vakter.test.ts",
  "lib/hooks/useMarkeringarSynk.test.tsx",
  "lib/markeringSynk.test.ts",
  "lib/markeringSynkKo.abort.test.ts",
  "lib/skordarForslag.test.ts",
  "components/planering/MarkeringarSaknasRad.render.test.tsx",
];

const M = [
  // ── lib/hamtning.ts ──
  ["väntetiden växer inte", "export const hamtningBackoffMs = (forsok: number): number => HAMTNING_BACKOFF_MS[Math.min(Math.max(1, Math.floor(forsok)), HAMTNING_BACKOFF_MS.length) - 1]", "export const hamtningBackoffMs = (forsok: number): number => HAMTNING_BACKOFF_MS[0]", HAMT],
  ["en abort tas inte om direkt", "res = await medAbortRetry(gor, 3)", "res = await gor()", HAMT],
  ["ger upp efter första felet", "    await sov(hamtningBackoffMs(forsok))\n  }", "    return { data: null, error: res.error, forsok, avbruten: false }\n  }", HAMT],
  ["avbruten ignoreras", "    if (o.avbruten?.()) return { data: null, error: senasteFel, forsok, avbruten: true }\n    let res", "    let res", HAMT],
  ["misslyckade försök loggas inte", "    loggaHamtning(`${namn}:fel`, nu() - forst,", "    void (`${namn}:fel`, nu() - forst,", HAMT],
  ["återhämtningen loggas inte", "      if (forsok > 0) loggaHamtning(`${namn}:ok-efter-retry`, nu() - forst, { forsok, ...o.detalj })\n      else if", "      if (false) loggaHamtning(`${namn}:ok-efter-retry`, nu() - forst, { forsok, ...o.detalj })\n      else if", HAMT],
  ["permanent fel försöks för evigt", "|| o.permanent?.(res.error)) return", ") return", HAMT],
  ["en kastad fråga kraschar", "try { res = await medAbortRetry(gor, 3) } catch (e) { res = { data: null as any, error: e } }", "res = await medAbortRetry(gor, 3)", HAMT],

  // ── hooken ──
  ["hooken försöker inte igen efter ett läsfel", "      for (;;) {\n        forsok++;", "      for (;;) {\n        return;\n        forsok++;", HOOK],
  ["hooken väntar inte mellan försöken", "        await sovTillNatEllerTid(hamtningBackoffMs(forsok));", "", HOOK],
  ["gamla traktens försök fortsätter efter byte", "        await sovTillNatEllerTid(hamtningBackoffMs(forsok));\n        if (avbruten) return;", "        await sovTillNatEllerTid(hamtningBackoffMs(forsok));", HOOK],
  ["10 s-regeln slår aldrig till", "      if (avbruten || farskLast) return;\n      setLaddarInte(true);", "      if (avbruten || farskLast) return;", HOOK],
  ["10 s blir 60 s", "export const MARKERINGAR_LADDAR_INTE_MS = 10_000;", "export const MARKERINGAR_LADDAR_INTE_MS = 60_000;", HOOK],
  ["raden försvinner inte när läsningen lyckats", "      farskLast = true;\n      setLaddarInte(false);\n      loggaHamtning('markeringar:ok-efter-retry'", "      farskLast = true;\n      loggaHamtning('markeringar:ok-efter-retry'", HOOK],
  ["lyckad öppning loggas inte", "loggaHamtning('markeringar:ok', Date.now() - oppnad, { antal: h.markers.length, forsok: 0 }); return; }", "return; }", HOOK],
  ["saknas-10s loggas inte", "      loggaHamtning('markeringar:saknas-10s', Date.now() - oppnad, { lokala: flushData.current.markers.length, fel: senasteFel.current });\n", "", HOOK],
  ["refetch säger alltid lyckat", "      if (!h.farsk) { senasteFel.current = h.fel; return false; }", "      if (!h.farsk) { senasteFel.current = h.fel; return true; }", HOOK],
  ["felet loggas utan fel-text", "loggaHamtning('markeringar:fel', Date.now() - oppnad, { fel: felNu, forsok, lokala: h.markers.length });", "loggaHamtning('markeringar:fel', Date.now() - oppnad, { forsok, lokala: h.markers.length });", HOOK],

  // ── kön ──
  ["kön väcker sig inte själv", "    })().catch(() => { /* nästa trigger försöker igen */ }).then(() => planeraNasta()).finally(", "    })().catch(() => { /* nästa trigger försöker igen */ }).finally(", KON],
  ["backoffen är 5 s igen", "2_000 * 2 ** Math.max(0, forsok - 1)", "5_000 * 2 ** Math.max(0, forsok - 1)", KON],
  ["skickad loggas inte", "            try { d.paSkickad?.({ antal: skicka.length,", "            try { void ({ antal: skicka.length,", KON],
  ["misslyckad upsert rapporteras inte", "forsok: Math.max(...skicka.map((v) => v.forsok)) + 1, vad: 'upsert' }); } catch { /* */ } }\n        } catch { for", "forsok: 0, vad: 'upsert' }); } catch { /* */ } }\n        } catch { for", KON],

  // ── kopplingen ──
  ["serverns tider tas inte om vid abort", "const { data, error } = await medAbortRetry(() => supabase\n      .from('planering_markeringar')\n      .select('marker_id, andradTs:data->>andradTs, photoPath:data->>photoPath, photoTs:data->>photoTs')\n      .eq('objekt_id', objektId)\n      .in('marker_id', ids.slice(i, i + 100)));", "const { data, error } = await supabase\n      .from('planering_markeringar')\n      .select('marker_id, andradTs:data->>andradTs, photoPath:data->>photoPath, photoTs:data->>photoTs')\n      .eq('objekt_id', objektId)\n      .in('marker_id', ids.slice(i, i + 100));", KO],
  ["upsert tas inte om vid abort", "const { error } = await medAbortRetry(() => supabase.from('planering_markeringar').upsert(rader, { onConflict: 'objekt_id,marker_id' }));", "const { error } = await supabase.from('planering_markeringar').upsert(rader, { onConflict: 'objekt_id,marker_id' });", KO],
  ["skrivfel loggas inte", "loggaHamtning('skicka-markering:fel', 0, { vad: 'upsert', antal: rader.length, fel: felText(error) }); }", "}", KO],
  ["en kastad hämtning kraschar öppningen", "try { rader = await hamtaServer(); if (rader == null) fel = 'inga rader'; } catch (e) { rader = null; fel = felText(e) || 'okänt fel'; }", "rader = await hamtaServer();", KO],

  // ── övriga hämtningar och sidan ──
  ["förslaget tas inte om vid abort", "const res = await hamtaMedBackoff('foresla_skordarobjekt', () => supabase.rpc('foresla_skordarobjekt', { p_objekt: objektId }), { avbruten: o.avbruten, maxForsok: o.maxForsok ?? 6, sov: o.sov, permanent: arPermanentDbFel });", "const res = { ...(await supabase.rpc('foresla_skordarobjekt', { p_objekt: objektId })), forsok: 0 };", FORSLAG],
  ["sidan kastar inte läsfelet", "if (error) { console.error('Kunde inte hämta markeringar:', error); throw error; }", "if (error) { console.error('Kunde inte hämta markeringar:', error); return null; }", SIDA],
  ["planspår försöker inte igen", "const svar = await hamtaMedBackoff('planspar', () => supabase.from('hyttspar').select('roll, datum, points').eq('objekt_id', objektId), { avbruten: () => avbruten, permanent: arPermanentDbFel });", "const svar: any = { ...(await supabase.from('hyttspar').select('roll, datum, points').eq('objekt_id', objektId)) };", SIDA],
  ["klar-ytor försöker inte igen", "const svar = await hamtaMedBackoff('klart-ytor', () => supabase.from('skotning_uttag').select('polygon_coords').eq('objekt_id', valtObjekt.id), { avbruten: () => avbruten, permanent: arPermanentDbFel });", "const svar: any = { ...(await supabase.from('skotning_uttag').select('polygon_coords').eq('objekt_id', valtObjekt.id)) };", SIDA],
  ["raden visas aldrig", "const markSaknasVisas = korvyActive && markeringarLaddarInte;", "const markSaknasVisas = false;", SIDA],
  ["korten flyttas inte ned under raden", "const radOverstPx = vidaRadH + (markSaknasVisas ? VIDA_RAD_HOJD_PX + AVSTAND.s : 0);", "const radOverstPx = vidaRadH;", SIDA],
];

kor({ filer: [HAMT, HOOK, KON, KO, FORSLAG, SIDA], tester: TESTER, standardFil: HAMT, mutationer: M });
