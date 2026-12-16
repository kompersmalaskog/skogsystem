// GET /api/hemkomst/trakter?lat=&lng= — klockans karta "Var är jag i trakten?": de trakter som inte är avslutade, närmast först, som färdiga
// koordinater (lib/hemkomst/trakter). Bearer-token som /api/hemkomst/pass. Läser bara, skriver ingenting.
import { NextRequest, NextResponse } from 'next/server';
import { klockansMedarbetare, serviceKlient } from '@/lib/hemkomst/klocka';
import { giltigPosition } from '@/lib/hemkomst/regler';
import { lasTrakter } from '@/lib/hemkomst/trakter';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const sb = serviceKlient();
  const med = await klockansMedarbetare(sb, req.headers.get('authorization'));
  if (!med) return NextResponse.json({ ok: false, fel: 'Inte kopplad' }, { status: 401 });
  const nara = giltigPosition(Number(req.nextUrl.searchParams.get('lat')), Number(req.nextUrl.searchParams.get('lng')));
  const trakter = await lasTrakter(sb, nara);
  // Kunde inte läsas: klockan behåller det den har sparat.
  if (!trakter) return NextResponse.json({ ok: false, fel: 'Kunde inte läsas' }, { status: 503 });
  return NextResponse.json({ ok: true, hamtad: new Date().toISOString(), trakter });
}
