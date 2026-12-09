-- Städar tre döda pg_cron-spår. Allt det här görs i stället av Vercel-cron (vercel.json), som skickar
-- Bearer CRON_SECRET; middleware släpper bara igenom det (eller en session), så pg_cron-vägen via net.http_post
-- gav 401 medan cron-loggen sa "succeeded".
--
-- 1. avtal-daily-notify (jobid 3, 06:05 UTC) anropade avtal_kör_notify(), som läser vault-secrets avtal_notify_url och
--    avtal_notify_secret. Ingen av dem finns i prod (vaulten har bara fortnox_sync_*), så funktionen gjorde RAISE NOTICE
--    och returnerade NULL varje dag. Ersatt av /api/avtal/notify-pamin (05:10 UTC).
-- 2. fortnox-nightly-sync (jobid 1, 02:00 UTC) gav en 401 per natt. Synken görs av Vercel-cron (fortnox_sync_state
--    visar ok 02:00 och 03:00). Funktionen fortnox_kör_sync() lämnas orörd — bara schemat tas bort.
-- 3. fordon_kör_notify() är föräldralös (inget jobb anropar den, inga vault-secrets). Ersatt av /api/fordon/notify-pamin.
--
-- Ångra: avtal: 20260422_avtal_notify_cron.sql; fortnox: schemalägg om med
--   select cron.schedule('fortnox-nightly-sync', '0 2 * * *', 'SELECT fortnox_kör_sync();');

DO $$
BEGIN
  PERFORM cron.unschedule('avtal-daily-notify');
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

DO $$
BEGIN
  PERFORM cron.unschedule('fortnox-nightly-sync');
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

DROP FUNCTION IF EXISTS public."avtal_kör_notify"();
DROP FUNCTION IF EXISTS public."fordon_kör_notify"();
