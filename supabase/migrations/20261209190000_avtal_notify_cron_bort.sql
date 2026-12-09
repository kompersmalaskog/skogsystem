-- Tar bort det döda pg_cron-jobbet för avtalspåminnelser.
--
-- avtal-daily-notify (jobid 3, 06:05 UTC) anropade avtal_kör_notify(), som läser vault-secrets avtal_notify_url och
-- avtal_notify_secret. Ingen av dem finns i prod (vaulten har bara fortnox_sync_*), så funktionen gjorde RAISE NOTICE och
-- returnerade NULL varje dag — cron-loggen sa ändå "succeeded". Och även med secrets hade middleware svarat 401: den
-- släpper bara igenom Bearer CRON_SECRET/IMPORT_SECRET.
--
-- Påminnelsen körs i stället av Vercel-cron (vercel.json: /api/avtal/notify-pamin, 05:10 UTC).
--
-- Ångra: kör 20260422_avtal_notify_cron.sql igen (det återskapar funktionen och jobbet).

DO $$
BEGIN
  PERFORM cron.unschedule('avtal-daily-notify');
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

DROP FUNCTION IF EXISTS public."avtal_kör_notify"();

-- Kvitto: avtal-daily-notify ska vara borta.
select jobid, jobname, active from cron.job order by jobid;
