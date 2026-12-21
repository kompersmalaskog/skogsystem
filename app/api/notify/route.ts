import { NextRequest, NextResponse } from 'next/server';
import { VAPID_PUBLIC_KEY, VAPID_SUBJECT, VAPID_SAKNAS, vapidPrivatNyckel } from '@/lib/push/vapid';
import { createClient } from '@supabase/supabase-js';
import { sparaNotiser } from '@/lib/notiser/inkorg';
import webpush from 'web-push';
import { kravRoll, ADMIN_ROLLER } from '@/lib/auth/server';

/**
 * POST /api/notify
 * Body: { medarbetare_id, title, body, url }
 * admin skickar till en medarbetare — mottagar-id är målet, inte identiteten.
 * (Var öppen: vem som helst kunde pusha till vilken förare som helst.)
 *
 * Skickar push till ALLA registrerade enheter för medarbetaren.
 * Raderar prenumerationer som returnerar 410/404 (enhet avregistrerad).
 * Uppdaterar last_used vid lyckat utskick.
 */


export async function POST(req: NextRequest) {
  const vakt = await kravRoll(ADMIN_ROLLER);
  if (!vakt.ok) return vakt.res;
  try {
    const vapidPrivate = vapidPrivatNyckel();
    if (!vapidPrivate) {
      return NextResponse.json(
        {
          ok: false,
          error: VAPID_SAKNAS,
        },
        { status: 500 },
      );
    }
    webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, vapidPrivate);

    const { medarbetare_id, title, body, url } = await req.json();
    if (!medarbetare_id) {
      return NextResponse.json({ ok: false, error: 'medarbetare_id krävs' }, { status: 400 });
    }

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
    );

    // Notislistan: en push som admin skickar för hand sparas också (best effort).
    await sparaNotiser(supabase, [{ medarbetare_id, typ: 'manuell', titel: title || 'Kompersmåla Skog', text: body || '', url: url || '/arbetsrapport' }]);

    const { data: subs, error } = await supabase
      .from('push_subscriptions')
      .select('id, subscription')
      .eq('medarbetare_id', medarbetare_id);

    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }
    if (!subs || subs.length === 0) {
      return NextResponse.json(
        { ok: false, error: 'Inga push-prenumerationer registrerade för medarbetaren' },
        { status: 404 },
      );
    }

    const payload = JSON.stringify({
      title: title || 'Kompersmåla Skog',
      body: body || '',
      url: url || '/arbetsrapport',
    });

    const skickat: string[] = [];
    const döda: string[] = [];
    const fel: { id: string; status?: number; message: string }[] = [];

    await Promise.all(
      subs.map(async (row: any) => {
        try {
          await webpush.sendNotification(row.subscription, payload);
          skickat.push(row.id);
        } catch (e: any) {
          if (e.statusCode === 410 || e.statusCode === 404) {
            döda.push(row.id);
          } else {
            fel.push({ id: row.id, status: e.statusCode, message: e.message || String(e) });
          }
        }
      }),
    );

    if (döda.length > 0) {
      await supabase.from('push_subscriptions').delete().in('id', döda);
    }
    if (skickat.length > 0) {
      await supabase
        .from('push_subscriptions')
        .update({ last_used: new Date().toISOString() })
        .in('id', skickat);
    }

    return NextResponse.json({
      ok: skickat.length > 0 || subs.length === döda.length,
      skickat: skickat.length,
      borttagna: döda.length,
      fel,
    });
  } catch (e: any) {
    console.error('Push notification error:', e);
    return NextResponse.json(
      { ok: false, error: e.message || String(e) },
      { status: 500 },
    );
  }
}
