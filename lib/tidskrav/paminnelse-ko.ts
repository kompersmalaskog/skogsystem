// Producenten för påminnelserna om markägarens tidskrav: läser kraven (lib/tidskrav/data) och trakterna, räknar vilka steg som gäller
// idag (./paminnelse) och lägger en rad per mottagare i notis_kö. /api/notis/flush (var 5:e minut) bygger texten och skickar.
// Samma mönster som GROT-påminnelserna (lib/grotvy/paminnelse-ko).
//
// MOTTAGARE: alla aktiva admin (Martin 2026-12-03: "påminnelsen ska gå till admin så dom kan planera in avverkningarna").
// LARM SKA LARMA: oläsbara krav eller trakter, ingen mottagare eller ett skrivfel ger ok:false (500 i cron-loggen), aldrig ett tyst
// "inget att göra". Dedup: unikt index (typ, mottagare_id, dedup_nyckel) + on conflict do nothing — samma steg för samma krav och
// datum köas aldrig två gånger, hur många gånger rutten än körs. `dry` räknar allt men skriver inget.

import { lasTidskrav } from './data';
import { tidskravPaminnelser, tidskravPayload, TIDSKRAV_NOTIS_TYP } from './paminnelse';
import type { TidskravTrakt } from './tidskrav';

export interface TidskravKoRapport {
  ok: boolean;
  dry: boolean;
  idag: string;
  krav: number;
  mottagare: { id: string; namn: string }[];
  kandidater: { nyckel: string; namn: string; mening: string; steg: string; dagarKvar: number }[];
  koade: string[];
  redanKoade: string[];
  fel?: string;
}

export async function koaTidskravPaminnelser(sb: any, opt: { idag: string; dry: boolean; nu?: Date }): Promise<TidskravKoRapport> {
  const rapport: TidskravKoRapport = { ok: true, dry: opt.dry, idag: opt.idag, krav: 0, mottagare: [], kandidater: [], koade: [], redanKoade: [] };
  try {
    const las = await lasTidskrav(sb);
    if (las.typ !== 'ok') return { ...rapport, ok: false, fel: las.typ === 'saknas' ? 'Tabellen markagare_tidskrav saknas — migrationen är inte körd.' : 'Kunde inte läsa markägarnas krav.' };
    const krav = las.krav;
    rapport.krav = krav.length;

    const ids = [...new Set(krav.map((k) => k.objekt_id).filter((x): x is string => !!x))];
    const trakter = new Map<string, TidskravTrakt & { namn: string | null }>();
    for (let i = 0; i < ids.length; i += 200) {
      const r = await sb.from('objekt').select('id, namn, status, fas, typ, grot_status, ar, manad').in('id', ids.slice(i, i + 200));
      if (r.error) return { ...rapport, ok: false, fel: `Kunde inte läsa trakterna: ${r.error.message}` };
      for (const o of r.data ?? []) trakter.set(o.id, o);
    }
    // Ett kopplat krav vars trakt inte gick att hitta behandlas som okopplat (påminns på datumen) — aldrig tyst bortfiltrerat.
    const kandidater = tidskravPaminnelser(krav, (id) => trakter.get(id) ?? null, opt.idag);
    rapport.kandidater = kandidater.map((p) => ({ nyckel: p.nyckel, namn: p.namn, mening: p.mening, steg: String(p.steg), dagarKvar: p.dagarKvar }));

    const med = await sb.from('medarbetare').select('id, namn, roll, aktiv').eq('roll', 'admin');
    if (med.error) return { ...rapport, ok: false, fel: `Kunde inte läsa mottagarna: ${med.error.message}` };
    const mottagare = ((med.data ?? []) as { id: string; namn: string; aktiv: boolean | null }[]).filter((m) => m.aktiv !== false);
    rapport.mottagare = mottagare.map((m) => ({ id: m.id, namn: m.namn }));
    if (!mottagare.length) return { ...rapport, ok: false, fel: 'Hittar ingen aktiv admin att skicka påminnelserna till.' };

    if (!kandidater.length) return rapport; // inget idag — ett sant, tomt svar
    const nycklar = kandidater.map((p) => p.nyckel);
    if (opt.dry) {
      const finns = await sb.from('notis_kö').select('dedup_nyckel').eq('typ', TIDSKRAV_NOTIS_TYP).in('dedup_nyckel', nycklar);
      if (!finns.error) rapport.redanKoade = [...new Set(((finns.data ?? []) as { dedup_nyckel: string }[]).map((r) => r.dedup_nyckel))];
      return rapport;
    }
    const skickasAt = (opt.nu ?? new Date()).toISOString();
    const rader = kandidater.flatMap((p) => mottagare.map((m) => ({ mottagare_id: m.id, typ: TIDSKRAV_NOTIS_TYP, payload: tidskravPayload(p), skickas_at: skickasAt, dedup_nyckel: p.nyckel })));
    const ins = await sb.from('notis_kö').upsert(rader, { onConflict: 'typ,mottagare_id,dedup_nyckel', ignoreDuplicates: true }).select('dedup_nyckel');
    if (ins.error) return { ...rapport, ok: false, fel: `Kunde inte köa påminnelserna: ${ins.error.message}` };
    const koade = new Set(((ins.data ?? []) as { dedup_nyckel: string }[]).map((r) => r.dedup_nyckel));
    rapport.koade = [...koade];
    rapport.redanKoade = nycklar.filter((n) => !koade.has(n));
    return rapport;
  } catch (e: any) {
    return { ...rapport, ok: false, fel: e?.message || String(e) };
  }
}
