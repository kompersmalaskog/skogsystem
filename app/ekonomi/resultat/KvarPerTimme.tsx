'use client';

// Kvar per körd timme — "var tjänar vi pengar?" i Resultat (Martin
// 2026-12-11). EN siffra per maskin: kronor kvar per G15-timme efter
// maskinens egna kostnader och värdeminskning, på ALLA dagar maskinen körde i
// perioden. Bäst först. Ett tryck fäller upp en timme i maskinen rad för rad
// och skälet till att den ligger under typens bästa. All räkning i
// lib/ekonomi/kvarPerTimme.ts — här hämtas data och ritas.
//
// Hämtningen får aldrig fälla Resultat: ett fel ger en rad som säger det.

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { g15Sek } from '@/lib/g15';
import { fetchAllRows } from '@/lib/ekonomi/period';
import { hamtaKordIn } from '@/lib/ekonomi/kordIn';
import { SektionsTitel, Lista, ListRad, EnhetsFot } from '../delade/mall';
import {
  byggKvarPerTimme, beraknaSatser, dieselKrPerLiter, lonPerForartimmeGemensam,
  type KvarIn, type KvarRad, type Del, type ManadEkonomi, type KvarResultat,
} from '@/lib/ekonomi/kvarPerTimme';
import type { MaskinVardeminskning } from '@/lib/ekonomi/vardeminskning';
import { FARG, TYP, TNUM, VIKT, AVSTAND } from '@/lib/design/tokens';

export type ArsMaskin = {
  maskin_id: string;
  maskin_namn: string;
  maskin_typ: string | null;
  per_manad?: Record<string, ManadEkonomi>;
  vardeminskning_grund?: MaskinVardeminskning;
};

const kr = (n: number) => `${n < 0 ? '−' : ''}${Math.abs(Math.round(n)).toLocaleString('sv-SE')} kr`;
const tim = (h: number) => `${Math.round(h).toLocaleString('sv-SE')} h`;

const KOSTNADER: [Exclude<Del, 'intakt'>, string, string][] = [
  ['lon', 'Förarlön', 'förarens timmar × snittlön per förartimme ur Fortnox'],
  ['diesel', 'Diesel', 'maskinens liter × dieselpriset ur Fortnox'],
  ['drift', 'Reparationer och service', 'maskinens snitt per timme ur Fortnox'],
  ['vardeminskning', 'Värdeminskning', 'kalkyl'],
];

type Underlag = { rader: KvarResultat; diesel: number | null };

async function hamtaUnderlag(maskiner: ArsMaskin[], start: string, end: string, ar: number): Promise<Underlag> {
  const [kordIn, tidRader, dagRader] = await Promise.all([
    hamtaKordIn(start, end),
    fetchAllRows((from, to) =>
      supabase.from('fakt_tid')
        .select('datum, maskin_id, processing_sek, terrain_sek, other_work_sek, bransle_liter')
        .gte('datum', `${ar}-01-01`).lte('datum', `${ar}-12-31`)
        .order('id').range(from, to)),
    fetchAllRows((from, to) =>
      supabase.from('arbetsdag')
        .select('id, datum, maskin_id, arbetad_min')
        .gte('datum', `${ar - 1}-12-01`).lte('datum', `${ar}-12-31`)
        .not('maskin_id', 'is', null)
        .order('id').range(from, to)),
  ]);

  type Summa = { g15: Record<string, number>; liter: Record<string, number>; forartim: Record<string, number>; period: { g15: number; liter: number; forartim: number } };
  const per: Record<string, Summa> = {};
  const s = (id: string) => (per[id] ||= { g15: {}, liter: {}, forartim: {}, period: { g15: 0, liter: 0, forartim: 0 } });
  for (const r of tidRader) {
    const ym = String(r.datum).slice(0, 7);
    const h = g15Sek(r.processing_sek, r.terrain_sek, r.other_work_sek) / 3600;
    const l = Number(r.bransle_liter) || 0;
    const m = s(r.maskin_id);
    m.g15[ym] = (m.g15[ym] || 0) + h;
    m.liter[ym] = (m.liter[ym] || 0) + l;
    if (r.datum >= start && r.datum <= end) { m.period.g15 += h; m.period.liter += l; }
  }
  for (const r of dagRader) {
    const ym = String(r.datum).slice(0, 7);
    const t = (Number(r.arbetad_min) || 0) / 60;
    const m = s(r.maskin_id);
    m.forartim[ym] = (m.forartim[ym] || 0) + t;
    if (r.datum >= start && r.datum <= end) m.period.forartim += t;
  }

  const intakt: Record<string, number> = {};
  for (const m of kordIn.maskiner) intakt[m.maskin_id] = m.intakt;

  const diesel = dieselKrPerLiter(maskiner.map(m => ({ perManad: m.per_manad || {}, literPerManad: per[m.maskin_id]?.liter || {} })));
  const lonSats = lonPerForartimmeGemensam(
    maskiner.map(m => Object.fromEntries(Object.entries(m.per_manad || {}).map(([ym, e]) => [ym, e.kostnader.loner]))),
    Object.values(per).map(u => u.forartim),
  );
  const ar_ = maskiner.map((m): KvarIn => {
    const u = per[m.maskin_id];
    return {
      maskin_id: m.maskin_id,
      namn: m.maskin_namn,
      typ: m.maskin_typ,
      intakt: intakt[m.maskin_id] || 0,
      g15: u?.period.g15 || 0,
      liter: u?.period.liter || 0,
      forartimmar: u?.period.forartim || 0,
      satser: { ...beraknaSatser(m.per_manad || {}, u?.g15 || {}, u?.forartim || {}), lonPerForartimme: lonSats },
      vardeminskning: m.vardeminskning_grund || {},
    };
  });
  return { rader: byggKvarPerTimme(ar_, diesel, ar), diesel };
}

function Uppdelning({ r, diesel }: { r: KvarRad; diesel: number | null }) {
  const p = r.perTimme!;
  const rad = (namn: React.ReactNode, varde: string, fet = false) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: AVSTAND.m, ...TYP.text, color: FARG.text }}>
      <span style={{ fontWeight: fet ? VIKT.halvfet : undefined }}>{namn}</span>
      <span style={{ ...TNUM, fontWeight: fet ? VIKT.fet : undefined }}>{varde}</span>
    </div>
  );
  const under = (t: string, orange = false) => <div style={{ ...TYP.meta, color: orange ? FARG.orange : FARG.text2 }}>{t}</div>;
  return (
    <>
      <div>{rad('Intäkt', kr(p.intakt))}{under('appens prislista, de dagar maskinen körde')}</div>
      {KOSTNADER.map(([k, namn, kalla]) => {
        const saknas = r.saknas.includes(k);
        const vmText = r.utanVardeminskning === 'sald' ? 'såld, räknas inte' : r.utanVardeminskning === 'saknas' ? 'saknar kr per timme' : kalla;
        const text = saknas ? 'saknas, inget bokfört att räkna från'
          : k === 'vardeminskning' ? vmText
          : k === 'diesel' && diesel != null ? `${kalla} (${diesel.toFixed(2).replace('.', ',')} kr/l)`
          : kalla;
        return (
          <div key={k}>
            {rad(namn, saknas ? '–' : kr(-p[k]))}
            {under(text, saknas || k === 'vardeminskning')}
          </div>
        );
      })}
      {rad('Kvar', kr(r.kvar!), true)}
      {r.skal && <div style={{ ...TYP.meta, color: FARG.text2, marginTop: AVSTAND.xs }}>{r.skal}</div>}
    </>
  );
}

export default function KvarPerTimme({ maskiner, start, end, ar }: { maskiner: ArsMaskin[]; start: string; end: string; ar: number }) {
  const [oppen, setOppen] = useState<string | null>(null);
  const [data, setData] = useState<Underlag | null>(null);
  const [fel, setFel] = useState<string | null>(null);

  const nyckel = `${start}|${end}|${maskiner.map(m => m.maskin_id).join(',')}`;
  useEffect(() => {
    let aktuell = true;
    setData(null); setFel(null);
    hamtaUnderlag(maskiner, start, end, ar)
      .then(d => { if (aktuell) setData(d); })
      .catch(e => { if (aktuell) setFel(e?.message || String(e)); });
    return () => { aktuell = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nyckel, ar]);

  if (maskiner.length === 0) return null;

  return (
    <section aria-label="Kvar per körd timme">
      <SektionsTitel>Kvar per körd timme</SektionsTitel>
      <Lista>
        {fel && <ListRad rubrik="Kunde inte räknas" detalj={fel} sista />}
        {!fel && !data && <ListRad rubrik="Räknar maskinernas timmar …" sista />}
        {data?.rader.snitt && (
          <ListRad
            rubrik="Alla maskiner"
            detalj={`${tim(data.rader.snitt.timmar)} · före gemensamma kostnader`}
            tal={kr(data.rader.snitt.kvar)}
            enhet="/h"
            talFarg={data.rader.snitt.kvar < 0 ? FARG.rod : FARG.text}
          />
        )}
        {data?.rader.rader.map((r, i) => {
          const sista = i === data.rader.rader.length - 1;
          if (r.status !== 'ok') {
            return (
              <ListRad
                key={r.maskin_id}
                rubrik={r.namn}
                detalj={r.status === 'inga_timmar'
                  ? 'Inga körda timmar i appen — kan inte räknas'
                  : `${tim(r.timmar)} körda, men ingen intäkt i appen — saknar pris eller lass`}
                tal="–"
                talFarg={FARG.text3}
                sista={sista}
              />
            );
          }
          return (
            <ListRad
              key={r.maskin_id}
              rubrik={r.namn}
              detalj={tim(r.timmar)}
              tal={kr(r.kvar!)}
              enhet="/h"
              talFarg={r.kvar! < 0 ? FARG.rod : FARG.text}
              chevron
              oppen={oppen === r.maskin_id}
              onClick={() => setOppen(oppen === r.maskin_id ? null : r.maskin_id)}
              sista={sista}
            >
              <Uppdelning r={r} diesel={data.diesel} />
            </ListRad>
          );
        })}
      </Lista>
      <EnhetsFot>
        Alla dagar maskinen körde i perioden. Intäkten ur appens prislista, kostnaderna ur Fortnox. Gemensamma kostnader (ledning, kontor, försäkring) ingår inte.
      </EnhetsFot>
    </section>
  );
}
