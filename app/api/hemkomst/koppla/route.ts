// Klockan eller iPhone-appen ({ kod, enhet: 'klocka' | 'iphone' }) byter kopplingskoden (sex siffror från /hemkomst) mot en token (lib/hemkomst/klocka.ts).
// Öppen utan session (middleware: API_UTAN_SESSION) — skyddet är koden: slumpad, giltig i 10 minuter, används en gång.
import { NextRequest, NextResponse } from 'next/server';
import { arKod, nyToken, serviceKlient, tokenHash } from '@/lib/hemkomst/klocka';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const kod = body?.kod;
  if (!arKod(kod)) return NextResponse.json({ ok: false, error: 'Skriv de sex siffrorna från Skogsystem' }, { status: 400 });

  const sb = serviceKlient();
  const nu = new Date().toISOString();
  // Ta koden i ETT steg (anvand_tid sätts bara om den var tom och koden gäller) — två klockor kan aldrig använda samma kod.
  const k = await sb.from('hemkomst_kod').update({ anvand_tid: nu })
    .eq('kod', kod).is('anvand_tid', null).gt('giltig_till', nu)
    .select('medarbetare_id, medarbetare:medarbetare_id(namn)').maybeSingle();
  if (k.error) return NextResponse.json({ ok: false, error: 'Det gick inte att koppla. Försök igen.' }, { status: 500 });
  if (!k.data) return NextResponse.json({ ok: false, error: 'Koden stämmer inte eller är för gammal. Hämta en ny i Skogsystem.' }, { status: 400 });

  const token = nyToken();
  const enhet = body?.enhet === 'iphone' ? 'iphone' : 'klocka';
  const ins = await sb.from('hemkomst_klocka').insert({ medarbetare_id: (k.data as any).medarbetare_id, token_hash: tokenHash(token), enhet });
  if (ins.error) return NextResponse.json({ ok: false, error: 'Det gick inte att koppla. Försök igen.' }, { status: 500 });

  const med = Array.isArray((k.data as any).medarbetare) ? (k.data as any).medarbetare[0] : (k.data as any).medarbetare;
  return NextResponse.json({ ok: true, token, namn: med?.namn ?? null });
}
