// Push till EN medarbetares registrerade enheter, direkt från servern.
//
// Varför finns den: cron-rutter (t.ex. /api/fordon/notify-pamin) anropade förut /api/notify med fetch. Den rutten kräver en
// inloggad admin och middleware släpper bara igenom en bearer (CRON_SECRET/IMPORT_SECRET) — fetchen bar ingetdera, så svaret
// var alltid 401 och ingen push gick någonsin ut. Här finns ingen mellanrutt: servern signerar och skickar själv.
//
// Samma regler som /api/notify: alla enheter för medarbetaren, döda prenumerationer (410/404) städas, last_used uppdateras.
import webpush from 'web-push';
import type { SupabaseClient } from '@supabase/supabase-js';
import { VAPID_PUBLIC_KEY, VAPID_SAKNAS, VAPID_SUBJECT, vapidPrivatNyckel } from '@/lib/push/vapid';
import { sparaNotiser } from '@/lib/notiser/inkorg';

export type PushMeddelande = { title: string; body: string; url: string; tag?: string };

/** Notislistan: vilken sorts notis det är och (valfritt) en nyckel så samma utskick inte sparas två gånger. */
export type InkorgInfo = { typ: string; kalla?: string | null };

export type PushUtfall = {
  /** Minst en enhet fick pushen. */
  ok: boolean;
  skickat: number;
  borttagna: number;
  /** Varför det inte gick (ingen nyckel, inga enheter, alla misslyckades) — null när ok. */
  fel: string | null;
};

export async function skickaPushTillMedarbetare(sb: SupabaseClient, medarbetareId: string, msg: PushMeddelande, inkorg?: InkorgInfo): Promise<PushUtfall> {
  const privat = vapidPrivatNyckel();
  if (!privat) return { ok: false, skickat: 0, borttagna: 0, fel: VAPID_SAKNAS };
  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, privat);

  // Notislistan: sparas när anroparen säger vad det är (inkorg), också om ingen enhet nås. Best effort.
  if (inkorg) await sparaNotiser(sb, [{ medarbetare_id: medarbetareId, typ: inkorg.typ, titel: msg.title, text: msg.body, url: msg.url, kalla: inkorg.kalla ?? null }]);

  const { data: subs, error } = await sb.from('push_subscriptions').select('id, subscription').eq('medarbetare_id', medarbetareId);
  if (error) return { ok: false, skickat: 0, borttagna: 0, fel: error.message };
  if (!subs || subs.length === 0) return { ok: false, skickat: 0, borttagna: 0, fel: 'Inga push-prenumerationer registrerade' };

  const payload = JSON.stringify(msg);
  const skickade: string[] = [];
  const doda: string[] = [];
  let sistaFel: string | null = null;
  await Promise.all(subs.map(async (rad: { id: string; subscription: webpush.PushSubscription }) => {
    try {
      await webpush.sendNotification(rad.subscription, payload);
      skickade.push(rad.id);
    } catch (e: unknown) {
      const kod = (e as { statusCode?: number })?.statusCode;
      if (kod === 410 || kod === 404) doda.push(rad.id);
      else sistaFel = (e as { message?: string })?.message || String(e);
    }
  }));

  if (doda.length > 0) await sb.from('push_subscriptions').delete().in('id', doda);
  if (skickade.length > 0) await sb.from('push_subscriptions').update({ last_used: new Date().toISOString() }).in('id', skickade);

  return {
    ok: skickade.length > 0,
    skickat: skickade.length,
    borttagna: doda.length,
    fel: skickade.length > 0 ? null : (sistaFel ?? 'Alla prenumerationer var döda'),
  };
}
