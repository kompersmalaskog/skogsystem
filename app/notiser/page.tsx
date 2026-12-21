import type { Viewport } from 'next'
import Notiser from '@/components/notiser/Notiser'
import { arAdmin, serverKlient } from '@/lib/faktura/lasOversikt'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Notiser' }
export const viewport: Viewport = { width: 'device-width', initialScale: 1, maximumScale: 1 }

// Notiser: alla inloggade, bara egna (servern läser med medarbetarens id). Admin får länken till katalogen.
export default async function Page() {
  const sb = await serverKlient()
  return <Notiser arAdmin={await arAdmin(sb)} />
}
