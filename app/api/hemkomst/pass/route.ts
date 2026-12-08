// Klockans och iPhone-appens enda rutt (säker hemkomst). Öppen utan session (middleware: API_UTAN_SESSION); enheten visar sin
// token (Authorization: Bearer, lib/hemkomst/klocka.ts). Alla svar har samma form: { ok, pass, server_tid } — appen ritar bara det.
//
//   GET                                   → pågående pass eller null (+ hembasen, för iPhone-appens zon)
//   POST  { hem_senast, lat?, lng? }      → Jag går ut (dagar utan maskin; med maskin startar passet av sig självt)
//   PATCH { handling, lat?, lng? }        →
//          'hemma'     Jag är hemma (knappen, eller iPhone-appen när föraren kommer in i hemzonen)
//          'forlang'   +1 timme
//          'allt_bra'  svar på "Allt bra?" (nästa fråga om 20 min)
//          'sallskap'  Har sällskap: inga frågor på en timme
//          'borta'     iPhone-appen: föraren har gått från maskinen → frågorna börjar
//          'riskjobb'  ett tryck på klockan: farligt jobb → frågorna börjar (var 20:e minut)
//          'motorsag'  ett tryck på klockan: Motorsåg → frågorna börjar (var 15:e minut)
//          'tillbaka'  iPhone-appen: tillbaka vid maskinen, eller Klar med det farliga jobbet → frågorna slutar
//
// Larmet skickas ALDRIG härifrån — servern larmar när det är tyst (lib/hemkomst/larm.ts, cronen). Ett svar efter ett larm
// avblåser det: alla som fick larmet får veta (hemkomst_hemma).
import { NextRequest, NextResponse } from 'next/server';
import { klockansMedarbetare, serviceKlient } from '@/lib/hemkomst/klocka';
import { forlangd, giltigPosition, hemSenastFel, larmGrans, nastaKontroll, passLage, type Pass } from '@/lib/hemkomst/regler';
import { HANDLINGAR, andringFor, type Handling } from '@/lib/hemkomst/handlingar';
import { HEMKOMST_HEMMA, koaTillMottagare } from '@/lib/hemkomst/larm';

export const dynamic = 'force-dynamic';

const KOLUMNER = 'id, medarbetare_id, startad_tid, hem_senast, avslutad_tid, larm_tid, senaste_lat, senaste_lng, senaste_pos_tid, senast_hord_tid, kalla, maskin_lat, maskin_lng, senaste_maskin_tid, kontroll_orsak, kontroll_start, kontroll_senast';

type PassRad = Pass & { maskin_lat: number | null; maskin_lng: number | null; senaste_maskin_tid: string | null };

function svar(pass: PassRad | null, hem: { lat: number; lng: number } | null, status = 200) {
  const nu = Date.now();
  return NextResponse.json({
    ok: true,
    server_tid: new Date(nu).toISOString(),
    hem,
    pass: pass && {
      id: pass.id,
      kalla: pass.kalla ?? 'manuell',
      hem_senast: pass.hem_senast,
      larm_tid: new Date(larmGrans(pass)).toISOString(),
      lage: passLage(pass, nu),
      larm_har_gatt: !!pass.larm_tid,
      kontroll_orsak: pass.kontroll_orsak ?? null,
      kontroll_senast: pass.kontroll_senast ?? null,
      maskin: pass.maskin_lat != null && pass.maskin_lng != null ? { lat: pass.maskin_lat, lng: pass.maskin_lng, tid: pass.senaste_maskin_tid } : null,
    },
  }, { status });
}

const fel = (status: number, error: string) => NextResponse.json({ ok: false, error }, { status });

type Sb = ReturnType<typeof serviceKlient>;

async function pagaende(sb: Sb, medarbetareId: string) {
  return sb.from('hemkomst_pass').select(KOLUMNER).eq('medarbetare_id', medarbetareId).is('avslutad_tid', null).maybeSingle();
}

/** Hembasen (för iPhone-appens zon). Saknas den kan appen inte stänga passet av sig själv — då frågar den. */
async function hembas(sb: Sb, medarbetareId: string): Promise<{ lat: number; lng: number } | null> {
  const r = await sb.from('medarbetare').select('hem_lat, hem_lng').eq('id', medarbetareId).maybeSingle();
  const lat = Number((r.data as any)?.hem_lat), lng = Number((r.data as any)?.hem_lng);
  return giltigPosition(lat, lng);
}

function positionFalt(body: any, nu: string) {
  const pos = giltigPosition(body?.lat, body?.lng);
  return pos ? { senaste_lat: pos.lat, senaste_lng: pos.lng, senaste_pos_tid: nu } : {};
}

export async function GET(req: NextRequest) {
  const sb = serviceKlient();
  const med = await klockansMedarbetare(sb, req.headers.get('authorization'));
  if (!med) return fel(401, 'Inte kopplad');
  const [r, hem] = await Promise.all([pagaende(sb, med.id), hembas(sb, med.id)]);
  if (r.error) return fel(500, 'Kunde inte läsas');
  if (r.data) await sb.from('hemkomst_pass').update({ senast_hord_tid: new Date().toISOString() }).eq('id', (r.data as PassRad).id);
  return svar((r.data as PassRad | null) ?? null, hem);
}

export async function POST(req: NextRequest) {
  const sb = serviceKlient();
  const med = await klockansMedarbetare(sb, req.headers.get('authorization'));
  if (!med) return fel(401, 'Inte kopplad');
  const body = await req.json().catch(() => null);
  const nu = Date.now();
  const tidFel = hemSenastFel(body?.hem_senast, nu);
  if (tidFel) return fel(400, tidFel);
  const hem = await hembas(sb, med.id);

  // Pågår redan ett pass svarar vi med det — ett nytt tryck får aldrig tyst avsluta ett pass som kan vara ett riktigt larm.
  const finns = await pagaende(sb, med.id);
  if (finns.error) return fel(500, 'Kunde inte startas. Försök igen.');
  if (finns.data) return svar(finns.data as PassRad, hem);

  const nuIso = new Date(nu).toISOString();
  const ins = await sb.from('hemkomst_pass').insert({
    medarbetare_id: med.id, kalla: 'manuell', startad_tid: nuIso, hem_senast: new Date(Date.parse(body.hem_senast)).toISOString(), senast_hord_tid: nuIso,
    ...positionFalt(body, nuIso),
  }).select(KOLUMNER).single();
  if (ins.error) {
    // Två tryck samtidigt: det unika indexet tar det andra → svara med det som pågår.
    if (ins.error.code === '23505') { const r = await pagaende(sb, med.id); if (r.data) return svar(r.data as PassRad, hem); }
    return fel(500, 'Kunde inte startas. Försök igen.');
  }
  return svar(ins.data as PassRad, hem, 201);
}

export async function PATCH(req: NextRequest) {
  const sb = serviceKlient();
  const med = await klockansMedarbetare(sb, req.headers.get('authorization'));
  if (!med) return fel(401, 'Inte kopplad');
  const body = await req.json().catch(() => null);
  const handling = body?.handling as Handling;
  if (!HANDLINGAR.includes(handling)) return fel(400, 'Okänd handling');

  const [r, hem] = await Promise.all([pagaende(sb, med.id), hembas(sb, med.id)]);
  if (r.error) return fel(500, 'Kunde inte sparas. Försök igen.');
  const pass = r.data as PassRad | null;
  // Inget pågår (redan hemma, eller tryckt två gånger): det är svaret, inget fel.
  if (!pass) return svar(null, hem);

  const nu = Date.now();
  const nuIso = new Date(nu).toISOString();
  const andring: Record<string, unknown> = { senast_hord_tid: nuIso, ...positionFalt(body, nuIso), ...andringFor(handling, pass, nu) };
  // Ett svar från föraren efter ett larm är över larmet: frågorna och fristen börjar om (larmar igen om hen tystnar på nytt).
  // 'borta'/'tillbaka' kommer från telefonen, inte från föraren — de avblåser aldrig ett larm.
  const svarFranForaren = handling === 'hemma' || handling === 'forlang' || handling === 'allt_bra' || handling === 'sallskap' || handling === 'riskjobb' || handling === 'motorsag';
  if (pass.larm_tid && svarFranForaren && handling !== 'hemma') {
    andring.larm_tid = null;
    if (pass.kontroll_orsak && !andring.kontroll_senast) andring.kontroll_senast = nastaKontroll(nu, pass.kontroll_orsak);
    if (Date.parse(pass.hem_senast) <= nu && !andring.hem_senast) andring.hem_senast = forlangd(pass.hem_senast, nu);
  }

  const upd = await sb.from('hemkomst_pass').update(andring).eq('id', pass.id).is('avslutad_tid', null).select(KOLUMNER).maybeSingle();
  if (upd.error) return fel(500, 'Kunde inte sparas. Försök igen.');
  const ny = (upd.data as PassRad | null) ?? null;

  // Har larmet gått får alla som fick det veta att föraren har svarat. Ett fel här får aldrig göra svaret ogjort.
  if (pass.larm_tid && ny && svarFranForaren) {
    const k = await koaTillMottagare(sb, ny, HEMKOMST_HEMMA, nuIso);
    if (k.fel) console.error('[hemkomst] svar efter larm:', k.fel);
  }
  return svar(handling === 'hemma' ? null : ny, hem);
}
