// /api/hemkomst/markera — "Markera här" från klockans karta (lib/hemkomst/markera). Bearer-token som /api/hemkomst/pass.
//   POST   { objekt_id, slag: fara|hansyn|kultur|blott, lat, lng, noggrannhet?, id } → en symbol i planeringen där klockan står
//   DELETE { objekt_id, id }  → Ångra: tar bort den, bara om samma person satte den från klockan för mindre än 10 min sedan
// `id` sätts av klockan (millisekunder), så ett nytt försök efter tappad täckning skriver samma rad igen i stället för en till.
import { NextRequest, NextResponse } from 'next/server';
import { klockansMedarbetare, serviceKlient } from '@/lib/hemkomst/klocka';
import { giltigPosition } from '@/lib/hemkomst/regler';
import { ANGRA_MAX_SEK, byggMarkering } from '@/lib/hemkomst/markera';
import { AVSLUTAD } from '@/lib/hemkomst/trakter';

export const dynamic = 'force-dynamic';

const fel = (status: number, text: string) => NextResponse.json({ ok: false, fel: text }, { status });
const UUID = /^[0-9a-f-]{36}$/i;

export async function POST(req: NextRequest) {
  const sb = serviceKlient();
  const med = await klockansMedarbetare(sb, req.headers.get('authorization'));
  if (!med) return fel(401, 'Inte kopplad');
  const body = await req.json().catch(() => null);
  const pos = giltigPosition(body?.lat, body?.lng);
  if (!pos) return fel(400, 'Ingen position');
  if (typeof body?.objekt_id !== 'string' || !UUID.test(body.objekt_id)) return fel(400, 'Ingen trakt');
  const o = await sb.from('objekt').select('id, status, lat, lng, kartbild_bounds').eq('id', body.objekt_id).maybeSingle();
  if (o.error) return fel(503, 'Kunde inte sparas');
  if (!o.data) return fel(400, 'Trakten finns inte');
  const b = byggMarkering({
    objekt: o.data as any, slag: String(body.slag), lat: pos.lat, lng: pos.lng,
    noggrannhet: typeof body.noggrannhet === 'number' ? body.noggrannhet : null, id: Number(body.id), medarbetare: med, nu: Date.now(),
  }, AVSLUTAD);
  if (!b.ok) return fel(400, b.fel);
  const w = await sb.from('planering_markeringar').upsert(b.rad, { onConflict: 'objekt_id,marker_id' });
  if (w.error) return fel(503, 'Kunde inte sparas');
  return NextResponse.json({ ok: true, marker_id: b.rad.marker_id });
}

export async function DELETE(req: NextRequest) {
  const sb = serviceKlient();
  const med = await klockansMedarbetare(sb, req.headers.get('authorization'));
  if (!med) return fel(401, 'Inte kopplad');
  const body = await req.json().catch(() => null);
  if (typeof body?.objekt_id !== 'string' || !UUID.test(body.objekt_id)) return fel(400, 'Ingen trakt');
  const id = String(Number(body?.id));
  const r = await sb.from('planering_markeringar').select('data').eq('objekt_id', body.objekt_id).eq('marker_id', id).maybeSingle();
  if (r.error) return fel(503, 'Kunde inte ångras');
  if (!r.data) return NextResponse.json({ ok: true });   // redan borta (eller kom aldrig fram)
  const d = (r.data as any).data ?? {};
  // Bara klockans egen, nyss satta markering. En som planeraren ändrat sedan (andradAv byts) rörs inte.
  if (d.franKlockan !== true || d.andradAv !== med.id || Date.now() - Number(d.andradTs) > ANGRA_MAX_SEK * 1000) return fel(409, 'Kan inte ångras längre');
  const x = await sb.from('planering_markeringar').delete().eq('objekt_id', body.objekt_id).eq('marker_id', id);
  if (x.error) return fel(503, 'Kunde inte ångras');
  return NextResponse.json({ ok: true });
}
