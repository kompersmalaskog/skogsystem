import { NextRequest, NextResponse } from 'next/server'
import { kravInloggad, svar404Medarbetare } from '@/lib/auth/server'
import { adminSupabase } from '@/lib/auth/admin'

export const dynamic = 'force-dynamic'

type Ctx = { params: Promise<{ id: string }> }

/** POST /api/info/mina/<id> — Uppfattat. Bara på min egen rad; tiden sätts här. Att trycka igen ändrar inget. */
export async function POST(_req: NextRequest, { params }: Ctx) {
  const vakt = await kravInloggad()
  if (!vakt.ok) return vakt.res
  const jagId = vakt.session.medarbetareId
  if (!jagId) return svar404Medarbetare()
  const { id } = await params
  const sb = adminSupabase()
  const { data, error } = await sb.from('info_utskick_mottagare')
    .update({ uppfattat_at: new Date().toISOString() })
    .eq('utskick_id', id).eq('medarbetare_id', jagId).is('uppfattat_at', null)
    .select('utskick_id')
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 })
  if (!data?.length) {
    const { data: finns } = await sb.from('info_utskick_mottagare').select('utskick_id').eq('utskick_id', id).eq('medarbetare_id', jagId).maybeSingle()
    if (!finns) return NextResponse.json({ ok: false, error: 'Beskedet finns inte' }, { status: 404 })
  }
  return NextResponse.json({ ok: true })
}
