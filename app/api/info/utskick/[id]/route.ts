import { NextRequest, NextResponse } from 'next/server'
import { kravRoll, ADMIN_ROLLER, svar403, svar404Medarbetare } from '@/lib/auth/server'
import { adminSupabase } from '@/lib/auth/admin'

export const dynamic = 'force-dynamic'

type Ctx = { params: Promise<{ id: string }> }

/** DELETE /api/info/utskick/<id> — bara den som skickade kan ta bort beskedet (det försvinner för förarna också). */
export async function DELETE(_req: NextRequest, { params }: Ctx) {
  const vakt = await kravRoll(ADMIN_ROLLER)
  if (!vakt.ok) return vakt.res
  const jagId = vakt.session.medarbetareId
  if (!jagId) return svar404Medarbetare()
  const { id } = await params
  const sb = adminSupabase()
  const { data, error } = await sb.from('info_utskick').select('skapad_av').eq('id', id).maybeSingle()
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 })
  if (!data) return NextResponse.json({ ok: false, error: 'Beskedet finns inte' }, { status: 404 })
  if (data.skapad_av !== jagId) return svar403('Bara den som skickade kan ta bort beskedet')
  const { error: fel } = await sb.from('info_utskick').delete().eq('id', id)
  if (fel) return NextResponse.json({ ok: false, error: fel.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
