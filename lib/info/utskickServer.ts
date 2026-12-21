// Info › Till förarna — läsning, skrivning och notiser. ENDAST på servern (service-nyckeln via adminSupabase).
// Tabellerna har RLS utan policyer: ingen webbläsare når dem. Avsändare, mottagare och tider avgörs här.
import webpush from 'web-push'
import type { SupabaseClient } from '@supabase/supabase-js'
import { VAPID_PUBLIC_KEY, VAPID_SUBJECT, vapidPrivatNyckel } from '@/lib/push/vapid'
import { MAX_TEXT, fornamn } from './server'
import { VISA_DAGAR, utskickNotis, valjMottagare, type Grupp, type MittUtskick, type MottagarKandidat, type Utskick } from './utskick'

/** Alla som kan få ett besked, med maskinens typ. */
export async function lasKandidater(sb: SupabaseClient): Promise<MottagarKandidat[]> {
  const { data, error } = await sb.from('medarbetare').select('id, namn, roll, aktiv, maskin_id').in('roll', ['forare', 'admin'])
  if (error) throw new Error(error.message)
  const rader = (data ?? []) as { id: string; namn: string | null; roll: string | null; aktiv: boolean | null; maskin_id: string | null }[]
  const maskiner = [...new Set(rader.map(r => r.maskin_id).filter((m): m is string => !!m))]
  const typ = new Map<string, string | null>()
  if (maskiner.length) {
    const { data: dm, error: dmFel } = await sb.from('dim_maskin').select('maskin_id, maskin_typ').in('maskin_id', maskiner)
    if (dmFel) throw new Error(dmFel.message)
    for (const m of (dm ?? []) as { maskin_id: string; maskin_typ: string | null }[]) typ.set(m.maskin_id, m.maskin_typ)
  }
  return rader.map(r => ({ id: r.id, namn: r.namn ?? '', roll: r.roll, aktiv: r.aktiv, maskin_typ: r.maskin_id ? typ.get(r.maskin_id) ?? null : null }))
}

/** Antal mottagare per grupp — det arket visar innan man skickar. */
export function antalPerGrupp(kandidater: MottagarKandidat[], jagId: string): Record<Grupp, number> {
  return {
    alla: valjMottagare(kandidater, 'alla', jagId).length,
    skordare: valjMottagare(kandidater, 'skordare', jagId).length,
    skotare: valjMottagare(kandidater, 'skotare', jagId).length,
  }
}

function dagarSedan(n: number): string {
  return new Date(Date.now() - n * 86400000).toISOString()
}

/** Vilka av personerna har en egen telefon som tar emot notiser (maskinens enhet räknas inte)? null = läsfel. */
export async function lasHarNotis(sb: SupabaseClient, ids: string[]): Promise<Set<string> | null> {
  if (ids.length === 0) return new Set()
  const { data, error } = await sb.from('push_subscriptions').select('medarbetare_id').in('medarbetare_id', ids).is('maskin_id', null)
  if (error) return null
  return new Set(((data ?? []) as { medarbetare_id: string | null }[]).map(r => r.medarbetare_id).filter((x): x is string => !!x))
}

/** Beskeden de senaste VISA_DAGAR dagarna, nyast först, med mottagarna. */
export async function lasUtskick(sb: SupabaseClient): Promise<Utskick[]> {
  const { data, error } = await sb.from('info_utskick')
    .select('id, text, grupp, skapad_av, skapad_at, mottagare:info_utskick_mottagare(medarbetare_id, uppfattat_at, paminnd_at, person:medarbetare(namn, telefon))')
    .gte('skapad_at', dagarSedan(VISA_DAGAR))
    .order('skapad_at', { ascending: false })
    .limit(100)
  if (error) throw new Error(error.message)
  type Rad = Omit<Utskick, 'mottagare'> & { mottagare: { medarbetare_id: string; uppfattat_at: string | null; paminnd_at: string | null; person: { namn: string | null; telefon: string | null } | null }[] }
  const rader = (data ?? []) as unknown as Rad[]
  const harNotis = await lasHarNotis(sb, [...new Set(rader.flatMap(u => u.mottagare.map(m => m.medarbetare_id)))])
  return rader.map(u => ({
    ...u,
    mottagare: u.mottagare.map(m => ({
      medarbetare_id: m.medarbetare_id, uppfattat_at: m.uppfattat_at, paminnd_at: m.paminnd_at,
      namn: m.person?.namn ?? 'Okänd', telefon: m.person?.telefon ?? null,
      harNotis: harNotis ? harNotis.has(m.medarbetare_id) : null,
    })),
  }))
}

export type NyttUtskick = { text: string; grupp: Grupp }

export function kontrolleraUtskick(indata: unknown): { ok: true; u: NyttUtskick } | { ok: false; fel: string } {
  const b = (indata ?? {}) as Record<string, unknown>
  const grupp = b.grupp
  if (grupp !== 'alla' && grupp !== 'skordare' && grupp !== 'skotare') return { ok: false, fel: 'Välj vem som ska få det.' }
  const text = typeof b.text === 'string' ? b.text.trim() : ''
  if (!text) return { ok: false, fel: 'Skriv vad det gäller.' }
  if (text.length > MAX_TEXT) return { ok: false, fel: `Korta ner texten till högst ${MAX_TEXT} tecken.` }
  return { ok: true, u: { text, grupp } }
}

/** Skapar beskedet och fryser mottagarna. Allt eller inget: går mottagarna inte att spara tas beskedet bort igen. */
export async function skapaUtskick(sb: SupabaseClient, u: NyttUtskick, jagId: string, kandidater: MottagarKandidat[]): Promise<{ id: string; mottagare: string[] }> {
  const mottagare = valjMottagare(kandidater, u.grupp, jagId).map(m => m.id)
  if (mottagare.length === 0) throw new Error('Ingen att skicka till.')
  const { data, error } = await sb.from('info_utskick').insert({ text: u.text, grupp: u.grupp, skapad_av: jagId }).select('id').single()
  if (error || !data) throw new Error(error?.message ?? 'Kunde inte spara')
  const { error: mFel } = await sb.from('info_utskick_mottagare').insert(mottagare.map(medarbetare_id => ({ utskick_id: data.id, medarbetare_id })))
  if (mFel) {
    await sb.from('info_utskick').delete().eq('id', data.id)
    throw new Error(mFel.message)
  }
  return { id: data.id, mottagare }
}

/** Notis till personernas egna enheter (aldrig maskindatorer). Best effort — ett fel fäller aldrig skrivningen. */
export async function pushaUtskick(sb: SupabaseClient, mottagare: string[], utskickId: string, text: string, franNamn: string, paminnelse = false): Promise<number> {
  const privat = vapidPrivatNyckel()
  if (!privat || mottagare.length === 0) return 0
  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, privat)
  const { data: subs, error } = await sb.from('push_subscriptions')
    .select('id, subscription')
    .in('medarbetare_id', mottagare)
    .is('maskin_id', null)
  if (error || !subs) return 0
  const { title, body } = utskickNotis(text, franNamn, paminnelse)
  let skickat = 0
  const doda: string[] = []
  await Promise.all(subs.map(async (s: { id: string; subscription: webpush.PushSubscription }) => {
    try {
      await webpush.sendNotification(s.subscription, JSON.stringify({ title, body, url: '/', tag: `utskick-${utskickId}` }))
      skickat++
    } catch (e: unknown) {
      const kod = (e as { statusCode?: number })?.statusCode
      if (kod === 410 || kod === 404) doda.push(s.id)
    }
  }))
  if (doda.length > 0) await sb.from('push_subscriptions').delete().in('id', doda)
  return skickat
}

/** Avsändarens förnamn. */
export async function namnFor(sb: SupabaseClient, id: string): Promise<string> {
  const { data } = await sb.from('medarbetare').select('namn').eq('id', id).maybeSingle()
  return fornamn((data as { namn: string | null } | null)?.namn)
}

/** Det jag inte tryckt Uppfattat på (de senaste VISA_DAGAR dagarna), äldst först. */
export async function lasMinaUtskick(sb: SupabaseClient, jagId: string): Promise<MittUtskick[]> {
  const { data, error } = await sb.from('info_utskick_mottagare')
    .select('utskick:info_utskick!inner(id, text, skapad_at, skapad_av, fran:medarbetare!info_utskick_skapad_av_fkey(namn))')
    .eq('medarbetare_id', jagId)
    .is('uppfattat_at', null)
    .gte('utskick.skapad_at', dagarSedan(VISA_DAGAR))
  if (error) throw new Error(error.message)
  type Rad = { utskick: { id: string; text: string; skapad_at: string; fran: { namn: string | null } | null } | null }
  return ((data ?? []) as unknown as Rad[])
    .filter(r => r.utskick)
    .map(r => ({ id: r.utskick!.id, text: r.utskick!.text, skapad_at: r.utskick!.skapad_at, fran: fornamn(r.utskick!.fran?.namn) }))
    .sort((a, b) => a.skapad_at.localeCompare(b.skapad_at))
}
