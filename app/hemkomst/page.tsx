import Hemkomst from '@/components/hemkomst/Hemkomst';
import type { Viewport } from 'next';

export const metadata = { title: 'Säker hemkomst' };

export const viewport: Viewport = { width: 'device-width', initialScale: 1, maximumScale: 1 };

export default function Page() {
  return <Hemkomst />;
}
