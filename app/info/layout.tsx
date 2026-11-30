import type { ReactNode } from 'react';
import type { Viewport } from 'next';
import { redirect } from 'next/navigation';
import { arAdmin, serverKlient } from '@/lib/faktura/lasOversikt';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Info' };
export const viewport: Viewport = { width: 'device-width', initialScale: 1, maximumScale: 1 };

// Info är bara för admin (Martin och Joacim). En förare skickas till startsidan.
export default async function Layout({ children }: { children: ReactNode }) {
  const sb = await serverKlient();
  if (!(await arAdmin(sb))) redirect('/');
  return <>{children}</>;
}
