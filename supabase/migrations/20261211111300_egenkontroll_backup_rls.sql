-- Fem säkerhetskopior av egenkontrollerna (2026-12-01) saknade RLS: med appens
-- publika anon-nyckel kunde vem som helst läsa dem (Supabase-advisorn
-- "rls_disabled_in_public"). Samma regel som övriga backup-tabeller:
-- policyn backup_admin_only = bara admin. Service-rollen påverkas inte.
-- Martin 2026-12-11: "kör på det". Körd i prod 2026-12-11 (version 20261211111300).
do $$
declare t text;
begin
  foreach t in array array[
    'egenkontroll_backup_20261201',
    'egenkontroll_punkt_backup_20261201',
    'egenkontroll_foto_backup_20261201',
    'egenkontroll_notering_backup_20261201',
    'egenkontroll_stickprov_backup_20261201'
  ] loop
    if to_regclass('public.' || t) is not null then
      execute format('alter table public.%I enable row level security', t);
      execute format('drop policy if exists backup_admin_only on public.%I', t);
      execute format('create policy backup_admin_only on public.%I for all to authenticated using (ar_admin()) with check (ar_admin())', t);
    end if;
  end loop;
end $$;
