-- Minsta möjliga stomme av prod för provet: auth.uid(), rollerna, objekt, medarbetare och rättighetsfunktionerna.
-- Körs bara mot en LOKAL databas (kor.sh), aldrig mot prod.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if;
end $$;
create schema if not exists auth;
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
grant usage on schema auth to authenticated;
grant execute on function auth.uid() to authenticated;
create table if not exists public.medarbetare (id uuid primary key, user_id uuid, roll text);
create table if not exists public.objekt (id uuid primary key default gen_random_uuid(), namn text, markagare text);
grant select on public.medarbetare, public.objekt to authenticated;
create or replace function public.ar_admin() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from medarbetare where user_id = auth.uid() and roll = 'admin') $$;
create or replace function public.ar_maskinkonto() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from medarbetare where user_id = auth.uid() and roll = 'maskin') $$;
create or replace function public.korvy_min_medarbetare() returns uuid language sql stable security definer set search_path = public as $$
  select id from medarbetare where user_id = auth.uid() limit 1 $$;
grant execute on function public.ar_admin(), public.ar_maskinkonto(), public.korvy_min_medarbetare() to authenticated;
