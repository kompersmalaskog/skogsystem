// Larmet (säker hemkomst): producenten och pushens text. Körs av /api/notis/flush var 5:e minut.
//
//  hemkomst_larm — ett pass har passerat Hem senast + LARM_EFTER_MIN utan "Jag är hemma" → en push till ALLA aktiva admin och
//                  alla i hemkomst_mottagare (utom föraren själv). En gång per pass (larm_tid + dedup på passets id).
//  hemkomst_hemma — föraren svarar EFTER larmet (Jag är hemma, eller +1 timme) → samma mottagare får "larmet är över".
//
// Köas med skickas_at = 'infinity' (samma knep som am_lagat: den gamla flushen tar aldrig okända typer) och byggs FÄRSKT vid utskick:
// har föraren hunnit trycka hemma innan larmet skickas, skickas det inte.
// SÄKERHETSLARM: medarbetarens växel "push avstängd" gäller INTE de här typerna (se skippOrsak i flush-rutten).

import type { SupabaseClient } from '@supabase/supabase-js';
import { LARM_EFTER_MIN, hemmaText, larmText, type Pass } from './regler';

export const HEMKOMST_LARM = 'hemkomst_larm';
export const HEMKOMST_HEMMA = 'hemkomst_hemma';
export const HEMKOMST_TYPER = [HEMKOMST_LARM, HEMKOMST_HEMMA] as const;
export const arHemkomstNotis = (typ: unknown): boolean => typ === HEMKOMST_LARM || typ === HEMKOMST_HEMMA;

/** Ett larm som inte gått ut på 12 timmar är inte längre till hjälp (passet har hanterats på annat sätt). */
export const HEMKOMST_MAX_ALDER_MS = 12 * 60 * 60 * 1000;

const PASS_KOLUMNER = 'id, medarbetare_id, startad_tid, hem_senast, avslutad_tid, larm_tid, senaste_lat, senaste_lng, senaste_pos_tid, senast_hord_tid, kalla, kontroll_orsak, kontroll_start, kontroll_senast, larm_orsak';

/** Admin (aktiva) + de extra mottagarna, utan föraren själv. */
export async function larmMottagare(sb: SupabaseClient, forare: string): Promise<{ ids: string[]; fel?: string }> {
  const [adm, extra] = await Promise.all([
    sb.from('medarbetare').select('id, aktiv').eq('roll', 'admin'),
    sb.from('hemkomst_mottagare').select('medarbetare_id, medarbetare:medarbetare_id(aktiv)'),
  ]);
  if (adm.error) return { ids: [], fel: `medarbetare: ${adm.error.message}` };
  if (extra.error) return { ids: [], fel: `hemkomst_mottagare: ${extra.error.message}` };
  const ids = new Set<string>();
  for (const m of (adm.data ?? []) as { id: string; aktiv: boolean | null }[]) if (m.aktiv !== false) ids.add(m.id);
  for (const m of (extra.data ?? []) as any[]) {
    const med = Array.isArray(m.medarbetare) ? m.medarbetare[0] : m.medarbetare;
    if (med?.aktiv !== false) ids.add(m.medarbetare_id);
  }
  ids.delete(forare);
  return { ids: Array.from(ids) };
}

export type KoRapport = { ok: boolean; larmade: number; koade: number; fel?: string };

/** Producenten: pass som ska larma → larm_tid sätts (bara om den var tom: två cron-körningar larmar aldrig dubbelt) → en rad per mottagare. */
export async function koaHemkomstLarm(sb: SupabaseClient, nu: Date = new Date()): Promise<KoRapport> {
  const grans = new Date(nu.getTime() - LARM_EFTER_MIN * 60_000).toISOString();
  // Två frister: Hem senast + LARM_EFTER_MIN, och svaret på "Allt bra?" (kontroll_senast). Den som passerat först larmar.
  // Klockan tyst (vaktens frist) först: den texten säger mer än "inte hemma" när båda passerat.
  const tyst = await sb.from('hemkomst_pass').update({ larm_tid: nu.toISOString(), larm_orsak: 'tyst' })
    .is('avslutad_tid', null).is('larm_tid', null).lte('kontroll_senast', nu.toISOString())
    .select('id, medarbetare_id');
  if (tyst.error) return { ok: false, larmade: 0, koade: 0, fel: `hemkomst_pass: ${tyst.error.message}` };
  const p = await sb.from('hemkomst_pass').update({ larm_tid: nu.toISOString(), larm_orsak: 'hem' })
    .is('avslutad_tid', null).is('larm_tid', null).lte('hem_senast', grans)
    .select('id, medarbetare_id');
  if (p.error) return { ok: false, larmade: 0, koade: 0, fel: `hemkomst_pass: ${p.error.message}` };
  const pass = [...(tyst.data ?? []), ...(p.data ?? [])] as { id: string; medarbetare_id: string }[];
  if (pass.length === 0) return { ok: true, larmade: 0, koade: 0 };

  let koade = 0;
  const fel: string[] = [];
  for (const x of pass) {
    const k = await koaTillMottagare(sb, x, HEMKOMST_LARM);
    koade += k.koade;
    if (k.fel) fel.push(k.fel);
  }
  return fel.length ? { ok: false, larmade: pass.length, koade, fel: fel.join('; ') } : { ok: true, larmade: pass.length, koade };
}

/** Köar typen för ett pass till alla mottagare. Används av producenten och av "Jag är hemma" efter ett larm. */
export async function koaTillMottagare(sb: SupabaseClient, pass: { id: string; medarbetare_id: string }, typ: string, svarTid?: string): Promise<{ koade: number; fel?: string }> {
  const m = await larmMottagare(sb, pass.medarbetare_id);
  if (m.fel) return { koade: 0, fel: m.fel };
  if (m.ids.length === 0) return { koade: 0, fel: 'Ingen mottagare för larmet (ingen aktiv admin)' };
  const rader = m.ids.map(id => ({
    mottagare_id: id, typ, payload: { pass_id: pass.id }, skickas_at: 'infinity', dedup_nyckel: svarTid ? `${typ}:${pass.id}:${svarTid}` : `${typ}:${pass.id}`,
  }));
  const ins = await sb.from('notis_kö').upsert(rader, { onConflict: 'typ,mottagare_id,dedup_nyckel', ignoreDuplicates: true }).select('id');
  if (ins.error) return { koade: 0, fel: `notis_kö: ${ins.error.message}` };
  return { koade: (ins.data ?? []).length };
}

export type HamtaPass = (id: string) => Promise<{ pass: (Pass & { namn: string | null }) | null; fel?: string }>;

export function lasPass(sb: SupabaseClient): HamtaPass {
  return async (id: string) => {
    const r = await sb.from('hemkomst_pass').select(`${PASS_KOLUMNER}, medarbetare:medarbetare_id(namn)`).eq('id', id).maybeSingle();
    if (r.error) return { pass: null, fel: r.error.message };
    if (!r.data) return { pass: null };
    const med = Array.isArray((r.data as any).medarbetare) ? (r.data as any).medarbetare[0] : (r.data as any).medarbetare;
    return { pass: { ...(r.data as any), namn: med?.namn ?? null } };
  };
}

export type HemkomstUtfall =
  | { typ: 'skicka'; meddelande: { title: string; body: string; url: string; tag: string } }
  | { typ: 'hoppa_over'; orsak: string }
  | { typ: 'uppskjut' };

export async function byggHemkomstNotis(
  n: { typ: string; payload?: Record<string, unknown> | null; skapad_at?: string | null },
  hamta: HamtaPass,
  nu: number = Date.now(),
): Promise<HemkomstUtfall> {
  const id = n.payload?.pass_id;
  if (typeof id !== 'string' || !id) return { typ: 'hoppa_over', orsak: 'Ej skickad — notisen saknar pass' };
  const koad = n.skapad_at ? Date.parse(n.skapad_at) : NaN;
  if (Number.isFinite(koad) && nu - koad > HEMKOMST_MAX_ALDER_MS) return { typ: 'hoppa_over', orsak: 'Ej skickad — för gammal (köad för mer än 12 timmar sedan)' };

  const { pass, fel } = await hamta(id);
  if (fel) return { typ: 'uppskjut' };
  if (!pass) return { typ: 'hoppa_over', orsak: 'Ej skickad — passet finns inte längre' };
  const url = `/hemkomst?pass=${pass.id}`;

  if (n.typ === HEMKOMST_LARM) {
    if (pass.avslutad_tid) return { typ: 'hoppa_over', orsak: 'Ej skickad — föraren tryckte Jag är hemma innan larmet gick ut' };
    return { typ: 'skicka', meddelande: { ...larmText(pass, pass.namn), url, tag: `hemkomst-${pass.id}` } };
  }
  // Samma tag som larmet: på telefonen ersätter "är hemma" larmet i stället för att ligga bredvid.
  return { typ: 'skicka', meddelande: { ...hemmaText(pass, pass.namn), url, tag: `hemkomst-${pass.id}` } };
}
