// SKICKA BILDEN TILL FÖRAREN — servern. ENDAST via /api/egenkontroll/skicka-forare, som börjar med kravRoll(ADMIN_ROLLER).
// Mottagaren avgörs HÄR, aldrig av klienten: maskinen måste ha kört inom 15 m före fotot (avvikelse_korspar_fore), och föraren
// är Opti/schemats förare då (forare_for_maskin). Klienten skickar bara vilken av maskinerna och raden.
import { sparaNotiser } from '@/lib/notiser/inkorg';
import webpush from 'web-push';
import type { SupabaseClient } from '@supabase/supabase-js';
import { VAPID_PUBLIC_KEY, VAPID_SUBJECT, vapidPrivatNyckel } from '@/lib/push/vapid';
import { bildUrl, skickaNotisText } from './egenkontrollSkicka';
import { FOTO_TEXT_MAX, rensaFotoText } from './egenkontrollFotoObs';
import { lasKontext } from './egenkontrollOrsak';
import { hamtaPunktForSkicka } from './egenkontroll';

export type SkickaIn = { punktId: string; maskinId: string; text: string };

export type SkickaUt =
  | { ok: true; id: string; forare: string; notiser: number }
  | { ok: false; status: number; fel: string };

const fornamn = (n: string | null | undefined) => (n ?? '').trim().split(/\s+/)[0] || null;

export function lasSkickaIn(v: unknown): SkickaIn | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  if (typeof o.punktId !== 'string' || typeof o.maskinId !== 'string' || typeof o.text !== 'string') return null;
  const text = rensaFotoText(o.text).trim();
  if (!/^[0-9a-f-]{36}$/i.test(o.punktId) || o.maskinId.length === 0 || o.maskinId.length > 60) return null;
  if (text.length === 0 || text.length > FOTO_TEXT_MAX) return null;
  return { punktId: o.punktId, maskinId: o.maskinId, text };
}

export async function skickaFotoTillForare(sb: SupabaseClient, inn: SkickaIn, avsandareId: string): Promise<SkickaUt> {
  const p = await hamtaPunktForSkicka(sb, inn.punktId);
  if (p.error) return { ok: false, status: 500, fel: p.error.message };
  // Punkten ligger kvar i telefonens kö (ingen täckning ute): ingen bild att skicka än.
  if (!p.data) return { ok: false, status: 409, fel: 'Fotot har inte kommit fram än. Försök igen när du har täckning.' };
  const punkt = p.data as { egenkontroll_id: string; kalla: string; status: string | null; lat: number | null; lng: number | null; besvarad: string | null };
  if (punkt.kalla !== 'observation' || (punkt.status !== 'bra' && punkt.status !== 'avvikelse')) {
    return { ok: false, status: 400, fel: 'Bara ett foto kan skickas.' };
  }
  if (punkt.lat == null || punkt.lng == null) return { ok: false, status: 400, fel: 'Fotot saknar plats.' };

  const r = await sb.from('egenkontroll').select('objekt_id').eq('id', punkt.egenkontroll_id).maybeSingle();
  if (r.error || !r.data) return { ok: false, status: 500, fel: r.error?.message ?? 'Rundan finns inte' };
  const objektId = (r.data as { objekt_id: string }).objekt_id;

  const fore = punkt.besvarad ?? new Date().toISOString();
  const spar = await sb.rpc('avvikelse_korspar_fore', { p_objekt: objektId, p_lat: punkt.lat, p_lng: punkt.lng, p_fore: fore, p_radie: 15 });
  if (spar.error) return { ok: false, status: 500, fel: spar.error.message };
  const traffar = ((spar.data as { traffar?: { maskin_id: string; roll: string; senaste: string }[] } | null)?.traffar) ?? [];
  const traff = traffar.find((t) => t.maskin_id === inn.maskinId && (t.roll === 'skordare' || t.roll === 'skotare'));
  if (!traff) return { ok: false, status: 400, fel: 'Maskinen körde inte här enligt körspåret.' };

  const f = await sb.rpc('forare_for_maskin', { p_maskin: inn.maskinId, p_tid: traff.senaste, p_registrerad: null });
  if (f.error) return { ok: false, status: 500, fel: f.error.message };
  const forareId = ((f.data as { forare_id: string | null }[] | null) ?? [])[0]?.forare_id ?? null;
  if (!forareId) return { ok: false, status: 422, fel: 'Vet inte vem som körde maskinen då.' };
  if (forareId === avsandareId) return { ok: false, status: 400, fel: 'Det var du som körde här.' };

  const [med, mask, obj, kont] = await Promise.all([
    sb.from('medarbetare').select('id, namn, roll').in('id', [forareId, avsandareId]),
    sb.from('dim_maskin').select('visningsnamn').eq('maskin_id', inn.maskinId).maybeSingle(),
    sb.from('objekt').select('namn').eq('id', objektId).maybeSingle(),
    sb.rpc('egenkontroll_orsak_kontext', { p_runda: punkt.egenkontroll_id, p_lat: punkt.lat, p_lng: punkt.lng, p_fore: fore }),
  ]);
  const personer = (med.data ?? []) as { id: string; namn: string | null; roll: string | null }[];
  const forare = personer.find((x) => x.id === forareId);
  if (!forare || forare.roll === 'maskin') return { ok: false, status: 422, fel: 'Vet inte vem som körde maskinen då.' };
  const avsandare = fornamn(personer.find((x) => x.id === avsandareId)?.namn) ?? 'Egenkontrollen';
  const kontext = lasKontext(kont.data);
  const kordeDatum = new Date(traff.senaste).toLocaleDateString('sv-SE', { timeZone: 'Europe/Stockholm' });

  const rad = {
    punkt_id: inn.punktId,
    egenkontroll_id: punkt.egenkontroll_id,
    forare_id: forareId,
    maskin_id: inn.maskinId,
    maskin_namn: (mask.data as { visningsnamn: string | null } | null)?.visningsnamn ?? null,
    korde_datum: kordeDatum,
    regn_mm: kontext?.regn?.mm ?? null,
    objekt_namn: (obj.data as { namn: string | null } | null)?.namn ?? null,
    omdome: punkt.status,
    text: inn.text,
    skickad_av: avsandareId,
  };
  const ins = await sb.from('egenkontroll_foto_skickad').insert(rad).select('id').single();
  if (ins.error) {
    if (ins.error.code === '23505') return { ok: false, status: 409, fel: `Bilden är redan skickad till ${fornamn(forare.namn) ?? 'föraren'}.` };
    return { ok: false, status: 500, fel: ins.error.message };
  }
  const id = (ins.data as { id: string }).id;

  let notiser = 0;
  try {
    const { title, body } = skickaNotisText({
      avsandare, text: inn.text, omdome: punkt.status as 'bra' | 'avvikelse',
      objektNamn: rad.objekt_namn, kordeDatum, regnMm: rad.regn_mm,
    });
    await sparaNotiser(sb, [{ medarbetare_id: forareId, typ: 'egenkontroll_bild', titel: title, text: body, url: bildUrl(id), kalla: `ek-bild:${id}` }]);
    notiser = await pushaTill(sb, forareId, { title, body, url: bildUrl(id), tag: `ek-bild-${id}` });
  } catch { /* sparat ändå — föraren ser bilden i appen */ }
  return { ok: true, id, forare: fornamn(forare.namn) ?? 'föraren', notiser };
}

/** Notis till personens egna enheter (aldrig en maskindator). Döda prenumerationer städas. */
async function pushaTill(sb: SupabaseClient, medarbetareId: string, msg: { title: string; body: string; url: string; tag: string }): Promise<number> {
  const privat = vapidPrivatNyckel();
  if (!privat) return 0;
  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, privat);
  const { data: subs, error } = await sb.from('push_subscriptions')
    .select('id, subscription').eq('medarbetare_id', medarbetareId).is('maskin_id', null);
  if (error || !subs) return 0;
  let skickat = 0;
  const doda: string[] = [];
  await Promise.all(subs.map(async (s: { id: string; subscription: webpush.PushSubscription }) => {
    try { await webpush.sendNotification(s.subscription, JSON.stringify(msg)); skickat++; }
    catch (e: unknown) {
      const kod = (e as { statusCode?: number })?.statusCode;
      if (kod === 410 || kod === 404) doda.push(s.id);
    }
  }));
  if (doda.length > 0) await sb.from('push_subscriptions').delete().in('id', doda);
  return skickat;
}
