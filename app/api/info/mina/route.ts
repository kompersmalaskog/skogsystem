import { NextResponse } from 'next/server'
import { kravInloggad } from '@/lib/auth/server'
import { adminSupabase } from '@/lib/auth/admin'
import { lasMinaUtskick } from '@/lib/info/utskickServer'

export const dynamic = 'force-dynamic'

/** GET /api/info/mina — besked till MIG som jag inte tryckt Uppfattat på. Alla inloggade; bara egna rader. */
export async function GET() {
  const vakt = await kravInloggad()
  if (!vakt.ok) return vakt.res
  const jagId = vakt.session.medarbetareId
  if (!jagId) return NextResponse.json({ ok: true, utskick: [] })
  try {
    return NextResponse.json({ ok: true, utskick: await lasMinaUtskick(adminSupabase(), jagId) })
  } catch (e: unknown) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 })
  }
}
