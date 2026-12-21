import { NextResponse } from 'next/server'
import { kravInloggad, svar404Medarbetare } from '@/lib/auth/server'
import { adminSupabase } from '@/lib/auth/admin'
import { markeraAllaOppnade } from '@/lib/notiser/inkorg'

export const dynamic = 'force-dynamic'

/** POST /api/notiser/lasta — alla mina notiser är lästa (beskeden till förarna kräver fortfarande Uppfattat). */
export async function POST() {
  const vakt = await kravInloggad()
  if (!vakt.ok) return vakt.res
  const jagId = vakt.session.medarbetareId
  if (!jagId) return svar404Medarbetare()
  try {
    await markeraAllaOppnade(adminSupabase(), jagId)
    return NextResponse.json({ ok: true })
  } catch (e: unknown) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 })
  }
}
