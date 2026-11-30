import { NextRequest, NextResponse } from 'next/server'
import { kravRoll, ADMIN_ROLLER, svar403, svar404Medarbetare } from '@/lib/auth/server'
import { adminSupabase } from '@/lib/auth/admin'

export const dynamic = 'force-dynamic'

type Ctx = { params: Promise<{ id: string }> }

/** PATCH /api/info/<id> { klar: boolean } — bocka av eller ångra. Bara att göra; vem och när sätts här. */
export async function PATCH(req: NextRequest, { params }: Ctx) {
  const vakt = await kravRoll(ADMIN_ROLLER)
  if (!vakt.ok) return vakt.res
  const jagId = vakt.session.medarbetareId
  if (!jagId) return svar404Medarbetare()
  const { id } = await params
  const body = await req.json().catch(() => null)
  if (typeof body?.klar !== 'boolean') return NextResponse.json({ ok: false, error: 'klar saknas' }, { status: 400 })

  const sb = adminSupabase()
  const andring = body.klar ? { klar_at: new Date().toISOString(), klar_av: jagId } : { klar_at: null, klar_av: null }
  const { data, error } = await sb.from('info_rad').update(andring).eq('id', id).eq('typ', 'att_gora').select('id')
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 })
  if (!data?.length) return NextResponse.json({ ok: false, error: 'Raden finns inte' }, { status: 404 })
  return NextResponse.json({ ok: true })
}

/** DELETE /api/info/<id> — bara den som skrev raden kan ta bort den. */
export async function DELETE(_req: NextRequest, { params }: Ctx) {
  const vakt = await kravRoll(ADMIN_ROLLER)
  if (!vakt.ok) return vakt.res
  const jagId = vakt.session.medarbetareId
  if (!jagId) return svar404Medarbetare()
  const { id } = await params

  const sb = adminSupabase()
  const { data: rad, error: lasFel } = await sb.from('info_rad').select('skapad_av').eq('id', id).maybeSingle()
  if (lasFel) return NextResponse.json({ ok: false, error: lasFel.message }, { status: 500 })
  if (!rad) return NextResponse.json({ ok: false, error: 'Raden finns inte' }, { status: 404 })
  if (rad.skapad_av !== jagId) return svar403('Bara den som skrev raden kan ta bort den')
  const { error } = await sb.from('info_rad').delete().eq('id', id)
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
