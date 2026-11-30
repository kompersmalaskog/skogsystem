import { NextRequest, NextResponse } from 'next/server'
import { kravRoll, ADMIN_ROLLER, svar404Medarbetare } from '@/lib/auth/server'
import { adminSupabase } from '@/lib/auth/admin'
import { namnFor, pushaUtskick } from '@/lib/info/utskickServer'

export const dynamic = 'force-dynamic'

type Ctx = { params: Promise<{ id: string }> }

/** Högst en påminnelse per person och tio minuter. */
const PAMINN_MS = 10 * 60 * 1000

/** POST /api/info/utskick/<id>/paminn { medarbetare_id } — ny notis till en som inte tryckt Uppfattat. */
export async function POST(req: NextRequest, { params }: Ctx) {
  const vakt = await kravRoll(ADMIN_ROLLER)
  if (!vakt.ok) return vakt.res
  const jagId = vakt.session.medarbetareId
  if (!jagId) return svar404Medarbetare()
  const { id } = await params
  const body = await req.json().catch(() => null)
  const vem = typeof body?.medarbetare_id === 'string' ? body.medarbetare_id : null
  if (!vem) return NextResponse.json({ ok: false, error: 'medarbetare_id saknas' }, { status: 400 })

  const sb = adminSupabase()
  const { data: m, error } = await sb.from('info_utskick_mottagare')
    .select('uppfattat_at, paminnd_at, utskick:info_utskick!inner(text, skapad_av)')
    .eq('utskick_id', id).eq('medarbetare_id', vem).maybeSingle()
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 })
  if (!m) return NextResponse.json({ ok: false, error: 'Personen fick inte beskedet' }, { status: 404 })
  if (m.uppfattat_at) return NextResponse.json({ ok: true, redanSett: true })
  if (m.paminnd_at && Date.now() - new Date(m.paminnd_at).getTime() < PAMINN_MS) return NextResponse.json({ ok: true, nyss: true })

  const u = m.utskick as unknown as { text: string; skapad_av: string }
  await sb.from('info_utskick_mottagare').update({ paminnd_at: new Date().toISOString() }).eq('utskick_id', id).eq('medarbetare_id', vem)
  let notiser = 0
  try { notiser = await pushaUtskick(sb, [vem], id, u.text, await namnFor(sb, u.skapad_av), true) } catch { /* noterat ändå */ }
  return NextResponse.json({ ok: true, notiser })
}
