// "Vi körde in" — intäkt per maskin och arbetstyp ur appens egen data
// (produktion, lass, tid) och prislistan. Flyttad ur Ekonomi → Översikt
// (EkonomiClient) så att fler vyer räknar EXAKT samma tal: Översikten och
// Resultatets "kvar per körd timme". Ingen ändring i räkningen.
//
// Intäkt räknas av acordmotorn (lib/ekonomi/acord.ts) med exakt samma väg
// som per-objekt-fliken: ackord löpande på volym, timpeng för gallring och
// timpeng-flaggade objekt.

import { supabase } from '@/lib/supabase';
import { hamtaExkluderadeObjektId, utanExkluderade } from '@/lib/objekt/exkludera';
import { arSlutavraknad } from '@/lib/objekt/avrakning';
import { harledTyp } from '@/lib/objekt/typ';
import {
  type MaskinTimpris, type AcordPris, type AvstandConfig, type TraktBracket, type SortConfig,
  lookupAcordPris, traktTillagg, sortimentTillagg, skotAvstandKr,
  timpengForTidRows, ANTAGEN_MEDELSTAM, tillampaTimpengUndantag,
  fordelaSkotadVolymFrånDB, type SkotareManuellRad, ovrigtKrPerM3, type OvrigtRad,
} from '@/lib/ekonomi/acord';
import { fetchAllRows } from '@/lib/ekonomi/period';
import { skotningsavstandM } from '@/lib/skotningsavstand';
import { prisPerM3 } from '@/lib/ekonomi/prisPerM3';
import { medForestlink } from '@/lib/ekonomi/forestlink';

// EXAKT samma additioner som maskinAgg (annan grupperingsnyckel) — summan
// över typerna är per konstruktion hero-totalen.
export type ArbetstypAgg = {
  typ: string;            // slutavverkning | gallring | grot | energiklippning | okant
  intakt: number;
  ackordKr: number;       // intäkt från ackordobjekt
  timpengKr: number;      // intäkt från timpeng-/gallringsobjekt
  skordadVol: number;     // avverkad volym (slutavverkningens enhet)
  timmar: number;         // periodens G15-timmar (timpeng-typernas enhet)
  ackordTimmar: number;
  timpengTimmar: number;
  ackordVol: number;      // skördad volym i ackorddelen (uppfällningen)
};

export type MaskinAgg = {
  maskin_id: string;
  maskin_namn: string;
  maskin_typ: 'Harvester' | 'Forwarder' | null;
  volym: number;          // skördad (harvester) resp. skotad (forwarder) m³fub
  intakt: number;
  prel: number;           // del av intäkten från ej slutavräknade ackordobjekt
  timmarUtanPris: number; // timpeng-timmar utan datumgiltig prisrad — ingår EJ i intäkten
  timmar: number;         // G15-timmar på periodens objekt (exkluderade borträknade)
};


export type KordIn = {
  maskiner: MaskinAgg[];
  arbetstyper: ArbetstypAgg[];
  avverkadVol: number;
  skordatVol: number;
  skotatVol: number;
  prelObjektAntal: number;
  antagenVol: number;
  ackordUtanPrislista: boolean;
};

/** Periodens intäkt ("vi körde in") för start–end (YYYY-MM-DD). Kastar vid läsfel. */
export async function hamtaKordIn(start: string, end: string): Promise<KordIn> {
  const [
    tidRowsRaa, prodRowsRaa, lassRowsRaa, sortRowsRaa,
    sortGruppRes, objRes, maskinRes, timprisRes,
    acordRes, avstandRes, sortTillaggRes, traktRes,
    ovrigtRes,
    exkluderade,
  ] = await Promise.all([
    fetchAllRows((from, to) =>
      supabase.from('fakt_tid')
        .select('datum, maskin_id, objekt_id, processing_sek, terrain_sek, other_work_sek')
        .gte('datum', start).lte('datum', end)
        .order('id')  // unik tiebreaker — .range() kräver total ordning
        .range(from, to)
    ),
    fetchAllRows((from, to) =>
      supabase.from('fakt_produktion')
        .select('datum, maskin_id, objekt_id, volym_m3sub, stammar')
        .gte('datum', start).lte('datum', end)
        .order('id')  // unik tiebreaker — .range() kräver total ordning
        .range(from, to)
    ),
    fetchAllRows((from, to) =>
      supabase.from('fakt_lass')
        .select('datum, maskin_id, objekt_id, volym_m3sub, korstracka_m')
        .gte('datum', start).lte('datum', end)
        .order('id')  // unik tiebreaker — .range() kräver total ordning
        .range(from, to)
    ),
    fetchAllRows((from, to) =>
      supabase.from('fakt_sortiment')
        .select('objekt_id, sortiment_id')
        .gte('datum', start).lte('datum', end)
        .order('sortiment_id')  // unik tiebreaker — .range() kräver total ordning
        .range(from, to)
    ),
    supabase.from('dim_sortiment_grupp').select('sortiment_id, grupp'),
    supabase.from('dim_objekt').select('objekt_id, object_name, huvudtyp, atgard, risskotning, timpeng, skordning_avslutad, skotning_avslutad, egen_skotning, skotad_volym_manuell, medelstam_manuell, sortiment_grupper_manuell, skotavstand_manuell, terrang_kr_manuell, timpeng_undantag_timmar_skordare, timpeng_undantag_timmar_skotare, timpeng_undantag_volym, timpeng_undantag_dra_skordare, timpeng_undantag_dra_skotare'),
    supabase.from('dim_maskin').select('maskin_id, visningsnamn, modell, maskin_typ, forestlink'),
    supabase.from('maskin_timpris').select('maskin_id, maskin_namn, timpris, giltig_fran, giltig_till'),
    supabase.from('acord_priser').select('medelstam, pris_total, pris_skordare, pris_skotare, giltig_fran, giltig_till'),
    supabase.from('acord_skotningsavstand').select('grundavstand_m, kr_per_100m, giltig_fran, giltig_till').not('grundavstand_m', 'is', null),
    supabase.from('acord_sortiment_tillagg').select('grundantal, kr_per_extra_sortiment, giltig_fran, giltig_till').is('giltig_till', null).not('grundantal', 'is', null).order('giltig_fran', { ascending: false }).limit(1),
    supabase.from('acord_traktstorlek').select('fran_m3fub, till_m3fub, tillagg_kr_per_m3fub, giltig_fran, giltig_till').is('giltig_till', null).order('fran_m3fub'),
    supabase.from('acord_ovrigt').select('nyckel, varde, giltig_fran, giltig_till'),
    hamtaExkluderadeObjektId(),
  ]);

  // Ärligt fel även på engångshämtningarna — en tyst tom dim-tabell
  // skulle ge 0-priser som ser ut som fakta.
  for (const res of [sortGruppRes, objRes, maskinRes, timprisRes, acordRes, avstandRes, sortTillaggRes, traktRes, ovrigtRes]) {
    if (res.error) throw new Error(res.error.message);
  }

  // Central exkludera-regel — Flyttobjekt/Service ska inte synas här
  const tidRows = utanExkluderade(tidRowsRaa, exkluderade);
  const prodRows = utanExkluderade(prodRowsRaa, exkluderade);
  const lassRows = utanExkluderade(lassRowsRaa, exkluderade);
  const sortRows = utanExkluderade(sortRowsRaa, exkluderade);

  const objMap: Record<string, any> = {};
  for (const o of (objRes.data || [])) objMap[o.objekt_id] = o;
  const maskinMap: Record<string, any> = {};
  for (const m of (maskinRes.data || [])) maskinMap[m.maskin_id] = m;
  // EFFEKTIVA timpriser (bas + ForestLink) — timpeng betalas med detta pris
  const timprisList: MaskinTimpris[] = medForestlink<MaskinTimpris>(timprisRes.data || [], maskinRes.data || []);
  const acordList: AcordPris[] = acordRes.data || [];
  const avstandList: AvstandConfig[] = (avstandRes.data || []).filter((a: any) => a.grundavstand_m != null && a.kr_per_100m != null);
  const traktBrackets: TraktBracket[] = traktRes.data || [];
  const sortConf: SortConfig | null = (sortTillaggRes.data && sortTillaggRes.data[0])
    ? { grundantal: Number(sortTillaggRes.data[0].grundantal), kr_per_extra_sortiment: Number(sortTillaggRes.data[0].kr_per_extra_sortiment) }
    : null;
  const sortGruppMap: Record<string, string | null> = {};
  for (const g of (sortGruppRes.data || [])) sortGruppMap[g.sortiment_id] = g.grupp;

  // ── Samma pre-aggregering som per-objekt-fliken ──

  // Objektets totala skördade volym + medelstam (används av skotare & trakt-bracket)
  const objVol: Record<string, { vol: number; stammar: number }> = {};
  for (const r of prodRows) {
    if (!r.objekt_id) continue;
    if (!objVol[r.objekt_id]) objVol[r.objekt_id] = { vol: 0, stammar: 0 };
    objVol[r.objekt_id].vol += Number(r.volym_m3sub) || 0;
    objVol[r.objekt_id].stammar += Number(r.stammar) || 0;
  }
  const objMedelstam: Record<string, number> = {};
  for (const [objekt_id, v] of Object.entries(objVol)) {
    if (v.stammar > 0) objMedelstam[objekt_id] = v.vol / v.stammar;
  }

  // Distinkta sortimentgrupper per objekt → sortimenttillägg
  const objGrupper: Record<string, Set<string>> = {};
  for (const s of sortRows) {
    if (!s.objekt_id) continue;
    const g = sortGruppMap[s.sortiment_id];
    if (!g) continue;
    (objGrupper[s.objekt_id] ||= new Set()).add(g);
  }
  // Ackordgrund-overrides (dim_objekt.*_manuell, sätts i /redigering) —
  // NULL = auto. Samma regler som /ekonomi/mot-ackord.
  const grupperFor = (oid: string) => {
    const man = objMap[oid]?.sortiment_grupper_manuell;
    return man != null ? Number(man) : (objGrupper[oid]?.size || 0);
  };
  const medelstamOverride = (oid: string): number | null => {
    const man = Number(objMap[oid]?.medelstam_manuell);
    return man > 0 ? man : null;
  };
  // Kvalitetssäkring (alltid) + terräng (manuellt val, annars Normal = 0) —
  // taxor ur prislistan, uppslag på periodslutet. Funktion (inte map) så
  // även objekt utan produktion/sortiment (GROT/skotare-only) täcks.
  const ovrigtList: OvrigtRad[] = ovrigtRes.data || [];
  // Kvalitet och terräng hölls ihop som ett tal förut. De delas här eftersom
  // härledningen (delar[]) behöver dem som två poster — summan är densamma,
  // och prisPerM3 återskapar den ursprungliga grupperingen vid summeringen.
  // OBS: uppslagsdatumet är fortfarande `end` (periodslut) medan
  // objektJamforelse använder avräkningsdagen. Den skillnaden är ett känt
  // aktivt fel som rättas när taxornas giltig_fran backdaterats (#570) —
  // den här ändringen är en ren flytt och rör inte datumvalet.
  const kvalitetKrFor = (_oid: string) =>
    ovrigtKrPerM3('kvalitetssakring', ovrigtList, end);
  const terrangKrFor = (oid: string) =>
    Number(objMap[oid]?.terrang_kr_manuell) || 0;

  const objSortTillaggKr: Record<string, number> = {};
  const objTraktKr: Record<string, number> = {};
  for (const objekt_id of Object.keys({ ...objGrupper, ...objVol })) {
    objSortTillaggKr[objekt_id] = sortimentTillagg(grupperFor(objekt_id), sortConf);
    objTraktKr[objekt_id] = traktTillagg(objVol[objekt_id]?.vol || 0, traktBrackets).krPerM3;
  }

  // G15-tid + timpeng per (objekt, maskin) via motorn (g15Sek inuti)
  const tidRowsPerKey: Record<string, any[]> = {};
  for (const r of tidRows) {
    if (!r.objekt_id) continue;
    (tidRowsPerKey[`${r.objekt_id}|${r.maskin_id}`] ||= []).push(r);
  }
  const tidAgg: Record<string, { timmar: number; timpeng: number; timmarUtanPris: number }> = {};
  for (const [key, rows] of Object.entries(tidRowsPerKey)) {
    const t = timpengForTidRows(rows, timprisList);
    tidAgg[key] = { timmar: t.timmar, timpeng: t.timpeng || 0, timmarUtanPris: t.timmarUtanPris };
  }

  // Produktion per (objekt, maskin)
  const harvAgg: Record<string, { vol: number; stammar: number }> = {};
  for (const r of prodRows) {
    if (!r.objekt_id) continue;
    const key = `${r.objekt_id}|${r.maskin_id}`;
    if (!harvAgg[key]) harvAgg[key] = { vol: 0, stammar: 0 };
    harvAgg[key].vol += Number(r.volym_m3sub) || 0;
    harvAgg[key].stammar += Number(r.stammar) || 0;
  }
  // Skotarvolym: manuell korrigering (dim_objekt.skotad_volym_manuell)
  // gäller när satt — FPR-lassen läcker. Fördelningen kräver objektets
  // HELA historik (annars dubbelräknas volymen mellan perioder), så för
  // korrigerade objekt hämtas all lass/skotartid och periodens delar
  // filtreras fram. Skotavståndstillägget räknas alltid ur faktiska lass.
  // Samma motorfunktion som /ekonomi/mot-ackord — vyerna får aldrig visa
  // olika skotarvolym för samma objekt.
  const manuellObjekt = (objRes.data || []).filter((o: any) =>
    !exkluderade.has(o.objekt_id) && Number(o.skotad_volym_manuell) > 0);
  const manuellIds = new Set<string>(manuellObjekt.map((o: any) => o.objekt_id));
  const manuellPeriodDelar: Record<string, number> = {}; // `${objekt}|${maskin}` → volym i perioden
  if (manuellObjekt.length > 0) {
    const idList = manuellObjekt.map((o: any) => o.objekt_id);
    const [helaLass, helaTid, skotareManuellRes] = await Promise.all([
      fetchAllRows((from, to) =>
        supabase.from('fakt_lass')
          .select('datum, maskin_id, objekt_id, volym_m3sub')
          .in('objekt_id', idList).order('id').range(from, to)
      ),
      fetchAllRows((from, to) =>
        supabase.from('fakt_tid')
          .select('datum, maskin_id, objekt_id, processing_sek, terrain_sek, other_work_sek')
          .in('objekt_id', idList).order('id').range(from, to)
      ),
      supabase.from('skotare_objekt_manuell')
        .select('objekt_id, maskin_id, volym_m3')
        .in('objekt_id', idList),
    ]);
    const manuellRaderPerObjekt = new Map<string, SkotareManuellRad[]>();
    for (const r of (skotareManuellRes.data || [])) {
      const arr = manuellRaderPerObjekt.get(r.objekt_id) ?? [];
      arr.push({ maskin_id: r.maskin_id, volym_m3: r.volym_m3 });
      manuellRaderPerObjekt.set(r.objekt_id, arr);
    }
    for (const o of manuellObjekt) {
      const oLass = helaLass.filter((r: any) => r.objekt_id === o.objekt_id);
      const oTid = helaTid.filter((r: any) => r.objekt_id === o.objekt_id && maskinMap[r.maskin_id]?.maskin_typ === 'Forwarder');
      const manuellRader = manuellRaderPerObjekt.get(o.objekt_id) ?? [];
      const f = fordelaSkotadVolymFrånDB(manuellRader, oLass, oTid);
      for (const d of f.delar) {
        if (d.datum < start || d.datum > end) continue;
        const key = `${o.objekt_id}|${d.maskin_id}`;
        manuellPeriodDelar[key] = (manuellPeriodDelar[key] || 0) + d.volym;
      }
    }
  }

  const fwdAgg: Record<string, { vol: number; skotavstand_kr: number }> = {};
  for (const r of lassRows) {
    if (!r.objekt_id) continue;
    const key = `${r.objekt_id}|${r.maskin_id}`;
    if (!fwdAgg[key]) fwdAgg[key] = { vol: 0, skotavstand_kr: 0 };
    const vol = Number(r.volym_m3sub) || 0;
    if (!manuellIds.has(r.objekt_id)) fwdAgg[key].vol += vol;
    fwdAgg[key].skotavstand_kr += skotAvstandKr(r.datum, skotningsavstandM(r.korstracka_m), vol, avstandList);
  }
  for (const [key, vol] of Object.entries(manuellPeriodDelar)) {
    if (!fwdAgg[key]) fwdAgg[key] = { vol: 0, skotavstand_kr: 0 };
    fwdAgg[key].vol += vol;
  }

  // Manuellt skotavstånd (override): tillägget räknas på periodens skotade
  // volym med det angivna avståndet — ersätter per-lass-summan för objektet.
  // Prisuppslag på periodslutet (en config-rad i taget är det normala).
  for (const o of (objRes.data || [])) {
    const avst = Number(o.skotavstand_manuell);
    if (!(avst > 0) || exkluderade.has(o.objekt_id)) continue;
    for (const [key, f] of Object.entries(fwdAgg)) {
      if (key.split('|')[0] !== o.objekt_id) continue;
      f.skotavstand_kr = skotAvstandKr(end, avst, f.vol, avstandList);
    }
  }

  // ── Klassning & aggregering per maskin ──

  const somTimpeng = (objekt_id: string) => {
    const o = objMap[objekt_id];
    return (o?.huvudtyp || '') === 'Gallring' || o?.timpeng === true;
  };
  // Central avräkningsregel (lib/objekt/avrakning) — egen skotning
  // avräknas på skördningens avslut. Objekt utan dim-rad → preliminärt.
  const arAvraknad = (objekt_id: string) => arSlutavraknad(objMap[objekt_id]);

  const agg: Record<string, MaskinAgg> = {};
  const maskinAgg = (maskin_id: string): MaskinAgg => {
    if (!agg[maskin_id]) {
      const minfo = maskinMap[maskin_id];
      const tp = timprisList.find(p => p.maskin_id === maskin_id);
      agg[maskin_id] = {
        maskin_id,
        maskin_namn: tp?.maskin_namn || (minfo?.visningsnamn && String(minfo.visningsnamn).trim()) || minfo?.modell || maskin_id,
        maskin_typ: minfo?.maskin_typ || null,
        volym: 0, intakt: 0, prel: 0, timmarUtanPris: 0, timmar: 0,
      };
    }
    return agg[maskin_id];
  };

  // ── Arbetstyp per objekt — atgard-regexen FÖRST (energiklippning bär
  // huvudtyp='Gallring' men ÄR energiklippning; fältet sätts för hand så
  // matchningen tål stavningsvariation), sedan centrala typregeln
  // (lib/objekt/typ — risskotning-flaggan + huvudtyp). Omatchat → 'okant',
  // egen dämpad rad, aldrig tyst bortkastat.
  const arbetstypFor = (objekt_id: string): string => {
    const o = objMap[objekt_id];
    if (/energi.*klipp/i.test(String(o?.atgard || ''))) return 'energiklippning';
    return harledTyp(o?.risskotning, o?.huvudtyp) ?? 'okant';
  };
  const typAggMap: Record<string, ArbetstypAgg> = {};
  const typAgg = (objekt_id: string): ArbetstypAgg => {
    const t = arbetstypFor(objekt_id);
    return (typAggMap[t] ||= {
      typ: t, intakt: 0, ackordKr: 0, timpengKr: 0,
      skordadVol: 0, timmar: 0, ackordTimmar: 0, timpengTimmar: 0, ackordVol: 0,
    });
  };

  const prelObjekt = new Set<string>();
  let antagenVolSum = 0;
  let ackordRaderFinns = false;

  // Skördardelar
  for (const [key, h] of Object.entries(harvAgg)) {
    const [objekt_id, maskin_id] = key.split('|');
    if (h.vol <= 0) continue;
    const m = maskinAgg(maskin_id);
    m.volym += h.vol;
    const tid = tidAgg[key];
    const ta = typAgg(objekt_id);
    ta.skordadVol += h.vol;
    if (somTimpeng(objekt_id)) {
      m.intakt += tid?.timpeng || 0;
      m.timmarUtanPris += tid?.timmarUtanPris || 0;
      ta.intakt += tid?.timpeng || 0;
      ta.timpengKr += tid?.timpeng || 0;
      continue;
    }
    ackordRaderFinns = true;
    const medelstam = medelstamOverride(objekt_id) ?? (h.stammar > 0 ? h.vol / h.stammar : ANTAGEN_MEDELSTAM);
    const pris = prisPerM3({
      roll: 'skordare', medelstam, acordList,
      sortKr: objSortTillaggKr[objekt_id] || 0, traktKr: objTraktKr[objekt_id] || 0,
      kvalitetKr: kvalitetKrFor(objekt_id), terrangKr: terrangKrFor(objekt_id),
    });
    const meta = objMap[objekt_id];
    const undTimpris = timprisList.find(p => p.maskin_id === maskin_id)?.timpris || 0;
    const und = tillampaTimpengUndantag(h.vol, meta?.timpeng_undantag_timmar_skordare, meta?.timpeng_undantag_dra_skordare !== false, meta?.timpeng_undantag_volym, undTimpris);
    const acord = und.volymEfterUndantag * pris.krPerM3 + und.undantagKr;
    m.intakt += acord;
    ta.intakt += acord;
    ta.ackordKr += acord;
    ta.ackordVol += h.vol;
    if (!arAvraknad(objekt_id)) { m.prel += acord; prelObjekt.add(objekt_id); }
  }

  // Skotardelar
  for (const [key, f] of Object.entries(fwdAgg)) {
    const [objekt_id, maskin_id] = key.split('|');
    if (f.vol <= 0) continue;
    const m = maskinAgg(maskin_id);
    m.volym += f.vol;
    const tid = tidAgg[key];
    const taF = typAgg(objekt_id);
    if (somTimpeng(objekt_id)) {
      m.intakt += tid?.timpeng || 0;
      m.timmarUtanPris += tid?.timmarUtanPris || 0;
      taF.intakt += tid?.timpeng || 0;
      taF.timpengKr += tid?.timpeng || 0;
      continue;
    }
    ackordRaderFinns = true;
    const msMan = medelstamOverride(objekt_id);
    const harMedelstam = msMan != null || objMedelstam[objekt_id] != null;
    if (!harMedelstam) antagenVolSum += f.vol;
    const medelstam = msMan ?? (objMedelstam[objekt_id] || ANTAGEN_MEDELSTAM);
    const pris = prisPerM3({
      roll: 'skotare', medelstam, acordList,
      sortKr: objSortTillaggKr[objekt_id] || 0, traktKr: objTraktKr[objekt_id] || 0,
      kvalitetKr: kvalitetKrFor(objekt_id), terrangKr: terrangKrFor(objekt_id),
      // Avståndet i härledningen men ALDRIG i krPerM3 — kronor per lass,
      // skalas inte av timpeng-undantaget. Se prisPerM3-huvudet.
      avstand: { kr: f.skotavstand_kr, volym: f.vol, enhetligtSteg: false },
    });
    const metaF = objMap[objekt_id];
    const undTimprisF = timprisList.find(p => p.maskin_id === maskin_id)?.timpris || 0;
    const undF = tillampaTimpengUndantag(f.vol, metaF?.timpeng_undantag_timmar_skotare, metaF?.timpeng_undantag_dra_skotare !== false, metaF?.timpeng_undantag_volym, undTimprisF);
    const acord = undF.volymEfterUndantag * pris.krPerM3 + f.skotavstand_kr + undF.undantagKr;
    m.intakt += acord;
    taF.intakt += acord;
    taF.ackordKr += acord;
    if (!arAvraknad(objekt_id)) { m.prel += acord; prelObjekt.add(objekt_id); }
  }

  // Timpeng-objekt med TID men utan produktion/lass i perioden — betald
  // tid är intäkt även utan volymrader (t.ex. väghuggning, timkörning).
  for (const [key, tid] of Object.entries(tidAgg)) {
    const [objekt_id, maskin_id] = key.split('|');
    if (harvAgg[key] || fwdAgg[key]) continue;
    if (!somTimpeng(objekt_id) || tid.timmar <= 0) continue;
    const m = maskinAgg(maskin_id);
    m.intakt += tid.timpeng;
    m.timmarUtanPris += tid.timmarUtanPris;
    const taT = typAgg(objekt_id);
    taT.intakt += tid.timpeng;
    taT.timpengKr += tid.timpeng;
  }

  // Periodens G15-timmar per arbetstyp (enheten för timpeng-typerna).
  // Alla objektets timmar räknas — utfört arbete, ackord- resp. timpeng-hink.
  for (const [key, tid] of Object.entries(tidAgg)) {
    const [objekt_id] = key.split('|');
    if (tid.timmar <= 0 || !objMap[objekt_id]) continue;
    const taH = typAgg(objekt_id);
    taH.timmar += tid.timmar;
    if (somTimpeng(objekt_id)) taH.timpengTimmar += tid.timmar;
    else taH.ackordTimmar += tid.timmar;
  }

  let skordat = 0, skotat = 0;
  for (const m of Object.values(agg)) {
    if (m.maskin_typ === 'Forwarder') skotat += m.volym;
    else skordat += m.volym;
  }

  // AVVERKAD volym för heron: skördad + skotad är SAMMA virke genom två
  // maskiner — aldrig summera dem per objekt. Per objekt: skördad om den
  // finns, annars skotad (GROT/skotare-only-objekt saknar skördardata
  // och skulle annars försvinna ur totalen).
  const objSkotadPeriod: Record<string, number> = {};
  for (const [key, f] of Object.entries(fwdAgg)) {
    const oid = key.split('|')[0];
    objSkotadPeriod[oid] = (objSkotadPeriod[oid] || 0) + f.vol;
  }
  let avverkad = 0;
  for (const oid of Object.keys({ ...objVol, ...objSkotadPeriod })) {
    const sk = objVol[oid]?.vol || 0;
    avverkad += sk > 0 ? sk : (objSkotadPeriod[oid] || 0);
  }

  // G15-timmar per maskin (samma tidrader som intäkten, exkluderade
  // flytt-/serviceobjekt borträknade) — nämnaren i "kvar per körd timme".
  for (const [key, tid] of Object.entries(tidAgg)) {
    const maskin_id = key.split('|')[1];
    if (agg[maskin_id]) agg[maskin_id].timmar += tid.timmar;
  }

  return {
    maskiner: Object.values(agg).sort((a, b) => b.intakt - a.intakt),
    // Okänt sist, övriga på intäkt — summan av typerna är per konstruktion
    // exakt hero-totalen (samma additioner som maskinAgg, bara annan nyckel)
    arbetstyper: Object.values(typAggMap).sort((a, b) =>
      (a.typ === 'okant' ? 1 : 0) - (b.typ === 'okant' ? 1 : 0) || b.intakt - a.intakt),
    avverkadVol: avverkad,
    skordatVol: skordat,
    skotatVol: skotat,
    prelObjektAntal: prelObjekt.size,
    antagenVol: antagenVolSum,
    ackordUtanPrislista: ackordRaderFinns && acordList.length === 0,
  };
}
