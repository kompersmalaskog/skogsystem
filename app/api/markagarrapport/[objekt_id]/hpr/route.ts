import { NextResponse } from 'next/server';
import { gunzipSync } from 'node:zlib';
import JSZip from 'jszip';
import { kravRoll, ADMIN_ROLLER } from '@/lib/auth/server';
import { adminSupabase } from '@/lib/auth/admin';
import { hittaHprKallor, utFilnamn } from '@/lib/markagarrapport/hprFil';
import { rensaHpr } from '@/lib/markagarrapport/hprRensa';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/markagarrapport/<objekt_id>/hpr — skördardata till markägaren (Martin 2026-12-01).
 * Bara admin. Skördarens HPR-fil UTAN förare och tidpunkter (lib/markagarrapport/hprRensa.ts):
 * virket är orört, vår produktion syns inte. Går filen inte att rensa lämnas ingenting ut.
 * En råfil → en .hpr. Flera maskinobjekt → en zip med en fil per objekt.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ objekt_id: string }> }) {
  const vakt = await kravRoll(ADMIN_ROLLER);
  if (!vakt.ok) return vakt.res;
  const { objekt_id } = await params;
  const sb = adminSupabase();

  let kallor;
  try {
    kallor = await hittaHprKallor(sb, objekt_id);
  } catch (e) {
    console.error('[markagarrapport/hpr] läsning', e);
    return NextResponse.json({ error: 'Kunde inte läsa skördarens filer.' }, { status: 500 });
  }
  if (kallor.length === 0) {
    return NextResponse.json({ error: 'Skördarens fil finns inte sparad för den här trakten.' }, { status: 404 });
  }

  const filer: { namn: string; xml: string }[] = [];
  for (const k of kallor) {
    const { data, error } = await sb.storage.from('raw-files').download(k.storagePath);
    if (error || !data) {
      console.error('[markagarrapport/hpr] hämtning', k.storagePath, error);
      return NextResponse.json({ error: 'Kunde inte hämta skördarens fil.' }, { status: 500 });
    }
    const raw = Buffer.from(await data.arrayBuffer());
    const buf = k.storagePath.endsWith('.gz') ? gunzipSync(raw) : raw;
    try {
      filer.push({ namn: utFilnamn(k.objektNamn), xml: rensaHpr(buf.toString('utf8')).xml });
    } catch (e) {
      console.error('[markagarrapport/hpr] rensning', k.storagePath, e);
      return NextResponse.json({ error: 'Filen kunde inte rensas från tider och förare — den lämnas inte ut.' }, { status: 500 });
    }
  }

  const disp = (namn: string) => `attachment; filename="skordardata.${namn.split('.').pop()}"; filename*=UTF-8''${encodeURIComponent(namn)}`;
  if (filer.length === 1) {
    return new NextResponse(filer[0].xml, {
      headers: { 'content-type': 'application/xml; charset=utf-8', 'content-disposition': disp(filer[0].namn), 'cache-control': 'no-store' },
    });
  }
  const zip = new JSZip();
  const anvanda = new Set<string>();
  filer.forEach((f, i) => {
    let n = f.namn;
    if (anvanda.has(n)) n = n.replace(/\.hpr$/, ` (${i + 1}).hpr`);
    anvanda.add(n);
    zip.file(n, f.xml);
  });
  const blob = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  return new NextResponse(Buffer.from(blob), {
    headers: { 'content-type': 'application/zip', 'content-disposition': disp('Skördardata.zip'), 'cache-control': 'no-store' },
  });
}
