import type { Viewport } from 'next'
import { redirect } from 'next/navigation'
import NotisKatalog from '@/components/notiser/NotisKatalog'
import { arAdmin, serverKlient } from '@/lib/faktura/lasOversikt'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Alla notiser' }
export const viewport: Viewport = { width: 'device-width', initialScale: 1, maximumScale: 1 }

// Katalogen över alla sorters notiser är bara för admin. Andra skickas till sina egna notiser.
export default async function Page() {
  const sb = await serverKlient()
  if (!(await arAdmin(sb))) redirect('/notiser')
  return <NotisKatalog />
}
