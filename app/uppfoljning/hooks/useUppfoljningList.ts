'use client';

import { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import { hamtaExkluderadeObjektId } from '@/lib/objekt/exkludera';
import { harledTyp } from '@/lib/objekt/typ';
import { type UppfoljningObjekt } from '../lib/transform';
import { objektSkotat, type SkotareManuellRad } from '@/lib/skotat';
import { maskinVisningsnamn } from '@/lib/maskinNamn';
import { skotareSenast, sparSomRader, sparPerTrakt, nyast, type SkotareSenast, type SparRad } from '../lib/vemArVar';
import { svenskIdag, dagarFore } from '../lib/datum';

// ── URL-identifierare för ett objekt ─────────────────────────────────────
// Används av både listsidan (för router.push) och detaljsidan (för find).
// Prioritetsordning matchar React-keying på listraderna: läsbart vo_nummer
// först, sedan tekniska ID:n som fallback.
export function urlIdFor(obj: UppfoljningObjekt): string {
  return obj.vo_nummer || obj.skordareObjektId || obj.skotareObjektId || '';
}

// ── Helpers (lokala kopior — använda enbart inom list-bygget) ────────────
function daysSince(dateStr: string): number {
  const d = new Date(dateStr);
  const now = new Date();
  return Math.max(0, Math.floor((now.getTime() - d.getTime()) / 864e5));
}
function daysBetween(a: string, b: string): number {
  return Math.max(0, Math.floor((new Date(b).getTime() - new Date(a).getTime()) / 864e5));
}
function getMachineType(maskin: any): 'skordare' | 'skotare' | 'unknown' {
  if (!maskin) return 'unknown';
  const cat = (maskin.maskin_typ || maskin.machineCategory || '').toLowerCase();
  if (cat.includes('skördare') || cat.includes('skordare') || cat.includes('harvester')) return 'skordare';
  if (cat.includes('skotare') || cat.includes('forwarder')) return 'skotare';
  return 'unknown';
}
// Maskinnamn = appens ENA maskinnamn (lib/maskinNamn → maskinVisningsnamn): visningsnamn först,
// annars tillverkare + modell. Delas nu med översikten och resten av appen — samma etikett överallt.
// Paginerad hämtning (PostgREST-taket är 1000 rader) — fakt_lass är rå och kan överstiga det.
async function hamtaAlla<T>(bygg: () => any): Promise<T[]> {
  const PAGE = 1000; const out: T[] = []; let from = 0;
  while (true) {
    const { data, error } = await bygg().range(from, from + PAGE - 1);
    if (error) throw error;
    out.push(...((data as T[]) || []));
    if (!data || data.length < PAGE) break;
    from += PAGE;
  }
  return out;
}


/** Vem är var: varje skotares senaste arbetsdag/trakt + namn per dim-objekt. */
export interface Aktivitet {
  skotare: Map<string, SkotareSenast>;
  objektNamn: Map<string, string>;
}

export interface UseUppfoljningListResult {
  objekt: UppfoljningObjekt[];
  aktivitet: Aktivitet;
  loading: boolean;
  error: Error | null;
  /** Läs om listan (efter ett läsfel). */
  forsokIgen: () => void;
}

export function useUppfoljningList(): UseUppfoljningListResult {
  const [objekt, setObjekt] = useState<UppfoljningObjekt[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [forsok, setForsok] = useState(0);
  const [aktivitet, setAktivitet] = useState<Aktivitet>({ skotare: new Map(), objektNamn: new Map() });

  useEffect(() => {
    let cancelled = false;

    (async () => {
      setLoading(true);
      setError(null);

      try {
        // Volym SUMMERAS I DB via aggregat-vyer (en rad per objekt_id) — INTE
        // genom att hämta 8000+ råa fakt-rader och summera i klienten. Den råa
        // vägen trunkerades tyst vid PostgREST 1000-radstaket och gav dessutom
        // icke-deterministiska summor när importen skrev under paginering.
        // prod-vyns maskiner = skördare (producerar), lass-vyns = skotare.
        const [dimObjektRes, dimMaskinRes, objektTblRes, prodRes, lassRes, kopplingRes, exkluderade, skotareManuellRes, hlLassRows] = await Promise.all([
          supabase.from('dim_objekt').select('*'),
          supabase.from('dim_maskin').select('*'),
          supabase.from('objekt').select('id, namn, status, vo_nummer, markagare, areal, typ, skotare_maskin_id, volym'),
          supabase.from('vy_uppf_prod_per_objekt').select('objekt_id, volym_m3sub, stammar, sista_datum, maskin_ids'),
          supabase.from('vy_uppf_lass_per_objekt').select('objekt_id, volym_m3sub, antal_lass, sista_datum, maskin_ids'),
          supabase.from('grot_koppling').select('risjobb_objekt_id, avverknings_objekt_id'),
          hamtaExkluderadeObjektId(),
          // ALLA manuell-rader (inte bara maskin_id NULL): maskin_id SATT = utförd skotning per maskin.
          // Nya fält (volym_egen_skotning/volym_omlastning) driver EN-regeln (lib/skotat); volym_m3 = läs-fallback.
          supabase.from('skotare_objekt_manuell').select('objekt_id, maskin_id, volym_m3, g15_timmar, volym_egen_skotning, volym_omlastning, ar_omlastning'),
          // Skotarvolym per objekt+maskin ur helikopter_lass (Opti+app sammanslaget,
          // skalat, mappat) — paginerad. För den delade skotat-regeln (lib/skotat).
          hamtaAlla<{ objekt_id: string; maskin_id: string | null; volym_m3sub: number | null; datum: string | null; kalla: string | null }>(() => supabase.from('helikopter_lass').select('objekt_id, maskin_id, volym_m3sub, datum, kalla').order('objekt_id')),
        ]);
        // Hyttspåret (appens GPS i hytten) senaste två veckorna: vem som är på
        // vilken trakt, också före första lasset. Ett tillägg — går det inte att
        // läsa visas lass och produktion som förut (felet loggas).
        let sparRaderRa: { objekt_id: string | null; maskin_id: string | null; roll: string | null; datum: string | null; antal_punkter: number | null }[] = [];
        {
          const { data, error } = await supabase.from('hyttspar')
            .select('objekt_id, maskin_id, roll, datum, antal_punkter')
            .gte('datum', dagarFore(svenskIdag(), 14));
          if (error) console.warn('[uppföljning] hyttspåret kunde inte läsas', error);
          else sparRaderRa = data || [];
        }

        // Ett fel på någon källa får ALDRIG se ut som tom lista.
        const forstaFel = dimObjektRes.error || dimMaskinRes.error || objektTblRes.error || prodRes.error || lassRes.error || kopplingRes.error || skotareManuellRes.error;
        if (forstaFel) throw forstaFel;

        const dimObjekt: any[] = dimObjektRes.data || [];
        const dimMaskin: any[] = dimMaskinRes.data || [];
        const objektTbl: any[] = objektTblRes.data || [];
        const prodView: any[] = prodRes.data || [];
        const lassView: any[] = lassRes.data || [];
        const kopplingar: any[] = kopplingRes.data || [];

        const maskinMap = new Map<string, any>();
        dimMaskin.forEach(m => maskinMap.set(m.maskin_id, m));
        const skotareManuellMap = new Map<string, { volym_m3: number | null; g15_timmar: number | null }>();
        // Per (objekt, maskin) → RÅ rad. EN-regeln (lib/skotat) delar upp i egen/omlastning.
        const manPerMaskinById = new Map<string, Map<string, SkotareManuellRad>>();
        for (const r of (skotareManuellRes.data || [])) {
          if (r.maskin_id == null) {
            skotareManuellMap.set(r.objekt_id, { volym_m3: r.volym_m3, g15_timmar: r.g15_timmar });   // objekt-nivå → trumfar allt
          } else {
            if (!manPerMaskinById.has(r.objekt_id)) manPerMaskinById.set(r.objekt_id, new Map());
            manPerMaskinById.get(r.objekt_id)!.set(r.maskin_id, r as SkotareManuellRad);   // utförd skotning per maskin (rå rad)
          }
        }
        // Per-maskin skotarvolym ur helikopter_lass (den KANONISKA Opti+app-
        // sammanslagningen: mest volym per maskin+dag, skalad med Färdigskotad och
        // mappad till rätt dim-objekt) — summeras per objekt+maskin. Gör listan
        // EXAKT lika helikoptern/verkligheten, och lika detaljvyn. Den delade
        // skotat-regeln (lib/skotat) ligger kvar ovanpå: manuell per maskin trumfar
        // DEN maskinens lass; sentinel-nyckeln bevarar lass utan maskin_id.
        const lassPerMaskinById = new Map<string, Map<string, number>>();
        for (const r of hlLassRows) {
          if (!r.objekt_id) continue;
          const mid = r.maskin_id || '__ingen__';
          if (!lassPerMaskinById.has(r.objekt_id)) lassPerMaskinById.set(r.objekt_id, new Map());
          const mm = lassPerMaskinById.get(r.objekt_id)!;
          mm.set(mid, (mm.get(mid) || 0) + (Number(r.volym_m3sub) || 0));
        }

        const objektInfo = new Map<string, { agare: string; areal: number; typ: string; plSkotare: string | null; volym: number }>();
        objektTbl.forEach(o => {
          if (o.vo_nummer) {
            // skotare_maskin_id = planerarens tilldelade skotare (objekt-tabellen,
            // Martins planering). dim_objekt.tilldelad_skotare är ofta tom (Skälviken),
            // så den här är den som visar "Elefant 26" innan första lasset.
            objektInfo.set(o.vo_nummer, { agare: o.markagare || '', areal: o.areal || 0, typ: o.typ || '', plSkotare: o.skotare_maskin_id || null, volym: Number(o.volym) || 0 });
          }
        });

        // ── Hyttspåret per trakt (VO-nummer) ──
        // hyttspar.objekt_id är planeringens objekt.id; VO-numret kopplar det
        // till uppföljningens grupper (samma nyckel som objektInfo).
        const voForId = new Map<string, string>();
        objektTbl.forEach((o: any) => { if (o.id && o.vo_nummer) voForId.set(o.id, o.vo_nummer); });
        const sparPaVo: SparRad[] = sparRaderRa
          .map(r => ({ ...r, objekt_id: r.objekt_id ? voForId.get(r.objekt_id) || null : null }))
          .filter(r => r.objekt_id);
        const sparSkotare = sparPerTrakt(sparPaVo, 'skotare');
        const sparSkordare = sparPerTrakt(sparPaVo, 'skordare');

        // ── Prod-aggregat (skördare) per objekt_id, ur vyn ──
        const prodAgg = new Map<string, { vol: number; stammar: number }>();
        const prodMaxDatum = new Map<string, string>();
        const prodMaskinMap = new Map<string, string>();
        const prodMaskiner = new Map<string, string[]>();
        prodView.forEach(p => {
          if (!p.objekt_id) return;
          prodAgg.set(p.objekt_id, { vol: Number(p.volym_m3sub) || 0, stammar: Number(p.stammar) || 0 });
          if (p.sista_datum) prodMaxDatum.set(p.objekt_id, p.sista_datum);
          const mids = (p.maskin_ids || []).filter(Boolean) as string[];
          if (mids[0]) prodMaskinMap.set(p.objekt_id, mids[0]);
          prodMaskiner.set(p.objekt_id, mids);
        });

        // ── Lass-aggregat (skotare) per objekt_id, ur vyn ──
        const lassAgg = new Map<string, { vol: number; count: number }>();
        const lassMaxDatum = new Map<string, string>();
        // Första lassdagen per objekt ur helikopter_lass (Opti OCH appen). Behövs när
        // skotaren bara registrerar i appen och saknar egen dim_objekt-rad (Elefant 26
        // på Brokamåla 15 V-H -26, 4 dec 2026): då fanns varken start eller senaste dag.
        const lassMinDatum = new Map<string, string>();
        const lassMaskinMap = new Map<string, string>();
        const lassMaskiner = new Map<string, string[]>();
        lassView.forEach(l => {
          if (!l.objekt_id) return;
          lassAgg.set(l.objekt_id, { vol: Number(l.volym_m3sub) || 0, count: Number(l.antal_lass) || 0 });
          if (l.sista_datum) lassMaxDatum.set(l.objekt_id, l.sista_datum);
          const mids = (l.maskin_ids || []).filter(Boolean) as string[];
          if (mids[0]) lassMaskinMap.set(l.objekt_id, mids[0]);
          lassMaskiner.set(l.objekt_id, mids);
        });
        // Lass-vyn läser bara Opti (fakt_lass). Appens lass (Elefanten, 810E)
        // finns i helikopter_lass — samma källa som volymen nedan. Lägg till dem
        // så skotaren och dess senaste dag syns också när den rapporterar i appen.
        // Manuella rader ger maskin men aldrig datum (de är summor, inte arbetsdagar).
        for (const r of hlLassRows) {
          if (!r.objekt_id || !r.maskin_id) continue;
          const mids = lassMaskiner.get(r.objekt_id) || [];
          if (!mids.includes(r.maskin_id)) { mids.push(r.maskin_id); lassMaskiner.set(r.objekt_id, mids); }
          if (!lassMaskinMap.has(r.objekt_id)) lassMaskinMap.set(r.objekt_id, r.maskin_id);
          if (r.kalla !== 'manuell' && r.datum) {
            const f = lassMaxDatum.get(r.objekt_id);
            if (!f || r.datum > f) lassMaxDatum.set(r.objekt_id, r.datum);
            const m = lassMinDatum.get(r.objekt_id);
            if (!m || r.datum < m) lassMinDatum.set(r.objekt_id, r.datum);
          }
        }

        // F3: ett avverkningsobjekt har "risskotning pågår" när det är kopplat
        // till ett risjobb vars skotning ännu inte är avslutad.
        const risjobbKlart = new Map<string, boolean>();
        dimObjekt.forEach(d => {
          if (d.objekt_id) risjobbKlart.set(d.objekt_id, d.skotning_avslutad != null);
        });
        const harPagaendeRis = new Set<string>();
        kopplingar.forEach(k => {
          if (!k.avverknings_objekt_id || !k.risjobb_objekt_id) return;
          if (risjobbKlart.get(k.risjobb_objekt_id) === false) harPagaendeRis.add(k.avverknings_objekt_id);
        });
        // Ris att skota: per avverkningsobjekt vilka risjobb som kopplats dit, och
        // per risjobb hur många trakter det gäller (lassen går inte att dela upp).
        const risjobbPerAvv = new Map<string, Set<string>>();
        const avvPerRisjobb = new Map<string, Set<string>>();
        kopplingar.forEach(k => {
          if (!k.avverknings_objekt_id || !k.risjobb_objekt_id) return;
          if (!risjobbPerAvv.has(k.avverknings_objekt_id)) risjobbPerAvv.set(k.avverknings_objekt_id, new Set());
          risjobbPerAvv.get(k.avverknings_objekt_id)!.add(k.risjobb_objekt_id);
          if (!avvPerRisjobb.has(k.risjobb_objekt_id)) avvPerRisjobb.set(k.risjobb_objekt_id, new Set());
          avvPerRisjobb.get(k.risjobb_objekt_id)!.add(k.avverknings_objekt_id);
        });

        const voGroups = new Map<string, any[]>();
        dimObjekt.forEach(d => {
          if (!d.objekt_id) return;
          if (exkluderade.has(d.objekt_id)) return; // central exkludera-regel
          const key = d.vo_nummer || d.objekt_id;
          const arr = voGroups.get(key) || [];
          arr.push(d);
          voGroups.set(key, arr);
        });

        const result: UppfoljningObjekt[] = [];

        voGroups.forEach((entries, key) => {
          const skordareEntries: any[] = [];
          const skotareEntries: any[] = [];
          const unknownEntries: any[] = [];
          const knownMaskinIds = new Set<string>();

          for (const e of entries) {
            if (e.maskin_id) knownMaskinIds.add(e.maskin_id);
            const maskin = maskinMap.get(e.maskin_id);
            const mType = getMachineType(maskin);
            if (mType === 'skordare') skordareEntries.push(e);
            else if (mType === 'skotare') skotareEntries.push(e);
            else unknownEntries.push(e);
          }

          // Maskiner som PRODUCERAT/SKOTAT på objektet men inte sitter på en
          // dim_objekt-rad (delade objekt): prod-vyns maskiner är skördare,
          // lass-vyns är skotare. Härleds ur vyerna, inte ur råa fakt_tid.
          const allObjIds = entries.map((e: any) => e.objekt_id);
          for (const oid of allObjIds) {
            for (const mid of (prodMaskiner.get(oid) || [])) {
              if (knownMaskinIds.has(mid)) continue;
              knownMaskinIds.add(mid);
              skordareEntries.push({ objekt_id: oid, maskin_id: mid, _synthetic: true });
            }
            for (const mid of (lassMaskiner.get(oid) || [])) {
              if (knownMaskinIds.has(mid)) continue;
              knownMaskinIds.add(mid);
              skotareEntries.push({ objekt_id: oid, maskin_id: mid, _synthetic: true });
            }
          }

          if (skordareEntries.length === 0 && skotareEntries.length === 0) {
            for (const e of unknownEntries) {
              if (prodAgg.has(e.objekt_id)) { skordareEntries.push(e); continue; }
              if (lassAgg.has(e.objekt_id)) { skotareEntries.push(e); continue; }
            }
          }
          if (skordareEntries.length === 0 && skotareEntries.length === 0 && entries.length > 0) {
            skordareEntries.push(entries[0]);
            if (entries.length > 1) skotareEntries.push(entries[1]);
          }

          const skordareEntry = skordareEntries[0] || null;
          const skotareEntry = skotareEntries[0] || null;

          const firstEntry = entries[0];
          const vo = firstEntry.vo_nummer || '';
          const namn = firstEntry.object_name || firstEntry.objektnamn || vo || key;
          const info = objektInfo.get(vo);

          const agare = firstEntry.skogsagare || firstEntry.bolag || info?.agare || '';
          const areal = info?.areal || 0;
          const volym = info?.volym || 0;
          // Typen härleds ur risskotning-flaggan + huvudtyp — aldrig gissad.
          const risFlagga = entries.some((e: any) => e.risskotning === true);
          const typ = harledTyp(risFlagga, firstEntry.huvudtyp || info?.typ);

          let skVol = 0, skStammar = 0;
          const seenSkObjIds = new Set<string>();
          for (const e of skordareEntries) {
            if (seenSkObjIds.has(e.objekt_id)) continue;
            seenSkObjIds.add(e.objekt_id);
            const p = prodAgg.get(e.objekt_id);
            if (p) { skVol += p.vol; skStammar += p.stammar; }
          }

          let stVol = 0, stCount = 0;
          const seenStObjIds = new Set<string>();
          for (const e of skotareEntries) {
            if (seenStObjIds.has(e.objekt_id)) continue;
            seenStObjIds.add(e.objekt_id);
            const l = lassAgg.get(e.objekt_id);
            if (l) { stVol += l.vol; stCount += l.count; }
          }
          // Manuellt angiven skotad volym (skotare_objekt_manuell.volym_m3, maskin_id IS NULL)
          // TRUMFAR lass-summan — skotaren registrerar inte alltid lass, och en
          // mänsklig rapport vinner över ofullständig lassdata. Gäller så snart
          // fältet är SATT (även = 0: "0 skotat, bekräftat" vinner över lass).
          // Källan följer med till UI:t så det alltid syns att den är manuell.
          const manuellRader = entries
            .map((e: any) => skotareManuellMap.get(e.objekt_id)?.volym_m3)
            .filter((v: any) => v != null)
            .map((v: any) => Number(v) || 0);
          const skotatArManuell = manuellRader.length > 0;
          const manuellVolym = skotatArManuell ? Math.max(0, ...manuellRader) : 0;
          // Manuella G15-timmar för icke-filsändande skotare (JD810E) —
          // skotare_objekt_manuell.g15_timmar, ingen fakt_tid finns. Max över
          // gruppen (skrivs likadant över syskonraderna som volymen).
          const g15ManuellRader = entries
            .map((e: any) => skotareManuellMap.get(e.objekt_id)?.g15_timmar)
            .filter((v: any) => v != null)
            .map((v: any) => Number(v) || 0);
          const skotarG15Manuell = g15ManuellRader.length > 0 ? Math.max(0, ...g15ManuellRader) : 0;

          if (stCount === 0 && skotareEntry) {
            const seenFb = new Set<string>();
            for (const e of skordareEntries) {
              if (seenFb.has(e.objekt_id)) continue;
              seenFb.add(e.objekt_id);
              const l = lassAgg.get(e.objekt_id);
              if (l) { stVol += l.vol; stCount += l.count; }
            }
          }

          // Skotad volym enligt den DELADE regeln (lib/skotat): objekt-nivå-manuell trumfar allt; annars
          // per maskin — manuell för maskin X (utförd skotning, t.ex. filfri JD810E) trumfar maskin X:s
          // lass, aldrig dubbelräkna samma maskin. Ersätter "objekt-nivå-manuell ELLER lass-total".
          const aggLassPM = new Map<string, number>();
          const seenLassObj = new Set<string>();
          const laggLass = (oid: string) => { if (seenLassObj.has(oid)) return; seenLassObj.add(oid); const mm = lassPerMaskinById.get(oid); if (mm) for (const [mid, v] of mm) aggLassPM.set(mid, (aggLassPM.get(mid) || 0) + v); };
          for (const e of skotareEntries) laggLass(e.objekt_id);
          if (aggLassPM.size === 0) for (const e of skordareEntries) laggLass(e.objekt_id);
          const aggManPM = new Map<string, SkotareManuellRad>();
          for (const e of entries) { const mm = manPerMaskinById.get(e.objekt_id); if (mm) for (const [mid, rad] of mm) aggManPM.set(mid, rad); }
          const volymSkotareEff = objektSkotat({ lassPerMaskin: aggLassPM, manuellRadPerMaskin: aggManPM, manuellObjektNiva: skotatArManuell ? manuellVolym : null }).skotat;

          const skStart = skordareEntry?.start_date || null;
          // skordning_avslutad är ett OBJEKT-fakt men kan ligga på vilken rad som
          // helst i VO-gruppen (Skälviken: på skotarens rad, ingen skördar-rad).
          // Föll skördar-raden bort tänkte statusen att skördaren körde fast
          // skördningen var klar → "Skördare + skotare kör" i stället för
          // "Skördare klar · skotare kör". Härled slutet ur hela gruppen.
          const objektSkordningSlut = entries.map((e: any) => e.skordning_avslutad).filter(Boolean).sort()[0] || null;
          const skSlut = skordareEntry?.end_date || skordareEntry?.skordning_avslutad || objektSkordningSlut || null;
          // Skotarens start: dess dim_objekt-rad, annars första lasset på gruppens objekt.
          let forstaLass: string | null = null;
          for (const e of entries) {
            const d = e.objekt_id ? lassMinDatum.get(e.objekt_id) : undefined;
            if (d && (!forstaLass || d < forstaLass)) forstaLass = d;
          }
          const stStart = skotareEntry?.start_date || forstaLass;
          // skotning_avslutad är objektets EGEN klar-signal (Färdigskotad /
          // Avsluta objekt) och kan ligga på vilken rad som helst i gruppen —
          // härled den ur HELA gruppen, symmetriskt med objektSkordningSlut.
          // end_date blandar maskiner: på Skälviken ligger SKÖRDNINGENS end_date
          // på skotarens enda rad, så end_date fick förut betyda "skotaren klar"
          // fast skotningen inte var klar. Bara skotning_avslutad.
          const objektSkotningSlut = entries.map((e: any) => e.skotning_avslutad).filter(Boolean).sort()[0] || null;
          const stSlut = objektSkotningSlut;

          // Skördning klar ≠ avslutat. Ett objekt är AVSLUTAT först när
          // SKOTNINGEN är markerad klar (skotning_avslutad). Ett skördning-
          // klart men oskotat objekt är pågående — annars sväljs oskotat-
          // våningen och objekten hamnar felaktigt bland avslutade.
          const skordningKlar = entries.some((e: any) => e.skordning_avslutad != null || e.end_date != null);
          const skotningKlar = entries.some((e: any) => e.skotning_avslutad != null);
          const allDone = skotningKlar;

          const earliestStart = [skStart, stStart].filter(Boolean).sort()[0] || null;
          const latestEnd = [skSlut, stSlut].filter(Boolean).sort().reverse()[0] || null;
          let dagar: number | null = null;
          if (earliestStart) {
            dagar = allDone && latestEnd ? daysBetween(earliestStart, latestEnd) : daysSince(earliestStart);
          }

          const skMaskinId = skordareEntry?.maskin_id || prodMaskinMap.get(skordareEntry?.objekt_id);
          const stMaskinId = skotareEntry?.maskin_id || lassMaskinMap.get(skotareEntry?.objekt_id);

          // Sista avverkningsdag = MAX över skördarens objekt_id ur prod-vyn.
          let sistaAvverkning: string | null = null;
          for (const e of skordareEntries) {
            const d = prodMaxDatum.get(e.objekt_id);
            if (d && (!sistaAvverkning || d > sistaAvverkning)) sistaAvverkning = d;
          }

          // SKOTARGRUPPERING — BARA maskinnamn, aldrig förarnamn, och ALDRIG
          // dim_objekt.maskin_id (den är SKÖRDAREN).
          //  1. Lassdata (vy_uppf_lass_per_objekt) = hård data, vinner alltid.
          //  2. Planering = tilldelad skotare, grupperar objektet redan innan
          //     första lasset: dim_objekt.tilldelad_skotare om satt, annars
          //     objekt.skotare_maskin_id (planerarens fält — det Skälviken har).
          //  3. Annars null → "Ej tilldelad". Gissa aldrig.
          let lassMaskinId: string | null = null;
          for (const e of skotareEntries) {
            const mid = lassMaskinMap.get(e.objekt_id);
            if (mid) { lassMaskinId = mid; break; }
          }
          const tilldeladId = entries.map((e: any) => e.tilldelad_skotare).find(Boolean) || info?.plSkotare || null;
          const namnFranLass = lassMaskinId ? maskinVisningsnamn(maskinMap.get(lassMaskinId)) : '';
          const namnFranTilldelning = tilldeladId ? maskinVisningsnamn(maskinMap.get(tilldeladId)) : '';
          const skotareKalla: 'lass' | 'tilldelad' | null =
            namnFranLass ? 'lass' : namnFranTilldelning ? 'tilldelad' : null;
          // Lassdatan vinner vid konflikt — men avvikelsen tigs inte ihjäl.
          const skotareAvvikelse = (lassMaskinId && tilldeladId && lassMaskinId !== tilldeladId && namnFranLass && namnFranTilldelning)
            ? { lass: namnFranLass, tilldelad: namnFranTilldelning }
            : null;

          // Senaste aktivitet: skördaren ur prod-vyns sista_datum, skotaren ur
          // lass-vyns — produktion/lass ÄR maskinens aktivitet.
          let skLastDate: string | null = null;
          for (const e of skordareEntries) {
            const d = prodMaxDatum.get(e.objekt_id);
            if (d && (!skLastDate || d > skLastDate)) skLastDate = d;
          }
          let stLastDate: string | null = null;
          for (const e of skotareEntries) {
            const d = lassMaxDatum.get(e.objekt_id);
            if (d && (!stLastDate || d > stLastDate)) stLastDate = d;
          }
          // Ingen skotarrad (appens lass på skördarens objekt): läs hela gruppen.
          if (!stLastDate && skotareEntries.length === 0) {
            for (const e of entries) {
              const d = e.objekt_id ? lassMaxDatum.get(e.objekt_id) : undefined;
              if (d && (!stLastDate || d > stLastDate)) stLastDate = d;
            }
          }

          // Alla objekt_id i VO-gruppen, per roll — så detaljvyn räknar/hämtar över
          // HELA gruppen (delat VO → flera skotare) och blir identisk med listan.
          const skordareObjektIds = Array.from(new Set(skordareEntries.map((e: any) => e.objekt_id).filter(Boolean))) as string[];
          // Riktiga lass (helikopter_lass, m³fub) på risjobben som kopplats till trakten.
          const egnaIds = new Set(entries.map((e: any) => e.objekt_id).filter(Boolean) as string[]);
          const risjobb = new Set<string>();
          egnaIds.forEach(id => risjobbPerAvv.get(id)?.forEach(r => risjobb.add(r)));
          let risSkotatM3: number | null = null;
          let risDelas = false;
          risjobb.forEach(r => {
            const lass = lassPerMaskinById.get(r);
            if (lass) {
              let summa = 0;
              lass.forEach(v => { summa += v; });
              if (summa > 0) risSkotatM3 = (risSkotatM3 || 0) + summa;
            }
            const avv = avvPerRisjobb.get(r);
            if (avv && Array.from(avv).some(a => !egnaIds.has(a))) risDelas = true;
          });
          const skotareObjektIds = Array.from(new Set(skotareEntries.map((e: any) => e.objekt_id).filter(Boolean))) as string[];

          result.push({
            vo_nummer: vo,
            namn,
            typ,
            agare,
            areal,
            volym,
            skordareModell: skordareEntry ? maskinVisningsnamn(maskinMap.get(skMaskinId)) : null,
            skordareStart: skStart,
            skordareSlut: skSlut,
            skordareObjektId: skordareEntry?.objekt_id || null,
            skordareObjektIds,
            skordareModellMaskinId: skMaskinId || null,
            volymSkordare: skVol,
            stammar: skStammar,
            skotareModell: skotareEntry ? maskinVisningsnamn(maskinMap.get(stMaskinId)) : null,
            skotareStart: stStart,
            skotareSlut: stSlut,
            skotareObjektId: skotareEntry?.objekt_id || null,
            skotareObjektIds,
            skotareModellMaskinId: stMaskinId || null,
            volymSkotare: volymSkotareEff,
            skotatArManuell,
            skotarG15Manuell,
            sistaAvverkning,
            tilldeladSkotare: namnFranLass || namnFranTilldelning || null,
            tilldeladSkotareId: namnFranLass ? lassMaskinId : namnFranTilldelning ? tilldeladId : null,
            // På plats: den nyaste av lass och hyttspår (samma dag vinner lassen).
            skotarePaTrakt: nyast(
              namnFranLass ? { namn: namnFranLass, datum: stLastDate } : null,
              sparSkotare.has(vo) ? { namn: maskinVisningsnamn(maskinMap.get(sparSkotare.get(vo)!.maskinId)), datum: sparSkotare.get(vo)!.datum } : null,
            ),
            skordarePaTrakt: nyast(
              skordareEntry && skMaskinId ? { namn: maskinVisningsnamn(maskinMap.get(skMaskinId)), datum: skLastDate } : null,
              sparSkordare.has(vo) ? { namn: maskinVisningsnamn(maskinMap.get(sparSkordare.get(vo)!.maskinId)), datum: sparSkordare.get(vo)!.datum } : null,
            ),
            skotareKalla,
            skotareAvvikelse,
            risskotningPagar: entries.some((e: any) => harPagaendeRis.has(e.objekt_id)),
            risSkotatM3,
            risDelas,
            antalLass: stCount,
            dieselTotal: 0, // visas inte på förstasidan; detaljvyn hämtar sitt eget
            dagar,
            status: allDone ? 'avslutat' : 'pagaende',
            skordningAvslutad: skordningKlar,
            skotningAvslutad: skotningKlar,
            egenSkotning: entries.some((e: any) => e.egen_skotning === true),
            grotSkotning: entries.some((e: any) => e.risskotning === true),
            grotAnpassad: entries.some((e: any) => e.grot_anpassad === true),
            grotHamtad: entries.map((e: any) => e.grot_hamtad).find(Boolean) || null,
            externSkotning: entries.some((e: any) => {
              try { return e.ovrigt_info && JSON.parse(e.ovrigt_info).extern_skotning === true; } catch { return false; }
            }),
            externForetag: (() => {
              for (const e of entries) {
                try { const p = e.ovrigt_info && JSON.parse(e.ovrigt_info); if (p?.extern_skotning) return p.extern_foretag || ''; } catch {}
              }
              return '';
            })(),
            externPrisTyp: (() => {
              for (const e of entries) {
                try { const p = e.ovrigt_info && JSON.parse(e.ovrigt_info); if (p?.extern_skotning) return p.extern_pris_typ || 'm3'; } catch {}
              }
              return 'm3' as const;
            })(),
            externPris: (() => {
              for (const e of entries) {
                try { const p = e.ovrigt_info && JSON.parse(e.ovrigt_info); if (p?.extern_skotning) return p.extern_pris || 0; } catch {}
              }
              return 0;
            })(),
            externAntal: (() => {
              for (const e of entries) {
                try { const p = e.ovrigt_info && JSON.parse(e.ovrigt_info); if (p?.extern_skotning) return p.extern_antal || 0; } catch {}
              }
              return 0;
            })(),
            skordareLastDate: skLastDate,
            skotareLastDate: stLastDate,
          });
        });

        result.sort((a, b) => a.namn.localeCompare(b.namn, 'sv'));

        // Vem är var: varje skotares senaste arbetsdag och trakt (lib/vemArVar).
        const klara = new Set<string>(dimObjekt.filter(d => d.skotning_avslutad).map(d => d.objekt_id));
        const namnPerObjekt = new Map<string, string>();
        dimObjekt.forEach(d => { if (d.objekt_id && d.object_name) namnPerObjekt.set(d.objekt_id, d.object_name); });

        // Hyttspårets trakter i samma nyckel som lassen: dim-objektet med samma
        // id som VO-numret (Vida-trakter), annars en egen nyckel för trakten.
        const dimIds = new Set<string>(dimObjekt.map(d => d.objekt_id));
        const objektPaVo = new Map<string, any>();
        objektTbl.forEach((o: any) => { if (o.vo_nummer) objektPaVo.set(o.vo_nummer, o); });
        const sparRader = sparSomRader(sparPaVo, 'skotare').map(r => {
          if (dimIds.has(r.objekt_id!)) return r;
          const id = `vo:${r.objekt_id}`;
          const o = objektPaVo.get(r.objekt_id!);
          if (o?.namn) namnPerObjekt.set(id, o.namn);
          if (o?.status === 'avslutat') klara.add(id);
          return { ...r, objekt_id: id };
        });

        if (cancelled) return;
        setAktivitet({ skotare: skotareSenast([...hlLassRows, ...sparRader], klara), objektNamn: namnPerObjekt });
        setObjekt(result);
        setLoading(false);
      } catch (e) {
        if (cancelled) return;
        setError(e instanceof Error ? e : new Error(String(e)));
        setObjekt([]);
        setLoading(false);
      }
    })();

    return () => { cancelled = true; };
  }, [forsok]);

  return { objekt, aktivitet, loading, error, forsokIgen: () => setForsok(f => f + 1) };
}
