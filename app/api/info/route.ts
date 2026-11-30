import { NextRequest, NextResponse } from 'next/server'
import { kravRoll, ADMIN_ROLLER, svar404Medarbetare } from '@/lib/auth/server'
import { adminSupabase } from '@/lib/auth/admin'
import { idagStockholm } from '@/lib/grotvy/format'
import { kontrollera, lasPersoner, lasRader, markeraSett, pushaTillAndra } from '@/lib/info/server'

export const dynamic = 'force-dynamic'

/**
 * GET /api/info — Info (bara admin): raderna, vilka admin som finns och vilka rader som var nya för mig.
 * Att läsa ÄR att se: alla rader andra skrivit och jag inte sett får sitt sett-kvitto här.
 */
export async function GET() {
  const vakt = await kravRoll(ADMIN_ROLLER)
  if (!vakt.ok) return vakt.res
  const jagId = vakt.session.medarbetareId
  if (!jagId) return svar404Medarbetare()
  try {
    const sb = adminSupabase()
    const idag = idagStockholm()
    const [personer, rader] = await Promise.all([lasPersoner(sb), lasRader(sb, idag)])
    const nya = await markeraSett(sb, rader, jagId)
    return NextResponse.json({ ok: true, jagId, idag, personer, rader, nya })
  } catch (e: unknown) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 })
  }
}

/** POST /api/info — skriv en rad. Avsändaren är den inloggade; de andra admin får en notis direkt. */
export async function POST(req: NextRequest) {
  const vakt = await kravRoll(ADMIN_ROLLER)
  if (!vakt.ok) return vakt.res
  const jagId = vakt.session.medarbetareId
  if (!jagId) return svar404Medarbetare()
  try {
    const sb = adminSupabase()
    const idag = idagStockholm()
    const personer = await lasPersoner(sb)
    const k = kontrollera(await req.json().catch(() => null), personer, idag)
    if (!k.ok) return NextResponse.json({ ok: false, error: k.fel }, { status: 400 })

    const { data, error } = await sb.from('info_rad').insert({ ...k.rad, skapad_av: jagId }).select('id').single()
    if (error || !data) return NextResponse.json({ ok: false, error: error?.message ?? 'Kunde inte spara' }, { status: 500 })

    const fran = personer.find(p => p.id === jagId) ?? { id: jagId, namn: 'Okänd' }
    let notiser = 0
    try { notiser = await pushaTillAndra(sb, { ...k.rad, id: data.id }, fran, personer, idag) } catch { /* sparat ändå */ }
    return NextResponse.json({ ok: true, id: data.id, notiser })
  } catch (e: unknown) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 })
  }
}
