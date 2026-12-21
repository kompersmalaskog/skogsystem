// POST /api/hemkomst/plats { lat, lng } — huggarens klocka under Farligt jobb / Motorsåg, var 15:e sekund (lib/hemkomst/huggare).
// Sparar positionen på det pågående passet (samma kolumner som larmet läser, så "Senast sedd" blir färskare) och svarar med
// maskinerna i trakten, närmast först, så att klockan kan visa "Maskinen 45 m". Bearer-token som /api/hemkomst/pass.
// Flyttar ALDRIG kontrollens frist: en position säger var klockan är, inte att huggaren mår bra.
import { NextRequest, NextResponse } from 'next/server';
import { klockansMedarbetare, serviceKlient } from '@/lib/hemkomst/klocka';
import { giltigPosition } from '@/lib/hemkomst/regler';
import { HUGGARE_ORSAKER, maskinerForHuggare, type MaskinSignal } from '@/lib/hemkomst/huggare';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const sb = serviceKlient();
  const med = await klockansMedarbetare(sb, req.headers.get('authorization'));
  if (!med) return NextResponse.json({ ok: false, fel: 'Inte kopplad' }, { status: 401 });
  const body = await req.json().catch(() => null);
  const pos = giltigPosition(body?.lat, body?.lng);
  if (!pos) return NextResponse.json({ ok: false, fel: 'Ingen position' }, { status: 400 });

  const nu = new Date();
  const nuIso = nu.toISOString();
  // Bara ett pågående pass i Farligt jobb eller Motorsåg får en position härifrån.
  const upd = await sb.from('hemkomst_pass')
    .update({ senaste_lat: pos.lat, senaste_lng: pos.lng, senaste_pos_tid: nuIso, senast_hord_tid: nuIso })
    .eq('medarbetare_id', med.id).is('avslutad_tid', null).in('kontroll_orsak', [...HUGGARE_ORSAKER])
    .select('id');
  if (upd.error) return NextResponse.json({ ok: false, fel: 'Kunde inte sparas' }, { status: 503 });
  const sparad = (upd.data ?? []).length > 0;

  // Maskinerna: alla aktiva maskiners senaste punkt i dagens hyttspår.
  const m = await sb.from('dim_maskin').select('maskin_id, visningsnamn, aktiv_till');
  if (m.error) return NextResponse.json({ ok: true, sparad, maskiner: null });
  const idag = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm' }).format(nu);
  const aktiva = ((m.data ?? []) as any[]).filter((x) => !x.aktiv_till || x.aktiv_till >= idag);
  const namn = new Map(aktiva.map((x) => [x.maskin_id as string, (x.visningsnamn as string) || (x.maskin_id as string)]));
  const s = await sb.rpc('hemkomst_maskinsignal', { p_maskin_ids: [...namn.keys()], p_datum: idag });
  // Kunde inte läsas: null, inte en tom lista — klockan säger då ingenting i stället för "inga maskiner".
  if (s.error) return NextResponse.json({ ok: true, sparad, maskiner: null });
  const signaler: MaskinSignal[] = ((s.data ?? []) as any[])
    .filter((r) => giltigPosition(r.lat, r.lng) && r.tid)
    .map((r) => ({ maskin_id: r.maskin_id, namn: namn.get(r.maskin_id) ?? r.maskin_id, lat: r.lat, lng: r.lng, tid: r.tid }));
  return NextResponse.json({ ok: true, sparad, maskiner: maskinerForHuggare(pos, signaler, nu.getTime()) });
}
