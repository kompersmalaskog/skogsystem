// Notiser — spara och läsa. ENDAST på servern (service-nyckeln). Tabellen notis_inkorg har RLS utan policyer.
//
// sparaNotiser: anropas av varje ställe som skickar en push till en PERSON (flush, Info, skickaTillMedarbetare,
// /api/notify, egenkontrollens bild). Best effort: ett fel här fäller aldrig utskicket — notisen går ut ändå, den
// syns bara inte i listan. Saknas tabellen (migrationen inte körd) händer ingenting.
//
// lasNotiser: mina sparade notiser + beskeden till förarna (Info › Till förarna, läses ur sin egen tabell så att
// också de som skickades innan notislistan fanns syns — t.ex. veckans ledighetsbesked).
import type { SupabaseClient } from '@supabase/supabase-js'
import { settText } from '@/lib/info/utskick'
import { VISA_DAGAR, grupperFor, type Notis } from './vy'

export type NyNotis = {
  medarbetare_id: string
  typ: string
  titel: string
  text: string
  url?: string | null
  /** Samma kalla sparas aldrig två gånger (t.ex. 'ko:<notis_kö.id>'). */
  kalla?: string | null
}

export async function sparaNotiser(sb: SupabaseClient, notiser: NyNotis[]): Promise<void> {
  const rader = notiser
    .filter(n => n.medarbetare_id && n.titel)
    .map(n => ({
      medarbetare_id: n.medarbetare_id,
      typ: n.typ,
      titel: n.titel.slice(0, 200),
      text: (n.text ?? '').slice(0, 2000),
      url: n.url ?? null,
      grupp: grupperFor(n.typ),
      kalla: n.kalla ?? null,
    }))
  if (rader.length === 0) return
  try {
    const { error } = await sb.from('notis_inkorg').upsert(rader, { onConflict: 'kalla', ignoreDuplicates: true })
    if (error) console.warn('[notiser] kunde inte spara:', error.message)
  } catch (e) {
    console.warn('[notiser] kunde inte spara:', e)
  }
}

function fornamn(namn: string | null | undefined): string {
  const f = (namn ?? '').trim().split(/\s+/)[0]
  return f || 'Okänd'
}

function sedan(dagar: number): string {
  return new Date(Date.now() - dagar * 86_400_000).toISOString()
}

/** Tabellen saknas (migrationen inte körd) = inga sparade notiser, inget fel. */
function saknasTabell(e: { code?: string; message?: string } | null): boolean {
  return !!e && (e.code === 'PGRST205' || e.code === '42P01' || /notis_inkorg/.test(e.message ?? '') && /does not exist|schema cache/.test(e.message ?? ''))
}

export async function lasNotiser(sb: SupabaseClient, jagId: string): Promise<Notis[]> {
  const fran = sedan(VISA_DAGAR)
  const [ink, ut, egna] = await Promise.all([
    sb.from('notis_inkorg')
      .select('id, typ, titel, text, url, grupp, skapad_at, oppnad_at')
      .eq('medarbetare_id', jagId).gte('skapad_at', fran)
      .order('skapad_at', { ascending: false }).limit(300),
    sb.from('info_utskick_mottagare')
      .select('uppfattat_at, utskick:info_utskick!inner(id, text, skapad_at, fran:medarbetare!info_utskick_skapad_av_fkey(namn))')
      .eq('medarbetare_id', jagId).gte('utskick.skapad_at', fran),
    // Det jag själv skickat till förarna: avsändaren är aldrig mottagare, men ska hitta sitt besked igen.
    sb.from('info_utskick')
      .select('id, text, skapad_at, mottagare:info_utskick_mottagare(uppfattat_at)')
      .eq('skapad_av', jagId).gte('skapad_at', fran),
  ])
  if (ink.error && !saknasTabell(ink.error)) throw new Error(ink.error.message)
  if (ut.error) throw new Error(ut.error.message)
  if (egna.error) throw new Error(egna.error.message)
  const sparade: Notis[] = ((ink.error ? [] : ink.data) ?? []).map((r: any) => ({
    id: `inkorg:${r.id}`, typ: r.typ, titel: r.titel, text: r.text ?? '', url: r.url ?? null,
    grupp: r.grupp ?? null, skapad_at: r.skapad_at, oppnad_at: r.oppnad_at ?? null,
  }))
  type UtRad = { uppfattat_at: string | null; utskick: { id: string; text: string; skapad_at: string; fran: { namn: string | null } | null } | null }
  const besked: Notis[] = ((ut.data ?? []) as unknown as UtRad[])
    .filter(r => r.utskick)
    .map(r => ({
      id: `utskick:${r.utskick!.id}`, typ: 'info_utskick', titel: `Från ${fornamn(r.utskick!.fran?.namn)}`,
      text: r.utskick!.text, url: null, grupp: null, skapad_at: r.utskick!.skapad_at, oppnad_at: r.uppfattat_at,
    }))
  type EgenRad = { id: string; text: string; skapad_at: string; mottagare: { uppfattat_at: string | null }[] | null }
  const skickat: Notis[] = ((egna.data ?? []) as unknown as EgenRad[]).map(u => {
    const m = u.mottagare ?? []
    return {
      id: `skickat:${u.id}`, typ: 'info_utskick', titel: `Du skickade · ${settText(m.filter(x => x.uppfattat_at).length, m.length)}`,
      // Mitt eget besked är aldrig "nytt" för mig. Ett tryck öppnar Info, där jag ser vem som inte sett det.
      text: u.text, url: '/info', grupp: null, skapad_at: u.skapad_at, oppnad_at: u.skapad_at,
    }
  })
  return [...sparade, ...besked, ...skickat]
}

/** Markera en sparad notis som öppnad. Bara min egen; redan öppnad ändras inte. */
export async function markeraOppnad(sb: SupabaseClient, jagId: string, inkorgId: string): Promise<'ok' | 'finns_inte'> {
  const { data, error } = await sb.from('notis_inkorg')
    .update({ oppnad_at: new Date().toISOString() })
    .eq('id', inkorgId).eq('medarbetare_id', jagId).is('oppnad_at', null)
    .select('id')
  if (error) throw new Error(error.message)
  if (data?.length) return 'ok'
  const { data: finns, error: f } = await sb.from('notis_inkorg').select('id').eq('id', inkorgId).eq('medarbetare_id', jagId).maybeSingle()
  if (f) throw new Error(f.message)
  return finns ? 'ok' : 'finns_inte'
}

/** Markera alla mina sparade notiser som öppnade (beskeden kräver Uppfattat och rörs inte). */
export async function markeraAllaOppnade(sb: SupabaseClient, jagId: string): Promise<void> {
  const { error } = await sb.from('notis_inkorg').update({ oppnad_at: new Date().toISOString() })
    .eq('medarbetare_id', jagId).is('oppnad_at', null)
  if (error && !saknasTabell(error)) throw new Error(error.message)
}
