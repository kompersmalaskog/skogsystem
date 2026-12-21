import { NextResponse } from 'next/server'
import { kravInloggad } from '@/lib/auth/server'
import { adminSupabase } from '@/lib/auth/admin'
import { lasNotiser } from '@/lib/notiser/inkorg'

export const dynamic = 'force-dynamic'

/** GET /api/notiser — mina notiser de senaste 30 dagarna. Alla inloggade; bara egna rader. */
export async function GET() {
  const vakt = await kravInloggad()
  if (!vakt.ok) return vakt.res
  const jagId = vakt.session.medarbetareId
  if (!jagId) return NextResponse.json({ ok: true, notiser: [] })
  try {
    return NextResponse.json({ ok: true, notiser: await lasNotiser(adminSupabase(), jagId) })
  } catch (e: unknown) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 })
  }
}
