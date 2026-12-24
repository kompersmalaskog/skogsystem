-- Stomme som prod före migrationen (kolumner, rättigheter och policy lästa ur prod 2026-12-24). 20261206164154 körs ovanpå (radera_markering, logg).
do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
do $$ begin create role service_role nologin bypassrls; exception when duplicate_object then null; end $$;
do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
alter role service_role bypassrls;
create schema if not exists auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create table public.objekt (id uuid primary key);
create table public.medarbetare (id uuid primary key, user_id uuid, roll text default 'förare', namn text, aktiv boolean default true);
create table public.objekt_yta_anteckning (objekt_id uuid, yta_nyckel text, text text, skapad_av uuid, uppdaterad_at timestamptz);
create function public.ar_admin() returns boolean language sql stable security definer set search_path = public as $$ select exists (select 1 from medarbetare where user_id = auth.uid() and roll = 'admin') $$;
create function public.korvy_min_medarbetare() returns uuid language sql stable security definer set search_path = public as $$ select id from medarbetare where user_id = auth.uid() limit 1 $$;
create table public.planering_markeringar (
  id uuid primary key default gen_random_uuid(), objekt_id uuid not null references public.objekt(id) on delete cascade, marker_id text not null,
  typ text not null check (typ in ('symbol', 'linje', 'zon', 'pil')), data jsonb not null, created_at timestamptz default now(), unique (objekt_id, marker_id));
alter table public.planering_markeringar enable row level security;
create policy "Anon full access" on public.planering_markeringar for all to authenticated using (true) with check (true);
create table public.markering_delete_logg (logg_id bigserial primary key, markering_id uuid, objekt_id uuid, marker_id text, typ text, data jsonb, raderad_at timestamptz not null default now());
alter table public.markering_delete_logg enable row level security;
create function public.logg_raderad_markering() returns trigger language plpgsql security definer set search_path = public as $$ begin return old; end $$;
create trigger trg_logg_raderad_markering after delete on public.planering_markeringar for each row execute function public.logg_raderad_markering();
grant usage on schema public, auth to anon, authenticated, service_role;
grant select, insert, update, delete on public.planering_markeringar to authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
grant execute on function public.ar_admin(), public.korvy_min_medarbetare() to authenticated, service_role;
