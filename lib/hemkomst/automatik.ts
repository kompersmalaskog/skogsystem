// Automatiken (säker hemkomst, Martin 2026-12-08: "det måste vara automatiskt allt"). Körs av /api/notis/flush var 5:e minut, FÖRE larmet.
//
// För varje förare som har en kopplad klocka eller iPhone, en maskin (medarbetare.maskin_id) och en hembas (hem_lat/hem_lng):
//   maskinens sista hyttspårspunkt i dag (RPC hemkomst_maskinsignal) → regler.automatik → starta pass / flytta Hem senast framåt.
// Bara den som kopplat en enhet får automatiska pass — annars larmar vi om folk som aldrig vet om att de har ett pass.
// Reglerna (när, hur långt fram) står i lib/hemkomst/regler.ts; här är bara läsning och skrivning.

import type { SupabaseClient } from '@supabase/supabase-js';
import { automatik, giltigPosition } from './regler';

export type AutomatikRapport = { ok: boolean; startade: number; flyttade: number; fel?: string };

const svenskDag = (d: Date): string => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm' }).format(d);

export async function hemkomstAutomatik(sb: SupabaseClient, nu: Date = new Date()): Promise<AutomatikRapport> {
  const enh = await sb.from('hemkomst_klocka').select('medarbetare_id').is('borttagen_tid', null);
  if (enh.error) return { ok: false, startade: 0, flyttade: 0, fel: `hemkomst_klocka: ${enh.error.message}` };
  const ids = Array.from(new Set(((enh.data ?? []) as { medarbetare_id: string }[]).map(x => x.medarbetare_id)));
  if (ids.length === 0) return { ok: true, startade: 0, flyttade: 0 };

  const med = await sb.from('medarbetare').select('id, aktiv, maskin_id, hem_lat, hem_lng').in('id', ids);
  if (med.error) return { ok: false, startade: 0, flyttade: 0, fel: `medarbetare: ${med.error.message}` };
  const forare = ((med.data ?? []) as any[]).flatMap(m => {
    const hem = giltigPosition(Number(m.hem_lat), Number(m.hem_lng));
    return m.aktiv !== false && m.maskin_id && hem ? [{ id: m.id as string, maskin: m.maskin_id as string, hem }] : [];
  });
  if (forare.length === 0) return { ok: true, startade: 0, flyttade: 0 };

  const idag = svenskDag(nu);
  const [sig, pass] = await Promise.all([
    sb.rpc('hemkomst_maskinsignal', { p_maskin_ids: Array.from(new Set(forare.map(f => f.maskin))), p_datum: idag }),
    // Öppna pass + dagens avslutade (ett avslutat pass i dag hindrar att en gammal signal startar ett nytt).
    sb.from('hemkomst_pass').select('id, medarbetare_id, hem_senast, larm_tid, kalla, avslutad_tid')
      .in('medarbetare_id', forare.map(f => f.id)).or(`avslutad_tid.is.null,avslutad_tid.gte.${new Date(nu.getTime() - 24 * 3600_000).toISOString()}`),
  ]);
  if (sig.error) return { ok: false, startade: 0, flyttade: 0, fel: `hemkomst_maskinsignal: ${sig.error.message}` };
  if (pass.error) return { ok: false, startade: 0, flyttade: 0, fel: `hemkomst_pass: ${pass.error.message}` };

  const signaler = new Map(((sig.data ?? []) as any[]).map(s => [s.maskin_id as string, s]));
  const passRader = (pass.data ?? []) as any[];
  let startade = 0, flyttade = 0;
  const fel: string[] = [];

  for (const f of forare) {
    const s = signaler.get(f.maskin);
    if (!s) continue;
    const mina = passRader.filter(p => p.medarbetare_id === f.id);
    const oppet = mina.find(p => !p.avslutad_tid) ?? null;
    const senastAvslutad = mina.filter(p => p.avslutad_tid).map(p => p.avslutad_tid as string).sort().pop() ?? null;
    const a = automatik(oppet, senastAvslutad, { tid: s.tid, lat: s.lat, lng: s.lng }, f.hem, nu.getTime());
    const maskin = { maskin_id: f.maskin, senaste_maskin_tid: s.tid, ...(giltigPosition(s.lat, s.lng) ? { maskin_lat: s.lat, maskin_lng: s.lng } : {}) };

    if (a.typ === 'starta') {
      const r = await sb.from('hemkomst_pass').insert({ medarbetare_id: f.id, kalla: 'maskin', startad_tid: s.tid, hem_senast: a.hem_senast, ...maskin });
      // 23505 = ett pass startades samtidigt (klockan eller en annan körning) — inget fel.
      if (r.error && r.error.code !== '23505') fel.push(`starta ${f.id}: ${r.error.message}`);
      else if (!r.error) startade++;
    } else if (oppet) {
      // Maskinens position följer alltid med (iPhone-appens zon runt maskinen), också när Hem senast inte flyttas.
      const andring = a.typ === 'flytta' ? { ...maskin, hem_senast: a.hem_senast } : maskin;
      const r = await sb.from('hemkomst_pass').update(andring).eq('id', oppet.id).is('avslutad_tid', null);
      if (r.error) fel.push(`flytta ${oppet.id}: ${r.error.message}`);
      else if (a.typ === 'flytta') flyttade++;
    }
  }
  return fel.length ? { ok: false, startade, flyttade, fel: fel.join('; ') } : { ok: true, startade, flyttade };
}
