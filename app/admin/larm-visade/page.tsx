import type { Viewport } from 'next';
import { adminSupabase } from '@/lib/markagarrapport/admin';
import { lasTraktRader, lasTrakter } from '@/lib/larm/larmVisadeLas';
import LarmVisadeSida from '@/components/larmvisade/LarmVisadeSida';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Larm visade' };
export const viewport: Viewport = { width: 'device-width', initialScale: 1, maximumScale: 1 };

const ar = (v: string | string[] | undefined): string | null => (typeof v === 'string' && v.length ? v : null);

// Admin › Larm visade (Martin 2026-12-01: förarna ska aldrig se hur ofta de larmat). Bara admin: adminSupabase skickar alla andra till inloggningen eller Arbetsrapport,
// och databasen släpper bara admin till larm_visat. Adressen bär trakt och förare (?objekt=<id>&forare=<id>), så sidan renderas på servern.
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const db = await adminSupabase();
  const sp = await searchParams;
  const objekt = ar(sp.objekt);
  if (!objekt) {
    const { trakter, fel } = await lasTrakter(db as any);
    return <LarmVisadeSida trakter={trakter} forare={null} alla={false} fel={fel} />;
  }
  const r = await lasTraktRader(db as any, objekt);
  return (
    <LarmVisadeSida trakter={[]} forare={ar(sp.forare)} alla={ar(sp.alla) === '1'} fel={r.fel}
      trakt={{ objekt_id: objekt, namn: r.objektNamn ?? 'Okänd trakt', rader: r.rader, personer: r.namn, maskiner: r.maskiner }} />
  );
}
