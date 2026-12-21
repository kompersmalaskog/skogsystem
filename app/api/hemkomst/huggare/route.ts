// GET /api/hemkomst/huggare?lat=&lng= — körvyn: huggarna i trakten (Farligt jobb / Motorsåg, inom 1 km), närmast först.
// Inloggad som vanligt (maskindatorn). Svarar bara med position och avstånd, aldrig namn eller telefon — det behövs inte för att
// köra försiktigt. Läser bara. Se lib/hemkomst/huggare.
import { NextRequest, NextResponse } from 'next/server';
import { kravInloggad } from '@/lib/auth/server';
import { serviceKlient } from '@/lib/hemkomst/klocka';
import { giltigPosition } from '@/lib/hemkomst/regler';
import { HUGGARE_GLOM_SEK, HUGGARE_ORSAKER, huggareForMaskin } from '@/lib/hemkomst/huggare';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const vakt = await kravInloggad();
  if (!vakt.ok) return vakt.res;
  const maskin = giltigPosition(Number(req.nextUrl.searchParams.get('lat')), Number(req.nextUrl.searchParams.get('lng')));
  if (!maskin) return NextResponse.json({ ok: false, fel: 'Ingen position' }, { status: 400 });
  const nu = Date.now();
  const sb = serviceKlient();
  const r = await sb.from('hemkomst_pass')
    .select('senaste_lat, senaste_lng, senaste_pos_tid, kontroll_orsak')
    .is('avslutad_tid', null).in('kontroll_orsak', [...HUGGARE_ORSAKER])
    .gte('senaste_pos_tid', new Date(nu - HUGGARE_GLOM_SEK * 1000).toISOString());
  if (r.error) return NextResponse.json({ ok: false, fel: 'Kunde inte läsas' }, { status: 503 });
  const rader = ((r.data ?? []) as any[]).map((x) => ({ lat: x.senaste_lat, lng: x.senaste_lng, senaste_pos_tid: x.senaste_pos_tid, kontroll_orsak: x.kontroll_orsak }));
  return NextResponse.json({ ok: true, huggare: huggareForMaskin(maskin, rader, nu) });
}
