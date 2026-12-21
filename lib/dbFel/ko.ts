// Producenten för pushen "Databasen svarar fel" (typ db_fel). Körs av /api/notis/flush (var 5:e minut). Läser
// db_fel de senaste DB_FEL_PUSH_TIMMAR timmarna; ett fel med minst DB_FEL_PUSH_MIN rader ger EN push per admin och
// dag (dedup-nyckeln). Ett fel här stoppar aldrig resten av kön.
import type { SupabaseClient } from '@supabase/supabase-js'
import { sthlmDelar } from '@/lib/sthlmTid'
import { DB_FEL, DB_FEL_PUSH_TIMMAR, dbFelGor, dbFelPush, dbFelText } from './regel'

export async function koaDbFel(sb: SupabaseClient, nu: Date = new Date()): Promise<{ ok: boolean; koade: number; fel?: string }> {
  const fran = new Date(nu.getTime() - DB_FEL_PUSH_TIMMAR * 3600 * 1000).toISOString()
  const r = await sb.from('db_fel').select('tabell, status, kod, meddelande, skapad_at').gte('skapad_at', fran).limit(2000)
  if (r.error) {
    // Tabellen finns inte än (migrationen inte körd) → inget att göra.
    if (r.error.code === '42P01' || r.error.code === 'PGRST205') return { ok: true, koade: 0 }
    return { ok: false, koade: 0, fel: `db_fel: ${r.error.message}` }
  }
  const datum = sthlmDelar(nu)?.datum ?? nu.toISOString().slice(0, 10)
  const grupper = dbFelPush((r.data ?? []) as never, datum)
  if (grupper.length === 0) return { ok: true, koade: 0 }
  const m = await sb.from('medarbetare').select('id, aktiv').eq('roll', 'admin')
  if (m.error) return { ok: false, koade: 0, fel: `medarbetare: ${m.error.message}` }
  const admin = ((m.data ?? []) as { id: string; aktiv: boolean | null }[]).filter(x => x.aktiv !== false)
  const rader = grupper.flatMap(g => admin.map(a => ({
    mottagare_id: a.id, typ: DB_FEL, skickas_at: 'infinity', dedup_nyckel: g.nyckel,
    payload: { tabell: g.tabell, text: `${dbFelText(g)} senaste timmarna. ${dbFelGor(g)}` },
  })))
  if (rader.length === 0) return { ok: true, koade: 0 }
  const ins = await sb.from('notis_kö').upsert(rader, { onConflict: 'typ,mottagare_id,dedup_nyckel', ignoreDuplicates: true }).select('id')
  if (ins.error) return { ok: false, koade: 0, fel: `notis_kö: ${ins.error.message}` }
  return { ok: true, koade: (ins.data ?? []).length }
}
