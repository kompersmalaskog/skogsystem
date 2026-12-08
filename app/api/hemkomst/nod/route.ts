// GET /api/hemkomst/nod?lat=&lng= — klockans "Om något händer": de närmaste larmplatserna.
// Bearer-token som /api/hemkomst/pass. Positionen är klockans egen om den har en, annars maskinens senaste signal.
import { NextRequest, NextResponse } from 'next/server';
import { klockansMedarbetare, serviceKlient } from '@/lib/hemkomst/klocka';
import { giltigPosition } from '@/lib/hemkomst/regler';
import { narmasteLarmplatser } from '@/lib/hemkomst/nod';
import { hamtaNodData } from '@/lib/arbetsmiljo/tillbud';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const sb = serviceKlient();
  const med = await klockansMedarbetare(sb, req.headers.get('authorization'));
  if (!med) return NextResponse.json({ ok: false, fel: 'Inte kopplad' }, { status: 401 });

  let ref = giltigPosition(Number(req.nextUrl.searchParams.get('lat')), Number(req.nextUrl.searchParams.get('lng')));
  if (!ref) {
    const m = await sb.from('medarbetare').select('maskin_id').eq('id', med.id).maybeSingle();
    const maskinId = (m.data as { maskin_id: string | null } | null)?.maskin_id;
    if (maskinId) {
      const idag = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm' }).format(new Date());
      const s = await sb.rpc('hemkomst_maskinsignal', { p_maskin_ids: [maskinId], p_datum: idag });
      const rad = ((s.data ?? []) as { lat: number; lng: number }[])[0];
      ref = rad ? giltigPosition(rad.lat, rad.lng) : null;
    }
  }
  const nod = await hamtaNodData(sb);
  // Kunde inte läsas: klockan behåller det den har sparat.
  if (!nod) return NextResponse.json({ ok: false, fel: 'Kunde inte läsas' }, { status: 503 });
  return NextResponse.json({ ok: true, hamtad: new Date().toISOString(), larmplatser: narmasteLarmplatser(nod.larmplatser, ref) });
}
