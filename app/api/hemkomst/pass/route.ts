// Klockans enda rutt (säker hemkomst). Öppen utan session (middleware: API_UTAN_SESSION); klockan visar sin token
// (Authorization: Bearer, lib/hemkomst/klocka.ts). Alla svar har samma form: { ok, pass, server_tid } — klockan ritar bara det.
//
//   GET                                   → pågående pass eller null
//   POST  { hem_senast, lat?, lng? }      → Jag går ut
//   PATCH { handling, lat?, lng? }        → 'hemma' (Jag är hemma) · 'forlang' (+1 timme) · 'allt_bra' (svar på påminnelsen)
//
// Larmet skickas ALDRIG härifrån — servern larmar när klockan är tyst (lib/hemkomst/larm.ts, cronen).
import { NextRequest, NextResponse } from 'next/server';
import { klockansMedarbetare, serviceKlient } from '@/lib/hemkomst/klocka';
import { forlangd, giltigPosition, hemSenastFel, larmTid, passLage, type Pass } from '@/lib/hemkomst/regler';
import { HEMKOMST_HEMMA, koaTillMottagare } from '@/lib/hemkomst/larm';

export const dynamic = 'force-dynamic';

const KOLUMNER = 'id, medarbetare_id, startad_tid, hem_senast, avslutad_tid, larm_tid, senaste_lat, senaste_lng, senaste_pos_tid, senast_hord_tid';

function svar(pass: Pass | null, status = 200) {
  const nu = Date.now();
  return NextResponse.json({
    ok: true,
    server_tid: new Date(nu).toISOString(),
    pass: pass && {
      id: pass.id,
      hem_senast: pass.hem_senast,
      larm_tid: new Date(larmTid(pass.hem_senast)).toISOString(),
      lage: passLage(pass, nu),
      larm_har_gatt: !!pass.larm_tid,
    },
  }, { status });
}

const fel = (status: number, error: string) => NextResponse.json({ ok: false, error }, { status });

async function pagaende(sb: ReturnType<typeof serviceKlient>, medarbetareId: string) {
  return sb.from('hemkomst_pass').select(KOLUMNER).eq('medarbetare_id', medarbetareId).is('avslutad_tid', null).maybeSingle();
}

function positionFalt(body: any, nu: string) {
  const pos = giltigPosition(body?.lat, body?.lng);
  return pos ? { senaste_lat: pos.lat, senaste_lng: pos.lng, senaste_pos_tid: nu } : {};
}

export async function GET(req: NextRequest) {
  const sb = serviceKlient();
  const med = await klockansMedarbetare(sb, req.headers.get('authorization'));
  if (!med) return fel(401, 'Klockan är inte kopplad');
  const r = await pagaende(sb, med.id);
  if (r.error) return fel(500, 'Kunde inte läsas');
  if (r.data) await sb.from('hemkomst_pass').update({ senast_hord_tid: new Date().toISOString() }).eq('id', (r.data as Pass).id);
  return svar((r.data as Pass | null) ?? null);
}

export async function POST(req: NextRequest) {
  const sb = serviceKlient();
  const med = await klockansMedarbetare(sb, req.headers.get('authorization'));
  if (!med) return fel(401, 'Klockan är inte kopplad');
  const body = await req.json().catch(() => null);
  const nu = Date.now();
  const tidFel = hemSenastFel(body?.hem_senast, nu);
  if (tidFel) return fel(400, tidFel);

  // Pågår redan ett pass svarar vi med det — ett nytt tryck får aldrig tyst avsluta ett pass som kan vara ett riktigt larm.
  const finns = await pagaende(sb, med.id);
  if (finns.error) return fel(500, 'Kunde inte startas. Försök igen.');
  if (finns.data) return svar(finns.data as Pass);

  const nuIso = new Date(nu).toISOString();
  const ins = await sb.from('hemkomst_pass').insert({
    medarbetare_id: med.id, startad_tid: nuIso, hem_senast: new Date(Date.parse(body.hem_senast)).toISOString(), senast_hord_tid: nuIso,
    ...positionFalt(body, nuIso),
  }).select(KOLUMNER).single();
  if (ins.error) {
    // Två tryck samtidigt: det unika indexet tar det andra → svara med det som pågår.
    if (ins.error.code === '23505') { const r = await pagaende(sb, med.id); if (r.data) return svar(r.data as Pass); }
    return fel(500, 'Kunde inte startas. Försök igen.');
  }
  return svar(ins.data as Pass, 201);
}

export async function PATCH(req: NextRequest) {
  const sb = serviceKlient();
  const med = await klockansMedarbetare(sb, req.headers.get('authorization'));
  if (!med) return fel(401, 'Klockan är inte kopplad');
  const body = await req.json().catch(() => null);
  const handling = body?.handling;
  if (handling !== 'hemma' && handling !== 'forlang' && handling !== 'allt_bra') return fel(400, 'Okänd handling');

  const r = await pagaende(sb, med.id);
  if (r.error) return fel(500, 'Kunde inte sparas. Försök igen.');
  const pass = r.data as Pass | null;
  // Inget pågår (redan hemma, eller tryckt två gånger): det är svaret, inget fel.
  if (!pass) return svar(null);

  const nu = Date.now();
  const nuIso = new Date(nu).toISOString();
  const andring: Record<string, unknown> = { senast_hord_tid: nuIso, ...positionFalt(body, nuIso) };
  if (handling === 'hemma') andring.avslutad_tid = nuIso;
  if (handling === 'forlang') andring.hem_senast = forlangd(pass.hem_senast, nu);
  // Svarar föraren efter ett larm med +1 timme är larmet över och en NY frist börjar: larmar igen om hen tystnar på nytt.
  if (handling === 'forlang' && pass.larm_tid) andring.larm_tid = null;

  const upd = await sb.from('hemkomst_pass').update(andring).eq('id', pass.id).is('avslutad_tid', null).select(KOLUMNER).maybeSingle();
  if (upd.error) return fel(500, 'Kunde inte sparas. Försök igen.');
  const ny = (upd.data as Pass | null) ?? null;

  // Har larmet gått får alla som fick det veta att föraren har svarat (hemma, eller ny tid). Ett fel här får aldrig göra svaret ogjort.
  if (pass.larm_tid && ny && (handling === 'hemma' || handling === 'forlang')) {
    const k = await koaTillMottagare(sb, ny, HEMKOMST_HEMMA, nuIso);
    if (k.fel) console.error('[hemkomst] hemma efter larm:', k.fel);
  }
  return svar(handling === 'hemma' ? null : ny);
}
