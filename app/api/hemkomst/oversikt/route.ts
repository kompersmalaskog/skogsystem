// /hemkomst: vem är ute nu? Admin och larmmottagarna ser alla pågående pass (och ett avslutat pass som pushen pekar på);
// alla andra ser bara sitt eget. Svaret är färdigt för visning: läget, tiderna, positionen och telefonnumret.
import { NextRequest, NextResponse } from 'next/server';
import { kravInloggad, svar404Medarbetare } from '@/lib/auth/server';
import { serviceKlient } from '@/lib/hemkomst/klocka';
import { passLage, type Pass } from '@/lib/hemkomst/regler';

export const dynamic = 'force-dynamic';

const KOLUMNER = 'id, medarbetare_id, startad_tid, hem_senast, avslutad_tid, larm_tid, senaste_lat, senaste_lng, senaste_pos_tid, senast_hord_tid, kalla, kontroll_orsak, kontroll_start, kontroll_senast, antal_fragor, medarbetare:medarbetare_id(namn, telefon)';

export async function GET(req: NextRequest) {
  const vakt = await kravInloggad();
  if (!vakt.ok) return vakt.res;
  const jag = vakt.session.medarbetareId;
  if (!jag) return svar404Medarbetare();

  const sb = serviceKlient();
  const mot = await sb.from('hemkomst_mottagare').select('medarbetare_id').eq('medarbetare_id', jag).maybeSingle();
  if (mot.error) return NextResponse.json({ ok: false, error: 'Kunde inte läsas' }, { status: 500 });
  const serAlla = vakt.session.roll === 'admin' || !!mot.data;

  let fraga = sb.from('hemkomst_pass').select(KOLUMNER).is('avslutad_tid', null).order('hem_senast');
  if (!serAlla) fraga = fraga.eq('medarbetare_id', jag);
  const r = await fraga;
  if (r.error) return NextResponse.json({ ok: false, error: 'Kunde inte läsas' }, { status: 500 });
  const rader = [...((r.data ?? []) as any[])];

  // Pushen pekar på ett pass (?pass=id) — visa det även när det redan är avslutat, så "är hemma" går att se.
  const passId = req.nextUrl.searchParams.get('pass');
  if (passId && /^[0-9a-f-]{36}$/i.test(passId) && !rader.some(x => x.id === passId)) {
    const e = await sb.from('hemkomst_pass').select(KOLUMNER).eq('id', passId).maybeSingle();
    if (!e.error && e.data && (serAlla || (e.data as any).medarbetare_id === jag)) rader.unshift(e.data);
  }

  const nu = Date.now();
  const pass = rader.map(x => {
    const med = Array.isArray(x.medarbetare) ? x.medarbetare[0] : x.medarbetare;
    const p = x as Pass;
    return {
      id: p.id, namn: med?.namn ?? null, telefon: med?.telefon ?? null, ar_jag: p.medarbetare_id === jag,
      lage: passLage(p, nu), startad_tid: p.startad_tid, hem_senast: p.hem_senast, avslutad_tid: p.avslutad_tid,
      kalla: p.kalla ?? 'manuell', kontroll_orsak: p.kontroll_orsak ?? null, kontroll_start: p.kontroll_start ?? null, antal_fragor: p.antal_fragor ?? 0,
      senaste_lat: p.senaste_lat, senaste_lng: p.senaste_lng, senaste_pos_tid: p.senaste_pos_tid, senast_hord_tid: p.senast_hord_tid,
    };
  });
  return NextResponse.json({ ok: true, ser_alla: serAlla, pass });
}
