// GET /api/hemkomst/vader?lat=&lng= — farligt väder där klockan står (lib/hemkomst/vader). Bearer-token som /api/hemkomst/pass.
// Klockan frågar var 10:e minut medan den vaktar eller står i en trakt. Läser bara; sparar ingenting om klockan.
// Prognosen sparas 10 minuter per serverinstans och ruta (~1 km), så flera klockor i samma trakt blir ett anrop.
// Läsfel (Open-Meteo svarar inte): { ok: true, vader: null } — klockan säger då ingenting.
import { NextRequest, NextResponse } from 'next/server';
import { klockansMedarbetare, serviceKlient } from '@/lib/hemkomst/klocka';
import { giltigPosition } from '@/lib/hemkomst/regler';
import { farligtVader, lasPrognos, prognosUrl, type Prognos } from '@/lib/hemkomst/vader';

export const dynamic = 'force-dynamic';

const SPARA_MS = 10 * 60_000;
const minne = new Map<string, { tid: number; p: Prognos }>();

async function prognos(lat: number, lng: number, nu: number): Promise<Prognos | null> {
  const nyckel = `${lat.toFixed(2)},${lng.toFixed(2)}`;
  const s = minne.get(nyckel);
  if (s && nu - s.tid < SPARA_MS) return s.p;
  try {
    const r = await fetch(prognosUrl(Number(lat.toFixed(2)), Number(lng.toFixed(2))), { cache: 'no-store', signal: AbortSignal.timeout(8000) });
    if (!r.ok) return null;
    const p = lasPrognos(await r.json());
    if (!p) return null;
    if (minne.size > 500) minne.clear();
    minne.set(nyckel, { tid: nu, p });
    return p;
  } catch {
    return null;
  }
}

export async function GET(req: NextRequest) {
  const sb = serviceKlient();
  const med = await klockansMedarbetare(sb, req.headers.get('authorization'));
  if (!med) return NextResponse.json({ ok: false, fel: 'Inte kopplad' }, { status: 401 });
  const u = req.nextUrl.searchParams;
  const pos = giltigPosition(Number(u.get('lat')), Number(u.get('lng')));
  if (!pos) return NextResponse.json({ ok: false, fel: 'Ingen position' }, { status: 400 });
  const nu = Date.now();
  const p = await prognos(pos.lat, pos.lng, nu);
  return NextResponse.json({ ok: true, vader: p ? farligtVader(p, nu) : null });
}
