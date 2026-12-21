import { NextRequest, NextResponse } from 'next/server'
import { kravInloggad, svar404Medarbetare } from '@/lib/auth/server'
import { adminSupabase } from '@/lib/auth/admin'
import { markeraOppnad } from '@/lib/notiser/inkorg'

export const dynamic = 'force-dynamic'

type Ctx = { params: Promise<{ id: string }> }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** POST /api/notiser/<id> — notisen är öppnad. Bara min egen; tiden sätts här. Beskeden kvitteras i /api/info/mina/<id>. */
export async function POST(_req: NextRequest, { params }: Ctx) {
  const vakt = await kravInloggad()
  if (!vakt.ok) return vakt.res
  const jagId = vakt.session.medarbetareId
  if (!jagId) return svar404Medarbetare()
  const { id } = await params
  if (!UUID.test(id)) return NextResponse.json({ ok: false, error: 'Notisen finns inte' }, { status: 404 })
  try {
    const r = await markeraOppnad(adminSupabase(), jagId, id)
    if (r === 'finns_inte') return NextResponse.json({ ok: false, error: 'Notisen finns inte' }, { status: 404 })
    return NextResponse.json({ ok: true })
  } catch (e: unknown) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 })
  }
}
