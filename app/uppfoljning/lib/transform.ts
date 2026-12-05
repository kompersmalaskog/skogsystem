// Pure data-transformations för uppföljningsvyn.
// Inga sidoeffekter, ingen fetch, ingen React.

import type { UppfoljningData, Maskin, Forare, AvbrottRad, DieselDag } from '../UppfoljningVy';
import { G15_GRANS_SEK, g15Sek } from '@/lib/g15';
import { skotningsavstandM } from '@/lib/skotningsavstand';
import { type ObjektTyp } from '@/lib/objekt/typ';
import { tradslagLabel } from '@/lib/tradslag';
import { objektSkotat, resolveSkotareVolym, type SkotareManuellRad } from '@/lib/skotat';
import { arLass } from './lassRader';

// ── Typer ─────────────────────────────────────────────────────────────────
export interface UppfoljningObjekt {
  vo_nummer: string;
  namn: string;
  // Härledd typ (lib/objekt/typ.ts). null = okänd — aldrig gissad.
  typ: ObjektTyp;
  agare: string;
  areal: number;
  skordareModell: string | null;
  skordareStart: string | null;
  skordareSlut: string | null;
  skordareObjektId: string | null;
  // Alla skördar-objekt_id i VO-gruppen (delat VO → flera). Detaljen räknar/
  // hämtar över HELA gruppen så den blir IDENTISK med listan. Saknas → [skordareObjektId].
  skordareObjektIds?: string[];
  skordareModellMaskinId: string | null;
  volymSkordare: number;
  // Direktivets volym (objekt.volym, m³fub "ska avverkas"). 0 = okänd.
  volym: number;
  stammar: number;
  skotareModell: string | null;
  skotareStart: string | null;
  skotareSlut: string | null;
  skotareObjektId: string | null;
  // Alla skotar-objekt_id i VO-gruppen (delat VO → flera skotare, t.ex. Wisent på
  // 11217392 + Elephant King på A130743_7). Saknas → [skotareObjektId].
  skotareObjektIds?: string[];
  skotareModellMaskinId: string | null;
  volymSkotare: number;
  skotatArManuell: boolean;
  // Manuella G15-timmar för icke-filsändande skotare (JD810E). > 0 =>
  // överstyr den fakt_tid-baserade skotartiden (som är 0 utan filer).
  skotarG15Manuell?: number;
  // Sista avverkningsdag = MAX(fakt_produktion.datum) — liggetidens ankare
  sistaAvverkning: string | null;
  // Tilldelad skotare (BARA maskinnamn, aldrig förare): planeringens
  // objekt.skotare_maskin_id primärt, dim-världens skotarrad som fallback
  tilldeladSkotare: string | null;
  // Maskin-id för tilldeladSkotare (samma källa som namnet). Vem är var (lib/vemArVar).
  tilldeladSkotareId?: string | null;
  // Skotaren/skördaren på traktens egna rader och senaste dag där (lass resp. produktion).
  skotarePaTrakt?: { namn: string; datum: string | null } | null;
  skordarePaTrakt?: { namn: string; datum: string | null } | null;
  antalLass: number;
  dieselTotal: number;
  dagar: number | null;
  status: 'pagaende' | 'avslutat';
  // Skördning/skotning klar-signaler (explicit, för sektionsindelningen).
  // status='avslutat' = skotningen klar; skördning klar ensamt är INTE avslutat.
  skordningAvslutad: boolean;
  skotningAvslutad: boolean;
  egenSkotning: boolean;
  grotSkotning: boolean;
  // GROT-anpassat avverkningsobjekt (dim_objekt.grot_anpassad). Skild från
  // grotSkotning (=risskotning, det separata skotarjobbet) — se hooken.
  grotAnpassad: boolean;
  // grot_hamtad (date, NULL = riset ligger kvar på hygget). Frikopplar riset
  // HELT från virkets skotningsstatus — riset räknas tills DET är hämtat.
  grotHamtad: string | null;
  // Skotargruppering: lassdata (hård) → tilldelad_skotare (planerad) → null.
  // dim_objekt.maskin_id är SKÖRDAREN och används ALDRIG här.
  skotareKalla: 'lass' | 'tilldelad' | null;
  // Satt när lassdatan säger en annan skotare än tilldelningen — visas som
  // stillsam notis, aldrig som tyst övertäckning.
  skotareAvvikelse: { lass: string; tilldelad: string } | null;
  // Aktiv koppling till ett PÅGÅENDE risjobb (F3)
  risskotningPagar: boolean;
  /** Summa lass (m³fub) på kopplade risjobb; null = inget kopplat risjobb med lass. */
  risSkotatM3?: number | null;
  /** Något kopplat risjobb gäller också andra trakter (lassen går inte att dela upp). */
  risDelas?: boolean;
  externSkotning: boolean;
  externForetag: string;
  externPrisTyp: 'm3' | 'timme';
  externPris: number;
  externAntal: number;
  skordareLastDate: string | null;
  skotareLastDate: string | null;
}

export interface BuildUppfoljningDataInput {
  obj: UppfoljningObjekt;
  tidRows: any[];
  prodRows: any[];
  sortRows: any[];
  lassRows: any[];
  lassSortRows: any[];
  avbrottRows: any[];
  dimSort: any[];
  dimTradslag: any[];
  dimOperators: any[];
  dimMaskin: any[];
  // Steg 2a — skotare per maskin + omlastning. Additivt; default [].
  // Manuellt skotarlager (skotare_objekt_manuell) för de visade objekten:
  // egna rader (objekt_id = detta objekt) + tillskrivna omlastningsrader
  // (avser_objekt_id = detta objekt). GROT-markörer (maskin_id NULL) redan
  // bortfiltrerade i hooken.
  skotareManuellRows?: any[];
  // fakt_lass / fakt_tid för de omlastningsobjekt vars arbete TILLSKRIVS ett
  // visat objekt (via avser_objekt_id). Grupperas per (objekt_id, maskin_id).
  omlLassRows?: any[];
  omlTidRows?: any[];
}

// Steg 2b — en skotarmaskin med HELA det platta skotarfält-settet, så vyns
// maskinväljare kan överstyra `data` med en enda maskins siffror (full storlek).
// arOmlastning=true ⇒ maskinens volym räknas EJ i objektets skotade total.
export interface SkotareMaskinStat {
  maskinId: string;
  namn: string;
  arOmlastning: boolean;
  skotat: number;
  antalLass: number;
  /** Minst en dag saknar känt antal lass (manuell total) — antalLass är då för lågt. */
  lassAntalOkant: boolean;
  /** Volym på de lass vars antal är känt — täljaren för snittlass. */
  kandLassVolym: number;
  skotareG15h: number;
  skotareG0: number;
  skotareTomgang: number;
  skotareKortaStopp: number;
  skotareRast: number;
  skotareM3G15h: number;
  skotareLassG15h: number;
  skotareSnittlass: number;
  skotareL: number;
  skotareL_M3: number;
  skotareL_G15h: number;
  dieselSkotare: DieselDag[];
  lassPerDag: { datum: string; lass?: number; m3?: number }[];
  skotareModell: string | null;
  skotareLastDate: string | null;
}

// ── Privat helper (parar med fmtDate i page.tsx) ─────────────────────────
function fmtDate(d: string | null): string {
  if (!d) return '';
  return new Date(d).toLocaleDateString('sv-SE', { day: 'numeric', month: 'short' });
}

// ── Tidsdata ──────────────────────────────────────────────────────────────
export function buildTid(rows: any[]) {
  let processing = 0, terrain = 0, otherWork = 0, maintenance = 0, disturbance = 0, avbrottSek = 0, rast = 0, kortStopp = 0, diesel = 0, engineTime = 0, tomgangTotal = 0;
  const perDag = new Map<string, any>();

  rows.forEach(r => {
    const p = r.processing_sek || 0;
    const t = r.terrain_sek || 0;
    const o = r.other_work_sek || 0;
    const m = r.maintenance_sek || 0;
    const di = r.disturbance_sek || 0;
    const ab = r.avbrott_sek || 0;
    const ra = r.rast_sek || 0;
    const ks = r.kort_stopp_sek || 0;
    const d = r.bransle_liter || 0;
    const et = r.engine_time_sek || 0;
    const tg = r.tomgang_sek || 0;

    processing += p; terrain += t; otherWork += o;
    maintenance += m; disturbance += di; avbrottSek += ab; rast += ra;
    kortStopp += ks; diesel += d; engineTime += et; tomgangTotal += tg;

    const datum = r.datum;
    if (datum) {
      const prev = perDag.get(datum) || { processing: 0, terrain: 0, otherWork: 0, maintenance: 0, disturbance: 0, rast: 0, kortStopp: 0, diesel: 0, tomgang: 0 };
      prev.processing += p; prev.terrain += t; prev.otherWork += o;
      prev.maintenance += m; prev.disturbance += di; prev.rast += ra;
      prev.kortStopp += ks; prev.diesel += d; prev.tomgang += tg;
      perDag.set(datum, prev);
    }
  });

  // G15 = processing + terrain + other_work. Validerat mot 5 tillverkarrapporter
  // (Ponsse "Effektiv tid" + Rottne "G(t)"); båda inkluderar övrigt arbete.
  // g0 = G15 − korta stopp följer runtime automatiskt (Ponsse G(0)).
  const runtime = processing + terrain + otherWork;
  const g0h = (runtime - kortStopp) / 3600;
  const g15h = runtime / 3600;

  const tidPerDag = Array.from(perDag.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([datum, v]) => ({
      datum,
      g15: (v.processing + v.terrain + v.otherWork) / 3600,
      diesel: v.diesel,
    }));

  return {
    g15: Math.round(g15h * 10) / 10,
    g0: Math.round(g0h * 10) / 10,
    kortaStopp: kortStopp / 3600,
    avbrott: (maintenance + disturbance + avbrottSek) / 3600,
    rast: rast / 3600,
    tomgang: tomgangTotal / 3600,
    dieselTot: diesel,
    tidPerDag,
  };
}

// ── Skotare per maskin (platta fält för väljar-överstyrning) ──────────────
// Räknar en enda skotarmaskins fulla flata skotarfält ur DESS egna tid-/lassrader.
// Manuellt (volym/G15) ERSÄTTER mätt, adderar aldrig. Diesel/tomgång/rast/korta
// stopp kommer alltid ur den mätta tiden (buildTid). fakt_tid och fakt_lass
// summeras var för sig och möts aldrig i en JOIN.
function byggSkotareMaskinStat(p: {
  maskinId: string;
  namn: string;
  modell: string | null;
  arOmlastning: boolean;
  tidRows: any[];
  lassRows: any[];
  volymManuell: number | null;
  g15Manuell: number | null;
}): SkotareMaskinStat {
  const tid = buildTid(p.tidRows);

  let volMatt = 0, antalLass = 0, lassVol = 0, utanAntal = false;
  let lastDate: string | null = null;
  const lassPerDagMap = new Map<string, { lass: number; m3: number }>();
  p.lassRows.forEach((l: any) => {
    volMatt += l.volym_m3sub || 0;
    if (arLass(l)) { antalLass += 1; lassVol += l.volym_m3sub || 0; } else utanAntal = true;
    if (l.datum) {
      const prev = lassPerDagMap.get(l.datum) || { lass: 0, m3: 0 };
      if (arLass(l)) prev.lass += 1;
      prev.m3 += l.volym_m3sub || 0;
      lassPerDagMap.set(l.datum, prev);
      if (!lastDate || l.datum > lastDate) lastDate = l.datum;
    }
  });
  p.tidRows.forEach((t: any) => { if (t.datum && (!lastDate || t.datum > lastDate)) lastDate = t.datum; });

  const volym = p.volymManuell != null ? p.volymManuell : volMatt;
  const g15 = p.g15Manuell != null ? Math.round(p.g15Manuell * 10) / 10 : tid.g15;
  // G0 = G15 − korta stopp (skotare har kort_stopp ≈ 0 → G0 ≈ G15).
  const g0 = p.g15Manuell != null ? Math.max(0, Math.round((g15 - tid.kortaStopp) * 10) / 10) : tid.g0;
  const diesel = tid.dieselTot;

  const lassPerDag = Array.from(lassPerDagMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([d, v]) => {
      const dt = new Date(d);
      return { datum: `${dt.getDate()}/${dt.getMonth() + 1}`, lass: v.lass > 0 ? v.lass : undefined, m3: Math.round(v.m3) };
    });

  const dieselSkotare: DieselDag[] = tid.tidPerDag
    .filter(d => d.diesel > 0)
    .map(d => {
      const dt = new Date(d.datum);
      return { datum: `${dt.getDate()}/${dt.getMonth() + 1}`, liter: Math.round(d.diesel) };
    });

  return {
    maskinId: p.maskinId,
    namn: p.namn,
    arOmlastning: p.arOmlastning,
    skotat: Math.round(volym),
    antalLass,
    lassAntalOkant: utanAntal,
    kandLassVolym: lassVol,
    skotareG15h: g15,
    skotareG0: g0,
    skotareTomgang: Math.round(tid.tomgang * 10) / 10,
    skotareKortaStopp: Math.round(tid.kortaStopp * 10) / 10,
    skotareRast: Math.round(tid.rast * 10) / 10,
    skotareM3G15h: g15 > 0 ? Math.round((volym / g15) * 10) / 10 : 0,
    // Lass/G15h bara när varje dag har ett känt antal lass — annars är antalet
    // för lågt mot tiden. Snittlass räknas på de lass som är kända och deras volym.
    skotareLassG15h: g15 > 0 && !utanAntal ? Math.round((antalLass / g15) * 100) / 100 : 0,
    skotareSnittlass: antalLass > 0 ? Math.round(((utanAntal ? lassVol : volym) / antalLass) * 10) / 10 : 0,
    skotareL: Math.round(diesel),
    skotareL_M3: volym > 0 ? Math.round((diesel / volym) * 100) / 100 : 0,
    skotareL_G15h: g15 > 0 ? Math.round((diesel / g15) * 100) / 100 : 0,
    dieselSkotare,
    lassPerDag,
    skotareModell: p.modell,
    skotareLastDate: lastDate,
  };
}

// ── Avbrott ───────────────────────────────────────────────────────────────
export function deduplicateAvbrott(rows: any[]): any[] {
  // Group by datum+maskin_id+kategori_kod+typ+langd_sek, keep the entry with the longest duration (latest MOM file)
  const groups = new Map<string, any>();
  rows.forEach(r => {
    const key = `${r.datum}|${r.maskin_id}|${r.kategori_kod}|${r.typ}|${r.langd_sek}`;
    if (!groups.has(key)) groups.set(key, r);
  });
  return Array.from(groups.values());
}

export function buildAvbrott(rows: any[], opts: { g15Split?: boolean } = {}): AvbrottRad[] {
  const { g15Split = true } = opts;
  const deduped = deduplicateAvbrott(rows);
  // G15-splitten gäller SKÖRDARE: DownTime under gränsen är samma fenomen som
  // maskinens korta pauser och räknas in i "Korta stopp"-raden via
  // kortaAvbrottTimmar() — inte här. SKOTARE saknar korta pauser-begreppet
  // (kort_stopp_sek = 0) — deras rader visas OFILTRERADE med riktiga kategorier
  // (g15Split: false). Se lib/g15.ts.
  const urval = g15Split
    ? deduped.filter((r: any) => (r.langd_sek || 0) >= G15_GRANS_SEK)
    : deduped;
  const m = new Map<string, { tid: number; antal: number; typ: string }>();
  urval.forEach(r => {
    const orsak = r.kategori_kod || r.typ || 'Övrigt';
    const typ = r.typ || 'Övrigt';
    const prev = m.get(orsak) || { tid: 0, antal: 0, typ };
    prev.tid += (r.langd_sek || 0);
    prev.antal += 1;
    m.set(orsak, prev);
  });
  return Array.from(m.entries())
    .map(([orsak, v]) => ({ orsak, typ: v.typ, sek: v.tid, antal: v.antal }))
    .sort((a, b) => b.sek - a.sek);
}

// Korta pauser-hemflytt — BARA SKÖRDARE: DownTime under G15-gränsen är samma
// fenomen som maskinens korta pauser (kort_stopp_sek) — verifierat i MOM-källor
// (objektbytesglapp, 0 väggklocke-överlapp → adderbara utan dubbelräkning).
// Används ALDRIG för skotare (de saknar korta pauser-begreppet). Timmar.
export function kortaAvbrottTimmar(rows: any[]): number {
  return deduplicateAvbrott(rows)
    .filter((r: any) => (r.langd_sek || 0) < G15_GRANS_SEK)
    .reduce((s: number, r: any) => s + (r.langd_sek || 0), 0) / 3600;
}

// ── Förare ────────────────────────────────────────────────────────────────
export function opNamn(opId: string, operatorMap: Map<string, string>): string {
  // Try dim_operator lookup first
  const namn = operatorMap.get(opId);
  if (namn) return namn;
  // Fallback: strip maskin_id prefix (format: "maskinId_opKey")
  const idx = opId.indexOf('_');
  return idx >= 0 ? opId.substring(idx + 1) : opId;
}

export function buildForare(rows: any[], operatorMap: Map<string, string>): { aktiv: string; tidigare: Forare[] } {
  // Group by operator_id, track first/last date
  const opDates = new Map<string, { min: string; max: string }>();
  rows.forEach((r: any) => {
    const opId = r.operator_id;
    if (!opId) return;
    const d = r.datum;
    if (!d) return;
    const prev = opDates.get(opId);
    if (!prev) {
      opDates.set(opId, { min: d, max: d });
    } else {
      if (d < prev.min) prev.min = d;
      if (d > prev.max) prev.max = d;
    }
  });
  if (opDates.size === 0) return { aktiv: '', tidigare: [] };
  // Sort by last date descending — most recent is aktiv
  const sorted = Array.from(opDates.entries())
    .sort(([, a], [, b]) => b.max.localeCompare(a.max));
  const aktiv = opNamn(sorted[0][0], operatorMap);
  const tidigare: Forare[] = sorted.slice(1).map(([opId, dates]) => ({
    namn: opNamn(opId, operatorMap),
    fran: fmtDate(dates.min),
    till: fmtDate(dates.max),
  }));
  return { aktiv, tidigare };
}

// ── Huvudtransform ────────────────────────────────────────────────────────
export function buildUppfoljningData(input: BuildUppfoljningDataInput): UppfoljningData {
  const { obj, tidRows, prodRows, sortRows, lassRows, lassSortRows, avbrottRows, dimSort, dimTradslag, dimOperators, dimMaskin } = input;
  const skotareManuellRows = input.skotareManuellRows || [];
  const omlLassRows = input.omlLassRows || [];
  const omlTidRows = input.omlTidRows || [];

  const sortMap = new Map<string, string>();
  dimSort.forEach((s: any) => { if (s.namn) sortMap.set(s.sortiment_id, s.namn); });

  // Maskinnamn: visningsnamn || modell || maskin_id (samma regel som resten av appen).
  const maskinNamnMap = new Map<string, string>();
  dimMaskin.forEach((m: any) => {
    if (!m.maskin_id) return;
    const namn = (m.visningsnamn && String(m.visningsnamn).trim()) || m.modell || m.maskin_id;
    maskinNamnMap.set(m.maskin_id, namn);
  });
  const maskinNamn = (mid: string) => maskinNamnMap.get(mid) || mid;

  // Modellsträng per maskin (för per-maskin-kortens "modell"-rad).
  const maskinModellMap = new Map<string, string>();
  dimMaskin.forEach((m: any) => { const n = (m.visningsnamn || '').trim() || m.modell; if (m.maskin_id && n) maskinModellMap.set(m.maskin_id, n); });
  const maskinModell = (mid: string) => maskinModellMap.get(mid) || null;

  const tradslagMap = new Map<string, string>();
  dimTradslag.forEach((t: any) => { if (t.namn) tradslagMap.set(t.tradslag_id, t.namn); });

  const operatorMap = new Map<string, string>();
  dimOperators.forEach((o: any) => {
    const namn = o.operator_namn || o.operator_key || '';
    if (namn) operatorMap.set(o.operator_id, namn);
  });

  // Build sets of harvester/forwarder maskin_ids from dim_maskin
  const harvesterIds = new Set<string>();
  const forwarderIds = new Set<string>();
  dimMaskin.forEach((m: any) => {
    const typ = (m.maskin_typ || '').toLowerCase();
    if (typ === 'harvester' || typ === 'skördare') harvesterIds.add(m.maskin_id);
    else if (typ === 'forwarder' || typ === 'skotare') forwarderIds.add(m.maskin_id);
  });

  const skId = obj.skordareObjektId;
  const stId = obj.skotareObjektId;
  // VO-grupp: delat VO → flera objekt_id. Detaljen räknar över HELA gruppen (samma
  // mängd som listan i useUppfoljningList) så lista==detalj. Fallback till det
  // enskilda objektet när arrayerna saknas (äldre anropare / tomt objekt).
  const skIds = new Set<string>(obj.skordareObjektIds?.length ? obj.skordareObjektIds : (skId ? [skId] : []));
  const stIds = new Set<string>(obj.skotareObjektIds?.length ? obj.skotareObjektIds : (stId ? [stId] : []));
  // Shared = något objekt_id hostar BÅDE skördare och skotare (t.ex. 11217392 med
  // Scorpion + Wisent) → typ-splitten nedan behövs för att inte blanda maskintyper.
  const shared = [...skIds].some(id => stIds.has(id));
  // För shared objekt: behåll bara skördare för skördar-settet, bara skotare för skotar-settet.
  const skTidRows = tidRows.filter((r: any) => skIds.has(r.objekt_id) && (!shared || !forwarderIds.has(r.maskin_id)));
  const stTidRows = tidRows.filter((r: any) => stIds.has(r.objekt_id) && (!shared || !harvesterIds.has(r.maskin_id)));
  const skTid = buildTid(skTidRows);
  const stTid = buildTid(stTidRows);

  // Production aggregation — exclude forwarders when shared objekt_id
  const skProd = prodRows.filter((r: any) => skIds.has(r.objekt_id) && (!shared || !forwarderIds.has(r.maskin_id)));
  let totalStammar = 0, totalVol = 0;
  skProd.forEach((p: any) => {
    totalStammar += p.stammar || 0;
    totalVol += p.volym_m3sub || 0;
  });
  const medelstam = totalStammar > 0 ? Math.round((totalVol / totalStammar) * 100) / 100 : 0;
  const stamPerG15 = skTid.g15 > 0 ? Math.round((totalStammar / skTid.g15) * 10) / 10 : 0;
  const m3PerG15Sk = skTid.g15 > 0 ? Math.round((totalVol / skTid.g15) * 10) / 10 : 0;

  // Produktion per dag (skördare)
  const prodPerDagMap = new Map<string, number>();
  skProd.forEach((r: any) => {
    if (!r.datum) return;
    prodPerDagMap.set(r.datum, (prodPerDagMap.get(r.datum) || 0) + (r.volym_m3sub || 0));
  });
  const prodSkordarePerDag = Array.from(prodPerDagMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([d, m3]) => {
      const date = new Date(d);
      return { datum: `${date.getDate()}/${date.getMonth() + 1}`, m3: Math.round(m3) };
    });

  // Per trädslag — grupperat på NORMALISERAT namn (lib/tradslag), inte på
  // maskinens råa namn: 'ÖVR_LÖV', 'ÖVR LÖV', 'LÖV' och 'LOV2' är samma
  // "Övrigt löv" och ska bli EN rad, inte två med olika färg.
  const tradslagAgg = new Map<string, number>();
  skProd.forEach((r: any) => {
    const ratt = r.tradslag_id ? tradslagMap.get(r.tradslag_id) : null;
    const ts = tradslagLabel(ratt);
    tradslagAgg.set(ts, (tradslagAgg.get(ts) || 0) + (r.volym_m3sub || 0));
  });
  const totalTradslagVol = Array.from(tradslagAgg.values()).reduce((a, b) => a + b, 0);
  const tradslag = Array.from(tradslagAgg.entries())
    .map(([namn, vol]) => ({ namn, pct: totalTradslagVol > 0 ? Math.round((vol / totalTradslagVol) * 100) : 0 }))
    .sort((a, b) => b.pct - a.pct);

  // Sortiment — use FPR (skotare/fakt_lass_sortiment) if available, fallback to HPR (skördare/fakt_sortiment)
  const sortAgg = new Map<string, number>();
  if (lassSortRows.length > 0) {
    lassSortRows.forEach((r: any) => {
      const namn = r.sortiment_namn || sortMap.get(r.sortiment_id) || r.sortiment_id || 'Övrigt';
      sortAgg.set(namn, (sortAgg.get(namn) || 0) + (r.volym_m3sub || 0));
    });
  } else {
    const skSort = sortRows.filter((r: any) => skIds.has(r.objekt_id));
    skSort.forEach((r: any) => {
      const namn = sortMap.get(r.sortiment_id) || r.sortiment_id || 'Övrigt';
      sortAgg.set(namn, (sortAgg.get(namn) || 0) + (r.volym_m3sub || 0));
    });
  }
  const sortiment = Array.from(sortAgg.entries())
    .map(([namn, vol]) => ({ namn, m3: Math.round(vol) }))
    .sort((a, b) => b.m3 - a.m3);

  // Filter avbrott: match by objekt_id OR by maskin_id (for data stored under different objekt_ids)
  // Use fakt_tid date range + object work period to scope maskin_id-based matches
  const skDatumSet = new Set(skTidRows.map((r: any) => r.datum).filter(Boolean));
  const stDatumSet = new Set(stTidRows.map((r: any) => r.datum).filter(Boolean));
  const inDateRange = (datum: string | null, start: string | null, slut: string | null): boolean => {
    if (!datum || !start) return false;
    return datum >= start && (!slut || datum <= slut);
  };
  const skAvbrott = skIds.size > 0 ? avbrottRows.filter((r: any) => {
    if (harvesterIds.has(r.maskin_id)) {
      return skIds.has(r.objekt_id) || skDatumSet.has(r.datum) || inDateRange(r.datum, obj.skordareStart, obj.skordareSlut);
    }
    return skIds.has(r.objekt_id) && !shared;
  }) : [];
  const stAvbrott = stIds.size > 0 ? avbrottRows.filter((r: any) => {
    if (forwarderIds.has(r.maskin_id)) {
      return stIds.has(r.objekt_id) || stDatumSet.has(r.datum) || inDateRange(r.datum, obj.skotareStart, obj.skotareSlut);
    }
    return stIds.has(r.objekt_id) && !shared;
  }) : [];

  // Lass
  // Summan är SKOTNINGSAVSTÅND (enkelriktat), inte körd sträcka — raden nedan
  // heter skotningsavstand och visas som "skotningsavstånd" i UppfoljningVy.
  // En rad utan antal (manuell total, eller lassen hittades inte) bär volym men
  // räknas aldrig som ett lass (lib/lassRader).
  let totalLassVol = 0, totalSkotAvst = 0, kandaLassVol = 0, antalLass = 0, utanAntal = false;
  const lassPerDagMap = new Map<string, { lass: number; m3: number }>();
  lassRows.forEach((l: any) => {
    totalLassVol += l.volym_m3sub || 0;
    totalSkotAvst += skotningsavstandM(l.korstracka_m);
    if (arLass(l)) { antalLass += 1; kandaLassVol += l.volym_m3sub || 0; } else utanAntal = true;
    if (l.datum) {
      const prev = lassPerDagMap.get(l.datum) || { lass: 0, m3: 0 };
      if (arLass(l)) prev.lass += 1;
      prev.m3 += (l.volym_m3sub || 0);
      lassPerDagMap.set(l.datum, prev);
    }
  });
  const snittLass = antalLass > 0 ? Math.round((kandaLassVol / antalLass) * 10) / 10 : 0;
  // Skotartid: fakt_tid-baserad G15 normalt. För icke-filsändande skotare
  // (JD810E) finns ingen fakt_tid -> stTid.g15 = 0; då används manuellt
  // angivna G15-timmar (dim_objekt.skotning_g15_manuell). Källmärks så vyn
  // visar att tiden är manuell, precis som volymen.
  const skotarG15Manuell = Number(obj.skotarG15Manuell) || 0;
  const skotareTidManuell = stTid.g15 <= 0 && skotarG15Manuell > 0;
  const skotareG15hEff = skotareTidManuell ? skotarG15Manuell : stTid.g15;
  const lassPerG15 = skotareG15hEff > 0 && !utanAntal ? Math.round((antalLass / skotareG15hEff) * 100) / 100 : 0;
  const m3PerG15St = skotareG15hEff > 0 ? Math.round((obj.volymSkotare / skotareG15hEff) * 10) / 10 : 0;
  const avstand = antalLass > 0 ? Math.round(totalSkotAvst / antalLass) : 0;
  const lassPerDag = Array.from(lassPerDagMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([d, v]) => {
      const date = new Date(d);
      return { datum: `${date.getDate()}/${date.getMonth() + 1}`, lass: v.lass > 0 ? v.lass : undefined, m3: Math.round(v.m3) };
    });

  // Diesel
  const dieselPerM3Sk = obj.volymSkordare > 0 ? Math.round((skTid.dieselTot / obj.volymSkordare) * 100) / 100 : 0;
  const dieselPerTimSk = skTid.g15 > 0 ? Math.round((skTid.dieselTot / skTid.g15) * 100) / 100 : 0;
  const dieselPerM3St = obj.volymSkotare > 0 ? Math.round((stTid.dieselTot / obj.volymSkotare) * 100) / 100 : 0;
  const dieselPerG15St = stTid.g15 > 0 ? Math.round((stTid.dieselTot / stTid.g15) * 100) / 100 : 0;

  const totalDiesel = Math.round(skTid.dieselTot) + Math.round(stTid.dieselTot);
  const totalDieselPerM3 = obj.volymSkordare > 0 ? Math.round((totalDiesel / obj.volymSkordare) * 100) / 100 : 0;

  // ── Steg 2a: Skotare PER MASKIN + omlastning ─────────────────────────────
  // Skotad total räknas per OBJEKT_ID (aldrig per VO). En skotare vars manuella
  // rad på DETTA objekt har ar_omlastning=true bidrar med 0 till skotad total
  // (arbetet visas separat, räknas ej). Effektiv volym = manuell volym_m3 om
  // satt, annars mätt fakt_lass — manuellt ERSÄTTER, adderar aldrig.
  // Hela VO-gruppens objekt_id — så egna manuella rader (t.ex. Elephant Kings rad
  // på dess hem-objekt A130743_7) och omlastnings-avser fångas över hela gruppen.
  const thisObjIds = new Set<string>([...skIds, ...stIds]);

  // Detta objekts fakt_lass grupperat per maskin_id (maskin_id NULL = grot, skip).
  const lassPerMaskin = new Map<string, { volym: number; antalLass: number; okant: boolean }>();
  lassRows.forEach((l: any) => {
    const mid = l.maskin_id;
    if (!mid) return;
    const prev = lassPerMaskin.get(mid) || { volym: 0, antalLass: 0, okant: false };
    prev.volym += l.volym_m3sub || 0;
    if (arLass(l)) prev.antalLass += 1; else prev.okant = true;
    lassPerMaskin.set(mid, prev);
  });

  // G15-sekunder per skotarmaskin ur detta objekts tidrader.
  const g15SekPerMaskin = new Map<string, number>();
  stTidRows.forEach((r: any) => {
    const mid = r.maskin_id;
    if (!mid) return;
    g15SekPerMaskin.set(mid, (g15SekPerMaskin.get(mid) || 0) + g15Sek(r.processing_sek, r.terrain_sek, r.other_work_sek));
  });

  // Egna manuella rader (objekt_id = detta objekt), per maskin_id.
  const egnaManuellPerMaskin = new Map<string, any>();
  skotareManuellRows.forEach((r: any) => {
    if (r.maskin_id && thisObjIds.has(r.objekt_id)) egnaManuellPerMaskin.set(r.maskin_id, r);
  });

  const skotarMaskinIds = new Set<string>();
  lassPerMaskin.forEach((_v, k) => skotarMaskinIds.add(k));
  egnaManuellPerMaskin.forEach((_v, k) => skotarMaskinIds.add(k));
  const skotarePerMaskin = Array.from(skotarMaskinIds).map(mid => {
    const lass = lassPerMaskin.get(mid);
    const man: any = egnaManuellPerMaskin.get(mid) || null; // rå rad (har även g15_timmar)
    const matt = lass?.volym || 0;
    // EN-regeln (lib/skotat): dela upp maskinens volym i egen (räknas) + omlastning (räknas ej).
    const { egen, omlastning } = resolveSkotareVolym(man as SkotareManuellRad | null, matt);
    const harManuellVol = !!(man && (man.volym_egen_skotning != null || man.volym_omlastning != null || man.volym_m3 != null));
    const harManuellG15 = !!(man && man.g15_timmar != null);
    // Omlastnings-visning: explicit flagga, eller ren omlastning (egen=0, omlastning>0).
    const arOmlastning = !!(man && man.ar_omlastning) || (omlastning > 0 && egen === 0);
    const g15 = harManuellG15 ? Number(man!.g15_timmar) : (g15SekPerMaskin.get(mid) || 0) / 3600;
    return {
      maskinId: mid,
      namn: maskinNamn(mid),
      // Omlastningsmaskin visar sin omlastningsvolym (märks "ej i total"), annars egen skotning.
      volym: Math.round(arOmlastning ? omlastning : egen),
      antalLass: lass?.antalLass || 0,
      lassAntalOkant: lass?.okant === true,
      g15: Math.round(g15 * 10) / 10,
      arOmlastning,
      kalla: (harManuellVol || harManuellG15 ? 'manuell' : 'mätt') as 'mätt' | 'manuell',
    };
  }).sort((a, b) => b.volym - a.volym);

  // Tillskriven omlastning: manuella rader vars avser_objekt_id = detta objekt
  // OCH ar_omlastning=true. Arbetet ligger under radens objekt_id (annat objekt).
  const omlastningArbete = skotareManuellRows
    .filter((r: any) => r.ar_omlastning && r.maskin_id && r.avser_objekt_id && thisObjIds.has(r.avser_objekt_id))
    .map((r: any) => {
      const franObjektId: string = r.objekt_id;
      const mid: string = r.maskin_id;
      // FYSISK drift följer med som ARBETE (Martin): G15, G0, diesel, lass är
      // maskinens SANNA verklighet — den brände diesel och tog tid när den
      // omlastade. BARA volymen mot skotad total nollas, aldrig arbetet.
      let volym = 0, antalLass = 0, g15sek = 0, dieselL = 0, kortStoppSek = 0;
      omlLassRows.forEach((l: any) => {
        if (l.objekt_id === franObjektId && l.maskin_id === mid) {
          volym += l.volym_m3sub || 0;
          antalLass += 1;
        }
      });
      omlTidRows.forEach((t: any) => {
        if (t.objekt_id === franObjektId && t.maskin_id === mid) {
          g15sek += g15Sek(t.processing_sek, t.terrain_sek, t.other_work_sek);
          dieselL += t.bransle_liter || 0;
          kortStoppSek += t.kort_stopp_sek || 0;
        }
      });
      // Manuellt ERSÄTTER mätt även för omlastningsradens egen volym/tid.
      const volEff = r.volym_m3 != null ? Number(r.volym_m3) : volym;
      const g15Eff = r.g15_timmar != null ? Number(r.g15_timmar) : g15sek / 3600;
      // G0 = G15 − korta stopp (skotare har kort_stopp ≈ 0 → G0 ≈ G15).
      const g0Eff = Math.max(0, g15Eff - kortStoppSek / 3600);
      return {
        maskinId: mid,
        namn: maskinNamn(mid),
        volym: Math.round(volEff),
        antalLass,
        g15: Math.round(g15Eff * 10) / 10,
        g0: Math.round(g0Eff * 10) / 10,
        diesel: Math.round(dieselL),
        franObjektId,
      };
    })
    .sort((a, b) => b.volym - a.volym);

  // ── Steg 2b: skotareMaskiner — en post per skotarmaskin med HELA det platta
  // skotarfält-settet, så vyns maskinväljare kan överstyra `data`. Två källor:
  //  (A) maskiner med lass PÅ detta objekt (t.ex. Wisent) — ur detta objekts
  //      tid-/lassrader, filtrerade per maskin_id.
  //  (B) tillskriven omlastning (t.ex. Elephant King) — ur omlastningsobjektets
  //      tid-/lassrader; arOmlastning=true (volymen räknas ej i skotad total).
  const skotareMaskinerA: SkotareMaskinStat[] = Array.from(skotarMaskinIds).map(mid => {
    const man = egnaManuellPerMaskin.get(mid);
    return byggSkotareMaskinStat({
      maskinId: mid,
      namn: maskinNamn(mid),
      modell: maskinModell(mid),
      arOmlastning: !!(man && man.ar_omlastning),
      tidRows: stTidRows.filter((r: any) => r.maskin_id === mid),
      lassRows: lassRows.filter((l: any) => l.maskin_id === mid),
      volymManuell: man && man.volym_m3 != null ? Number(man.volym_m3) : null,
      g15Manuell: man && man.g15_timmar != null ? Number(man.g15_timmar) : null,
    });
  }).sort((a, b) => b.skotat - a.skotat);

  const skotareMaskinerB: SkotareMaskinStat[] = skotareManuellRows
    .filter((r: any) => r.ar_omlastning && r.maskin_id && r.avser_objekt_id && thisObjIds.has(r.avser_objekt_id))
    .map((r: any) => {
      const franObjektId: string = r.objekt_id;
      const mid: string = r.maskin_id;
      return byggSkotareMaskinStat({
        maskinId: mid,
        namn: maskinNamn(mid),
        modell: maskinModell(mid),
        arOmlastning: true,
        tidRows: omlTidRows.filter((t: any) => t.objekt_id === franObjektId && t.maskin_id === mid),
        lassRows: omlLassRows.filter((l: any) => l.objekt_id === franObjektId && l.maskin_id === mid),
        volymManuell: r.volym_m3 != null ? Number(r.volym_m3) : null,
        g15Manuell: r.g15_timmar != null ? Number(r.g15_timmar) : null,
      });
    })
    .sort((a, b) => b.skotat - a.skotat);

  // Riktiga skotare först, omlastning sist (matchar väljarens ordning).
  const skotareMaskiner: SkotareMaskinStat[] = [...skotareMaskinerA, ...skotareMaskinerB];

  // Skotad total = DELADE regeln (lib/skotat.objektSkotat), IDENTISK med listan (useUppfoljningList)
  // och översikten — aldrig en egen summering här. Bygg samma indata som listan:
  //  • lassPerMaskin ur RÅ fakt_lass (maskin_id NULL → sentinel, bevaras som i listan),
  //  • manuellRadPerMaskin ur egna manuella rader (rå),
  //  • manuellObjektNiva: objekt-nivå-raden (maskin_id NULL) filtreras bort i hooken, men
  //    obj.volymSkotare bär redan listans värde och när skotatArManuell gäller trumfar det allt.
  const lassPMForTotal = new Map<string, number>();
  lassRows.forEach((l: any) => {
    const mid = l.maskin_id || '__ingen__';
    lassPMForTotal.set(mid, (lassPMForTotal.get(mid) || 0) + (l.volym_m3sub || 0));
  });
  const manRadPMForTotal = new Map<string, SkotareManuellRad>();
  egnaManuellPerMaskin.forEach((r: any, mid: string) => manRadPMForTotal.set(mid, r as SkotareManuellRad));
  const nyttSkotat = (lassPMForTotal.size > 0 || manRadPMForTotal.size > 0 || obj.skotatArManuell)
    ? Math.round(objektSkotat({
        lassPerMaskin: lassPMForTotal,
        manuellRadPerMaskin: manRadPMForTotal,
        manuellObjektNiva: obj.skotatArManuell ? obj.volymSkotare : null,
      }).skotat)
    : Math.round(obj.volymSkotare);

  // Kvar i skogen
  const volSk = obj.volymSkordare;
  const volSt = nyttSkotat;
  const framkort = volSk > 0 ? Math.round((volSt / volSk) * 100) : 0;
  const kvarPct = Math.max(0, 100 - framkort);

  // Build diesel per day
  const dieselSkordare: DieselDag[] = skTid.tidPerDag
    .filter(d => d.diesel > 0)
    .map(d => {
      const date = new Date(d.datum);
      return { datum: `${date.getDate()}/${date.getMonth() + 1}`, liter: Math.round(d.diesel) };
    });
  const dieselSkotare: DieselDag[] = stTid.tidPerDag
    .filter(d => d.diesel > 0)
    .map(d => {
      const date = new Date(d.datum);
      return { datum: `${date.getDate()}/${date.getMonth() + 1}`, liter: Math.round(d.diesel) };
    });

  const skForare = buildForare(skTidRows, operatorMap);
  const stForare = buildForare(stTidRows, operatorMap);

  // Build maskiner array
  const maskiner: Maskin[] = [];
  if (obj.skordareModell) {
    maskiner.push({
      typ: 'Skördare',
      modell: obj.skordareModell,
      start: fmtDate(obj.skordareStart),
      slut: obj.skordareSlut ? fmtDate(obj.skordareSlut) : 'pågår',
      aktivForare: skForare.aktiv,
      ...(skForare.tidigare.length > 0 ? { tidigareForare: skForare.tidigare } : {}),
    });
  }
  if (obj.skotareModell) {
    maskiner.push({
      typ: 'Skotare',
      modell: obj.skotareModell,
      start: fmtDate(obj.skotareStart),
      slut: obj.skotareSlut ? fmtDate(obj.skotareSlut) : 'pågår',
      aktivForare: stForare.aktiv,
      ...(stForare.tidigare.length > 0 ? { tidigareForare: stForare.tidigare } : {}),
    });
  }

  return {
    objektNamn: obj.namn,
    objektId: obj.skotareObjektId || obj.skordareObjektId || obj.vo_nummer || null,
    voNummer: obj.vo_nummer || null,
    skordat: Math.round(volSk),
    skotat: Math.round(volSt),
    skotarePerMaskin,
    omlastningArbete,
    skotareMaskiner,
    kvarPct,
    egenSkotning: obj.egenSkotning,
    grotSkotning: obj.grotSkotning,
    grotAnpassad: obj.grotAnpassad,
    grotHamtad: obj.grotHamtad,
    risSkotatM3: obj.risSkotatM3 ?? null,
    risDelas: obj.risDelas === true,
    externSkotning: obj.externSkotning,
    externForetag: obj.externForetag,
    externPrisTyp: obj.externPrisTyp,
    externPris: obj.externPris,
    externAntal: obj.externAntal,
    maskiner,
    // V6 meta
    typ: obj.typ,
    areal: obj.areal,
    agare: obj.agare,
    status: obj.status,
    volym: obj.volym,
    skordareModell: obj.skordareModell,
    skordareStart: obj.skordareStart,
    skordareSlut: obj.skordareSlut,
    skordareLastDate: obj.skordareLastDate,
    sistaAvverkning: obj.sistaAvverkning,
    skotatArManuell: obj.skotatArManuell,
    skotareModell: obj.skotareModell,
    skotareStart: obj.skotareStart,
    skotareSlut: obj.skotareSlut,
    skotareLastDate: obj.skotareLastDate,
    operatorSkordare: skForare.aktiv || null,
    operatorSkotare: stForare.aktiv || null,
    prodSkordarePerDag,
    // Tid — all in hours
    skordareG15h: skTid.g15,
    skordareG0: skTid.g0,
    skordareTomgang: Math.round(skTid.tomgang * 10) / 10,
    skordareKortaStopp: Math.round((skTid.kortaStopp + kortaAvbrottTimmar(skAvbrott)) * 10) / 10,
    // Rå kort_stopp (ShortDownTime) utan kortaAvbrott-fold — 0 = maskinen
    // rapporterar ingen signal (skotare), grunden för "rapporteras inte".
    skordareKortStoppRaa: Math.round(skTid.kortaStopp * 10) / 10,
    skordareRast: Math.round(skTid.rast * 10) / 10,
    skordareAvbrott: Math.round(skTid.avbrott * 10) / 10,
    skotareG15h: skotareG15hEff,
    skotareTidManuell,
    skotareG0: stTid.g0,
    skotareTomgang: Math.round(stTid.tomgang * 10) / 10,
    // Skotare: rå kort_stopp_sek (= 0 i verkligheten — skotare har inga korta
    // pauser; ingen hemflytt av korta DownTime hit, de ligger i avbrottslistan).
    skotareKortaStopp: Math.round(stTid.kortaStopp * 10) / 10,
    skotareRast: Math.round(stTid.rast * 10) / 10,
    skotareAvbrott: Math.round(stTid.avbrott * 10) / 10,
    // Produktion
    skordareM3G15h: m3PerG15Sk,
    skordareStammarG15h: stamPerG15,
    skordareMedelstam: medelstam,
    skotareM3G15h: m3PerG15St,
    skotareLassG15h: lassPerG15,
    skotareSnittlass: snittLass,
    tradslag,
    sortiment,
    // Diesel
    dieselTotalt: totalDiesel,
    dieselPerM3: totalDieselPerM3,
    skordareL: Math.round(skTid.dieselTot),
    skordareL_M3: dieselPerM3Sk,
    skordareL_G15h: dieselPerTimSk,
    skotareL: Math.round(stTid.dieselTot),
    skotareL_M3: dieselPerM3St,
    skotareL_G15h: dieselPerG15St,
    dieselSkordare,
    dieselSkotare,
    // Avbrott — deduplicated totals from fakt_avbrott
    avbrottSkordare: buildAvbrott(skAvbrott),
    // Skördare: totalen räknar ENBART avbrott ≥ G15-gränsen — korta ingår i
    // "Korta stopp"-raden ovan (kortaAvbrottTimmar).
    avbrottSkordareSek: deduplicateAvbrott(skAvbrott).filter((r: any) => (r.langd_sek || 0) >= G15_GRANS_SEK).reduce((s: number, r: any) => s + (r.langd_sek || 0), 0),
    // Skotare: INGEN G15-split — alla DownTime i lista + total (skotare saknar
    // korta pauser-begreppet; se lib/g15.ts).
    avbrottSkotare: buildAvbrott(stAvbrott, { g15Split: false }),
    avbrottSkotareSek: deduplicateAvbrott(stAvbrott).reduce((s: number, r: any) => s + (r.langd_sek || 0), 0),
    // Skotarproduktion
    antalLass,
    snittlassM3: snittLass,
    lassG15h: lassPerG15,
    skotningsavstand: avstand,
    lassPerDag,
    // Balans
    skordareBalG15h: skTid.g15,
    skotareBalG15h: skotareG15hEff,
  };
}

// ── Empty-data (när ingen objekt_id finns att fetcha mot) ────────────────
export function buildEmptyData(obj: UppfoljningObjekt): UppfoljningData {
  return {
    objektNamn: obj.namn,
    objektId: obj.skotareObjektId || obj.skordareObjektId || obj.vo_nummer || null,
    voNummer: obj.vo_nummer || null,
    volym: obj.volym, skordat: 0, skotat: 0, skotarePerMaskin: [], omlastningArbete: [], skotareMaskiner: [], kvarPct: 0, egenSkotning: obj.egenSkotning, grotSkotning: obj.grotSkotning, grotAnpassad: obj.grotAnpassad, grotHamtad: obj.grotHamtad, risSkotatM3: obj.risSkotatM3 ?? null, risDelas: obj.risDelas === true,
    externSkotning: obj.externSkotning, externForetag: obj.externForetag, externPrisTyp: obj.externPrisTyp, externPris: obj.externPris, externAntal: obj.externAntal,
    maskiner: [],
    typ: obj.typ, areal: obj.areal, agare: obj.agare, status: obj.status,
    skordareModell: obj.skordareModell, skordareStart: obj.skordareStart, skordareSlut: obj.skordareSlut, skordareLastDate: obj.skordareLastDate, sistaAvverkning: obj.sistaAvverkning,
    skotatArManuell: obj.skotatArManuell,
    skotareModell: obj.skotareModell, skotareStart: obj.skotareStart, skotareSlut: obj.skotareSlut, skotareLastDate: obj.skotareLastDate,
    operatorSkordare: null, operatorSkotare: null, prodSkordarePerDag: [],
    skordareG15h: 0, skordareG0: 0, skordareTomgang: 0, skordareKortaStopp: 0, skordareKortStoppRaa: 0, skordareRast: 0, skordareAvbrott: 0,
    skotareG15h: 0, skotareG0: 0, skotareTomgang: 0, skotareKortaStopp: 0, skotareRast: 0, skotareAvbrott: 0,
    skordareM3G15h: 0, skordareStammarG15h: 0, skordareMedelstam: 0,
    skotareM3G15h: 0, skotareLassG15h: 0, skotareSnittlass: 0,
    tradslag: [], sortiment: [],
    dieselTotalt: 0, dieselPerM3: 0,
    skordareL: 0, skordareL_M3: 0, skordareL_G15h: 0,
    skotareL: 0, skotareL_M3: 0, skotareL_G15h: 0,
    dieselSkordare: [], dieselSkotare: [],
    avbrottSkordare: [], avbrottSkordareSek: 0,
    avbrottSkotare: [], avbrottSkotareSek: 0,
    antalLass: 0, snittlassM3: 0, lassG15h: 0, skotningsavstand: 0, lassPerDag: [],
    skordareBalG15h: 0, skotareBalG15h: 0,
  };
}
