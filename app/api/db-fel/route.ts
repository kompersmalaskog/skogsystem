// Webbläsaren rapporterar ett databasfel hit (lib/dbFel/klient). Bara inloggade; raden kontrolleras och sparas med
// service-nyckeln. Svaret säger aldrig mer än ok, så rutten kan inte användas till att läsa något.
import { NextResponse } from 'next/server'
import { kravInloggad } from '@/lib/auth/server'
import { kontrolleraDbFel } from '@/lib/dbFel/regel'
import { rapporteraServer } from '@/lib/dbFel/server'

const spara = rapporteraServer(process.env.NEXT_PUBLIC_SUPABASE_URL ?? '', process.env.SUPABASE_SERVICE_ROLE_KEY ?? '', 'klient')

export async function POST(req: Request) {
  const v = await kravInloggad()
  if (!v.ok) return v.res
  const f = kontrolleraDbFel(await req.json().catch(() => null))
  if (!f) return NextResponse.json({ ok: false }, { status: 400 })
  spara(f)
  return NextResponse.json({ ok: true })
}
