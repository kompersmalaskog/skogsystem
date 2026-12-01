import { NextResponse } from 'next/server';
import { gunzipSync } from 'node:zlib';
import JSZip from 'jszip';
import { kravRoll, ADMIN_ROLLER } from '@/lib/auth/server';
import { adminSupabase } from '@/lib/auth/admin';
import { hittaHprKallor, utFilnamn } from '@/lib/markagarrapport/hprFil';
import { rensaHpr, sistaDag } from '@/lib/markagarrapport/hprRensa';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/markagarrapport/<objekt_id>/hpr — skördardata till markägaren (Martin 2026-12-01).
 * Bara admin. Skördarens HPR-fil UTAN förare och tidpunkter (lib/markagarrapport/hprRensa.ts):
 * virket är orört, vår produktion syns inte. Går filen inte att rensa lämnas ingenting ut.
 * En råfil → en .hpr. Flera filer (en avverkning i flera delar, eller flera maskinobjekt) → en zip.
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

  // Hämta alla delar först: slutdagen är avverkningens sista dag över ALLA filer, så att varje del
  // säger samma dag (Ponssen delar en stor avverkning på flera filer).
  const raa: { kalla: typeof kallor[number]; text: string }[] = [];
  for (const k of kallor) {
    const { data, error } = await sb.storage.from('raw-files').download(k.storagePath);
    if (error || !data) {
      console.error('[markagarrapport/hpr] hämtning', k.storagePath, error);
      return NextResponse.json({ error: 'Kunde inte hämta skördarens fil.' }, { status: 500 });
    }
    const buf = Buffer.from(await data.arrayBuffer());
    raa.push({ kalla: k, text: (k.storagePath.endsWith('.gz') ? gunzipSync(buf) : buf).toString('utf8') });
  }
  const slutdag = raa.map(r => sistaDag(r.text)).filter((d): d is string => !!d).sort().pop();
  if (!slutdag) return NextResponse.json({ error: 'Filen har inga tidpunkter — den lämnas inte ut.' }, { status: 500 });

  // Flera delar av samma objekt: "del 1 av 2" i filnamnet.
  const antalPerObjekt = new Map<string, number>();
  for (const r of raa) antalPerObjekt.set(r.kalla.objectKey, (antalPerObjekt.get(r.kalla.objectKey) ?? 0) + 1);
  const delNr = new Map<string, number>();
  const filer: { namn: string; xml: string }[] = [];
  for (const r of raa) {
    const k = r.kalla;
    const antal = antalPerObjekt.get(k.objectKey) ?? 1;
    const nr = (delNr.get(k.objectKey) ?? 0) + 1;
    delNr.set(k.objectKey, nr);
    const namn = antal > 1 ? utFilnamn(`${k.objektNamn} del ${nr} av ${antal}`) : utFilnamn(k.objektNamn);
    try {
      filer.push({ namn, xml: rensaHpr(r.text, slutdag).xml });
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
    headers: { 'content-type': 'application/zip', 'content-disposition': disp(antalPerObjekt.size === 1 ? utFilnamn(raa[0].kalla.objektNamn).replace(/\.hpr$/, '.zip') : 'Skördardata.zip'), 'cache-control': 'no-store' },
  });
}
