// Klockans och iPhone-appens enda rutt (säker hemkomst). Öppen utan session (middleware: API_UTAN_SESSION); enheten visar sin
// token (Authorization: Bearer, lib/hemkomst/klocka.ts). Alla svar har samma form: { ok, pass, server_tid } — appen ritar bara det.
//
//   GET                                   → pågående pass eller null (+ hembasen, för iPhone-appens zon)
//   POST  { hem_senast, lat?, lng? }      → Jag går ut (dagar utan maskin; med maskin startar passet av sig självt)
//   PATCH { handling, lat?, lng? }        →
//          'hemma'     Jag är hemma (knappen, eller iPhone-appen när föraren kommer in i hemzonen)
//          'forlang'   +1 timme
//          'allt_bra'  svar på "Allt bra?" (klockan frågar bara när föraren legat helt stilla i 3 minuter)
//          'sallskap'  Har sällskap: klockan frågar inte på en timme
//          'vakt'      klockans tysta livstecken medan den vaktar (flyttar serverns frist, 45 min)
//          'fragat'    klockan frågade "Allt bra?" (räknas och visas på /hemkomst)
//          'larm'      klockan: stilla 3 min och inget svar på 1 min → larm direkt
//          'borta'     iPhone-appen: föraren har gått från maskinen → klockan börjar vakta
//          'riskjobb'  ett tryck på klockan: farligt jobb → klockan börjar vakta
//          'motorsag'  ett tryck på klockan: Motorsåg → klockan börjar vakta
//          'tillbaka'  iPhone-appen: tillbaka vid maskinen, eller Klar → vakten slutar
//
// Larmet skickas ALDRIG härifrån — servern larmar när det är tyst (lib/hemkomst/larm.ts, cronen). Ett svar efter ett larm
// avblåser det: alla som fick larmet får veta (hemkomst_hemma).
import { NextRequest, NextResponse } from 'next/server';
import { klockansMedarbetare, serviceKlient } from '@/lib/hemkomst/klocka';
import { forlangd, giltigPosition, hemSenastFel, korHemSenast, larmGrans, nastaKontroll, passLage, startadAvFarligtJobb, type Pass } from '@/lib/hemkomst/regler';
import { HANDLINGAR, andringFor, type Handling } from '@/lib/hemkomst/handlingar';
import { HEMKOMST_HEMMA, HEMKOMST_LARM, koaTillMottagare } from '@/lib/hemkomst/larm';

export const dynamic = 'force-dynamic';

const UTAN_PASS_TIM = 4;

const KOLUMNER = 'id, medarbetare_id, startad_tid, hem_senast, avslutad_tid, larm_tid, larm_orsak, antal_fragor, senaste_lat, senaste_lng, senaste_pos_tid, senast_hord_tid, kalla, maskin_lat, maskin_lng, senaste_maskin_tid, kontroll_orsak, kontroll_start, kontroll_senast';

type PassRad = Pass & { maskin_lat: number | null; maskin_lng: number | null; senaste_maskin_tid: string | null };

type Plats = { lat: number; lng: number };
type Maskin = { lat: number; lng: number; tid: string } | null;
type Bas = { hem: Plats | null; maskin: Maskin };

function svar(pass: PassRad | null, bas: Bas, status = 200) {
  const nu = Date.now();
  const fran = pass && pass.maskin_lat != null && pass.maskin_lng != null && pass.senaste_maskin_tid
    ? { lat: pass.maskin_lat, lng: pass.maskin_lng, tid: pass.senaste_maskin_tid } : null;
  // Den färskaste av maskinens live-signal och det cronen sparade på passet.
  const maskin = bas.maskin && (!fran || Date.parse(bas.maskin.tid) >= Date.parse(fran.tid)) ? bas.maskin : fran;
  return NextResponse.json({
    ok: true,
    server_tid: new Date(nu).toISOString(),
    hem: bas.hem,
    maskin,
    pass: pass && {
      id: pass.id,
      kalla: pass.kalla ?? 'manuell',
      hem_senast: pass.hem_senast,
      larm_tid: new Date(larmGrans(pass)).toISOString(),
      lage: passLage(pass, nu),
      larm_har_gatt: !!pass.larm_tid,
      kontroll_orsak: pass.kontroll_orsak ?? null,
      kontroll_senast: pass.kontroll_senast ?? null,
    },
  }, { status });
}

const fel = (status: number, error: string) => NextResponse.json({ ok: false, error }, { status });

type Sb = ReturnType<typeof serviceKlient>;

async function pagaende(sb: Sb, medarbetareId: string) {
  return sb.from('hemkomst_pass').select(KOLUMNER).eq('medarbetare_id', medarbetareId).is('avslutad_tid', null).maybeSingle();
}

/**
 * Hembasen och maskinens senaste signal i dag (för iPhone-appens två zoner). Saknas hembasen kan appen inte stänga passet av sig
 * själv — då frågar den. Maskinen läses live (inte bara cronens kopia), så "har jag gått från maskinen?" jämförs mot där den står nu.
 */
async function bas(sb: Sb, medarbetareId: string): Promise<Bas> {
  const r = await sb.from('medarbetare').select('hem_lat, hem_lng, maskin_id').eq('id', medarbetareId).maybeSingle();
  const hem = giltigPosition(Number((r.data as any)?.hem_lat), Number((r.data as any)?.hem_lng));
  const maskinId = (r.data as any)?.maskin_id as string | null;
  if (!maskinId) return { hem, maskin: null };
  const idag = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm' }).format(new Date());
  const s = await sb.rpc('hemkomst_maskinsignal', { p_maskin_ids: [maskinId], p_datum: idag });
  const rad = ((s.data ?? []) as any[])[0];
  const pos = rad ? giltigPosition(rad.lat, rad.lng) : null;
  return { hem, maskin: rad && pos ? { ...pos, tid: rad.tid } : null };
}

function positionFalt(body: any, nu: string) {
  const pos = giltigPosition(body?.lat, body?.lng);
  return pos ? { senaste_lat: pos.lat, senaste_lng: pos.lng, senaste_pos_tid: nu } : {};
}

export async function GET(req: NextRequest) {
  const sb = serviceKlient();
  const med = await klockansMedarbetare(sb, req.headers.get('authorization'));
  if (!med) return fel(401, 'Inte kopplad');
  const [r, b] = await Promise.all([pagaende(sb, med.id), bas(sb, med.id)]);
  if (r.error) return fel(500, 'Kunde inte läsas');
  if (r.data) await sb.from('hemkomst_pass').update({ senast_hord_tid: new Date().toISOString() }).eq('id', (r.data as PassRad).id);
  return svar((r.data as PassRad | null) ?? null, b);
}

export async function POST(req: NextRequest) {
  const sb = serviceKlient();
  const med = await klockansMedarbetare(sb, req.headers.get('authorization'));
  if (!med) return fel(401, 'Inte kopplad');
  const body = await req.json().catch(() => null);
  const nu = Date.now();
  const tidFel = hemSenastFel(body?.hem_senast, nu);
  if (tidFel) return fel(400, tidFel);
  const b = await bas(sb, med.id);

  // Pågår redan ett pass svarar vi med det — ett nytt tryck får aldrig tyst avsluta ett pass som kan vara ett riktigt larm.
  const finns = await pagaende(sb, med.id);
  if (finns.error) return fel(500, 'Kunde inte startas. Försök igen.');
  if (finns.data) return svar(finns.data as PassRad, b);

  const nuIso = new Date(nu).toISOString();
  const ins = await sb.from('hemkomst_pass').insert({
    medarbetare_id: med.id, kalla: 'manuell', startad_tid: nuIso, hem_senast: new Date(Date.parse(body.hem_senast)).toISOString(), senast_hord_tid: nuIso,
    ...positionFalt(body, nuIso),
  }).select(KOLUMNER).single();
  if (ins.error) {
    // Två tryck samtidigt: det unika indexet tar det andra → svara med det som pågår.
    if (ins.error.code === '23505') { const r = await pagaende(sb, med.id); if (r.data) return svar(r.data as PassRad, b); }
    return fel(500, 'Kunde inte startas. Försök igen.');
  }
  return svar(ins.data as PassRad, b, 201);
}

export async function PATCH(req: NextRequest) {
  const sb = serviceKlient();
  const med = await klockansMedarbetare(sb, req.headers.get('authorization'));
  if (!med) return fel(401, 'Inte kopplad');
  const body = await req.json().catch(() => null);
  const handling = body?.handling as Handling;
  if (!HANDLINGAR.includes(handling)) return fel(400, 'Okänd handling');

  const [r, b] = await Promise.all([pagaende(sb, med.id), bas(sb, med.id)]);
  if (r.error) return fel(500, 'Kunde inte sparas. Försök igen.');
  let pass = r.data as PassRad | null;
  // Motorsåg, farligt jobb eller ett larm från klockan utan pass (dag utan maskin): ett pass startas, Hem senast om 4 timmar.
  // Ett larm får aldrig falla för att inget pass fanns.
  if (!pass && (handling === 'motorsag' || handling === 'riskjobb' || handling === 'larm' || handling === 'borta')) {
    const nuIso = new Date().toISOString();
    const ins = await sb.from('hemkomst_pass').insert({
      medarbetare_id: med.id, kalla: 'manuell', startad_tid: nuIso, senast_hord_tid: nuIso,
      hem_senast: new Date(Date.now() + UTAN_PASS_TIM * 3600_000).toISOString(),
    }).select(KOLUMNER).single();
    if (ins.error && ins.error.code !== '23505') return fel(500, 'Kunde inte sparas. Försök igen.');
    pass = ins.data ? (ins.data as PassRad) : ((await pagaende(sb, med.id)).data as PassRad | null);
  }
  // Inget pågår (redan hemma, eller tryckt två gånger): det är svaret, inget fel.
  if (!pass) return svar(null, b);

  const nu = Date.now();
  const nuIso = new Date(nu).toISOString();
  // Klar efter Farligt jobb som själv startade passet: hela passet är slut (ingen hemtid som ingen bett om).
  const avslutar = handling === 'hemma' || (handling === 'tillbaka' && startadAvFarligtJobb(pass));
  const andring: Record<string, unknown> = {
    senast_hord_tid: nuIso, ...positionFalt(body, nuIso), ...andringFor(avslutar ? 'hemma' : handling, pass, nu),
  };
  // Bil på väg: Hem senast följer med framåt, så att ingen larmas medan föraren kör hem.
  if (handling === 'kor') {
    const pos = giltigPosition(body?.lat, body?.lng);
    const ny = pos && b.hem ? korHemSenast(pass, pos, b.hem, nu) : null;
    if (ny) andring.hem_senast = ny;
  }
  // Ett svar från föraren efter ett larm är över larmet: frågorna och fristen börjar om (larmar igen om hen tystnar på nytt).
  // 'borta'/'tillbaka' kommer från telefonen, inte från föraren — de avblåser aldrig ett larm.
  const svarFranForaren = handling === 'hemma' || handling === 'forlang' || handling === 'allt_bra' || handling === 'sallskap' || handling === 'riskjobb' || handling === 'motorsag';
  // Klockans larm när ett larm redan gått: inget nytt (en gång per larm).
  if (handling === 'larm' && pass.larm_tid) return svar(pass, b);
  if (pass.larm_tid && svarFranForaren && handling !== 'hemma') {
    andring.larm_tid = null;
    andring.larm_orsak = null;
    if (pass.kontroll_orsak && !andring.kontroll_senast) andring.kontroll_senast = nastaKontroll(nu);
    if (Date.parse(pass.hem_senast) <= nu && !andring.hem_senast) andring.hem_senast = forlangd(pass.hem_senast, nu);
  }

  const upd = await sb.from('hemkomst_pass').update(andring).eq('id', pass.id).is('avslutad_tid', null).select(KOLUMNER).maybeSingle();
  if (upd.error) return fel(500, 'Kunde inte sparas. Försök igen.');
  const ny = (upd.data as PassRad | null) ?? null;

  // Klockans larm går ut direkt — inte efter nästa cron. Larmet får aldrig falla för att kön inte gick att skriva: då larmar cronen
  // ändå (larm_tid är satt, men byggHemkomstNotis kräver en rad — därför loggas felet högt).
  if (handling === 'larm' && ny) {
    const k = await koaTillMottagare(sb, ny, HEMKOMST_LARM);
    if (k.fel) console.error('[hemkomst] LARM från klockan kunde inte köas:', k.fel);
  }

  // Har larmet gått får alla som fick det veta att föraren har svarat. Ett fel här får aldrig göra svaret ogjort.
  if (pass.larm_tid && ny && svarFranForaren) {
    const k = await koaTillMottagare(sb, ny, HEMKOMST_HEMMA, nuIso);
    if (k.fel) console.error('[hemkomst] svar efter larm:', k.fel);
  }
  return svar(avslutar ? null : ny, b);
}
