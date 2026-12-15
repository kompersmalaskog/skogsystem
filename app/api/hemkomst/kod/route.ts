// "Koppla klockan" på /hemkomst: en ny kod med sex siffror för den inloggade, giltig i 10 minuter (lib/hemkomst/klocka.ts).
import { NextResponse } from 'next/server';
import { kravInloggad, svar404Medarbetare } from '@/lib/auth/server';
import { KOD_GILTIG_MIN, nyKod, serviceKlient } from '@/lib/hemkomst/klocka';

export const dynamic = 'force-dynamic';

export async function POST() {
  const vakt = await kravInloggad();
  if (!vakt.ok) return vakt.res;
  const medarbetareId = vakt.session.medarbetareId;
  if (!medarbetareId) return svar404Medarbetare();

  const sb = serviceKlient();
  const giltigTill = new Date(Date.now() + KOD_GILTIG_MIN * 60_000).toISOString();
  // Gamla oanvända koder för personen tas bort, så det bara finns en som gäller.
  await sb.from('hemkomst_kod').delete().eq('medarbetare_id', medarbetareId).is('anvand_tid', null);
  for (let forsok = 0; forsok < 5; forsok++) {
    const kod = nyKod();
    const r = await sb.from('hemkomst_kod').insert({ kod, medarbetare_id: medarbetareId, giltig_till: giltigTill });
    if (!r.error) return NextResponse.json({ ok: true, kod, giltig_till: giltigTill });
    if (r.error.code !== '23505') break; // bara en krock med en annan kod provas igen
  }
  return NextResponse.json({ ok: false, error: 'Det gick inte att ta fram en kod. Försök igen.' }, { status: 500 });
}
