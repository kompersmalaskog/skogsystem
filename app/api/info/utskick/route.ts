import { NextRequest, NextResponse } from 'next/server'
import { kravRoll, ADMIN_ROLLER, svar404Medarbetare } from '@/lib/auth/server'
import { adminSupabase } from '@/lib/auth/admin'
import { antalPerGrupp, kontrolleraUtskick, lasKandidater, lasUtskick, namnFor, pushaUtskick, skapaUtskick } from '@/lib/info/utskickServer'

export const dynamic = 'force-dynamic'

/** GET /api/info/utskick — Till förarna (bara admin): beskeden de senaste dagarna + antal mottagare per grupp. */
export async function GET() {
  const vakt = await kravRoll(ADMIN_ROLLER)
  if (!vakt.ok) return vakt.res
  const jagId = vakt.session.medarbetareId
  if (!jagId) return svar404Medarbetare()
  try {
    const sb = adminSupabase()
    const [kandidater, utskick] = await Promise.all([lasKandidater(sb), lasUtskick(sb)])
    return NextResponse.json({ ok: true, utskick, antal: antalPerGrupp(kandidater, jagId) })
  } catch (e: unknown) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 })
  }
}

/** POST /api/info/utskick { text, grupp } — skicka. Mottagarna frysas här och får en notis direkt. */
export async function POST(req: NextRequest) {
  const vakt = await kravRoll(ADMIN_ROLLER)
  if (!vakt.ok) return vakt.res
  const jagId = vakt.session.medarbetareId
  if (!jagId) return svar404Medarbetare()
  const k = kontrolleraUtskick(await req.json().catch(() => null))
  if (!k.ok) return NextResponse.json({ ok: false, error: k.fel }, { status: 400 })
  try {
    const sb = adminSupabase()
    const kandidater = await lasKandidater(sb)
    const { id, mottagare } = await skapaUtskick(sb, k.u, jagId, kandidater)
    let notiser = 0
    try { notiser = await pushaUtskick(sb, mottagare, id, k.u.text, await namnFor(sb, jagId)) } catch { /* sparat ändå */ }
    return NextResponse.json({ ok: true, id, mottagare: mottagare.length, notiser })
  } catch (e: unknown) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 })
  }
}
