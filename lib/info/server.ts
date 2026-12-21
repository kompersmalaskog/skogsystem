// Info — läsning, skrivning och notisen. ENDAST på servern (service-nyckeln via adminSupabase): varje route som
// anropar härifrån börjar med kravRoll(ADMIN_ROLLER). Mottagare, avsändare och tid avgörs här — aldrig av klienten.
import webpush from 'web-push'
import type { SupabaseClient } from '@supabase/supabase-js'
import { VAPID_PUBLIC_KEY, VAPID_SUBJECT, vapidPrivatNyckel } from '@/lib/push/vapid'
import { sparaNotiser } from '@/lib/notiser/inkorg'
import { notisText, type InfoRad, type InfoTyp, type Person } from './vy'

export const MAX_TEXT = 500

/** Förnamnet ur "Joacim Ringberg". */
export function fornamn(namn: string | null | undefined): string {
  return (namn ?? '').trim().split(/\s+/)[0] || 'Okänd'
}

export async function lasPersoner(sb: SupabaseClient): Promise<Person[]> {
  const { data, error } = await sb.from('medarbetare').select('id, namn').eq('roll', 'admin').order('namn')
  if (error) throw new Error(error.message)
  return (data ?? []).map((m: { id: string; namn: string | null }) => ({ id: m.id, namn: fornamn(m.namn) }))
}

/** 'YYYY-MM-DD' minus n dagar. */
function dagarFore(dag: string, n: number): string {
  const [a, m, d] = dag.split('-').map(Number)
  return new Date(Date.UTC(a, m - 1, d - n)).toISOString().slice(0, 10)
}

/**
 * Raderna som kan synas idag (vymodellen gör den exakta gallringen): info från idag och framåt, alla öppna att göra,
 * och att göra som bockats av de senaste två dygnen.
 */
export async function lasRader(sb: SupabaseClient, idag: string): Promise<InfoRad[]> {
  const sedan = `${dagarFore(idag, 2)}T00:00:00Z`
  const { data, error } = await sb
    .from('info_rad')
    .select('id, typ, text, dag, ansvarig_id, skapad_av, skapad_at, klar_av, klar_at, sett:info_sett(medarbetare_id, sett_at)')
    .or(`and(typ.eq.info,dag.gte.${idag}),and(typ.eq.att_gora,klar_at.is.null),and(typ.eq.att_gora,klar_at.gte.${sedan})`)
    .order('skapad_at')
    .limit(500)
  if (error) throw new Error(error.message)
  return (data ?? []) as InfoRad[]
}

/** Sätter sett-kvittot på allt andra skrivit som jag inte sett. Returnerar vilka rader som var nya. */
export async function markeraSett(sb: SupabaseClient, rader: InfoRad[], jagId: string): Promise<string[]> {
  const nya = rader.filter(r => r.skapad_av !== jagId && !r.sett.some(s => s.medarbetare_id === jagId)).map(r => r.id)
  if (nya.length > 0) {
    const { error } = await sb.from('info_sett')
      .upsert(nya.map(rad_id => ({ rad_id, medarbetare_id: jagId })), { onConflict: 'rad_id,medarbetare_id', ignoreDuplicates: true })
    if (error) throw new Error(error.message)
  }
  return nya
}

export type NyRad = { typ: InfoTyp; text: string; dag: string | null; ansvarig_id: string | null }

/** Kontrollerar det klienten skickar. Fel → en mening om vad som ska göras. */
export function kontrollera(indata: unknown, personer: Person[], idag: string): { ok: true; rad: NyRad } | { ok: false; fel: string } {
  const b = (indata ?? {}) as Record<string, unknown>
  const typ = b.typ
  if (typ !== 'info' && typ !== 'att_gora') return { ok: false, fel: 'Välj Info eller Att göra.' }
  const text = typeof b.text === 'string' ? b.text.trim() : ''
  if (!text) return { ok: false, fel: 'Skriv vad det gäller.' }
  if (text.length > MAX_TEXT) return { ok: false, fel: `Korta ner texten till högst ${MAX_TEXT} tecken.` }
  let dag = b.dag == null || b.dag === '' ? null : String(b.dag)
  if (dag != null && !/^\d{4}-\d{2}-\d{2}$/.test(dag)) return { ok: false, fel: 'Välj en dag.' }
  if (typ === 'info') dag = dag ?? idag
  if (dag != null && dag < idag) return { ok: false, fel: 'Välj idag eller en dag framåt.' }
  let ansvarig_id = b.ansvarig_id == null || b.ansvarig_id === '' ? null : String(b.ansvarig_id)
  if (typ === 'info') ansvarig_id = null
  if (ansvarig_id && !personer.some(p => p.id === ansvarig_id)) return { ok: false, fel: 'Välj vem som ska göra det.' }
  return { ok: true, rad: { typ, text, dag, ansvarig_id } }
}

/**
 * Notis till de andra admin, direkt (inte via kön — beskedet ska fram nu). Best effort: ett fel här får aldrig
 * fälla själva skrivningen. Döda prenumerationer (410/404) städas, som i /api/notify.
 */
export async function pushaTillAndra(sb: SupabaseClient, rad: NyRad & { id: string }, fran: Person, personer: Person[], idag: string): Promise<number> {
  const mottagare = personer.filter(p => p.id !== fran.id)
  if (mottagare.length === 0) return 0
  // Notislistan: en rad per mottagare (inte per enhet), också om ingen enhet nås.
  await sparaNotiser(sb, mottagare.map(p => {
    const { title, body } = notisText(rad, fran.namn, p.id, idag)
    return { medarbetare_id: p.id, typ: 'info_besked', titel: title, text: body, url: '/info', kalla: `info:${rad.id}:${p.id}` }
  }))
  const privat = vapidPrivatNyckel()
  if (!privat) return 0
  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, privat)
  const { data: subs, error } = await sb.from('push_subscriptions')
    .select('id, subscription, medarbetare_id')
    .in('medarbetare_id', mottagare.map(p => p.id))
    .is('maskin_id', null)
  if (error || !subs) return 0

  let skickat = 0
  const doda: string[] = []
  await Promise.all(subs.map(async (s: { id: string; subscription: webpush.PushSubscription; medarbetare_id: string }) => {
    const { title, body } = notisText(rad, fran.namn, s.medarbetare_id, idag)
    try {
      await webpush.sendNotification(s.subscription, JSON.stringify({ title, body, url: '/info', tag: `info-${rad.id}` }))
      skickat++
    } catch (e: unknown) {
      const kod = (e as { statusCode?: number })?.statusCode
      if (kod === 410 || kod === 404) doda.push(s.id)
    }
  }))
  if (doda.length > 0) await sb.from('push_subscriptions').delete().in('id', doda)
  return skickat
}
