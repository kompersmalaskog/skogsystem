import type { ReactNode } from 'react';
import type { Viewport } from 'next';
import { redirect } from 'next/navigation';
import { arAdmin, serverKlient } from '@/lib/faktura/lasOversikt';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Minikarta – test', robots: { index: false, follow: false } };
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

// TESTSIDA (steg 1, förstudie): bara admin. Ingen annan vy länkar hit.
export default async function Layout({ children }: { children: ReactNode }) {
  const sb = await serverKlient();
  if (!(await arAdmin(sb))) redirect('/');
  return <>{children}</>;
}
