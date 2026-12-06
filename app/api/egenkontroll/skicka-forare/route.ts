import { NextRequest, NextResponse } from 'next/server'
import { kravRoll, ADMIN_ROLLER, svar404Medarbetare } from '@/lib/auth/server'
import { adminSupabase } from '@/lib/auth/admin'
import { lasSkickaIn, skickaFotoTillForare } from '@/lib/egenkontrollSkicka.server'

export const dynamic = 'force-dynamic'

/**
 * POST /api/egenkontroll/skicka-forare — skicka ett egenkontrollfoto till föraren som körde där (bara admin).
 * Kropp: { punktId, maskinId, text }. Vem som får bilden avgörs av servern (körspåret + Opti), aldrig av klienten.
 */
export async function POST(req: NextRequest) {
  const vakt = await kravRoll(ADMIN_ROLLER)
  if (!vakt.ok) return vakt.res
  const jagId = vakt.session.medarbetareId
  if (!jagId) return svar404Medarbetare()
  const inn = lasSkickaIn(await req.json().catch(() => null))
  if (!inn) return NextResponse.json({ ok: false, error: 'Skriv en rad till föraren.' }, { status: 400 })
  try {
    const ut = await skickaFotoTillForare(adminSupabase(), inn, jagId)
    if (!ut.ok) return NextResponse.json({ ok: false, error: ut.fel }, { status: ut.status })
    return NextResponse.json(ut)
  } catch (e: unknown) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 })
  }
}
