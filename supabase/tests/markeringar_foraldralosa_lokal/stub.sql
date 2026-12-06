-- Minsta möjliga stomme för migrationen: roller, auth.uid(), objekt, medarbetare, markeringar + raderingslogg + dess trigger (som i prod före migrationen).
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
do $$ begin create role service_role; exception when duplicate_object then null; end $$;
do $$ begin create role anon; exception when duplicate_object then null; end $$;
create schema if not exists auth;
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create table public.objekt (id uuid primary key default gen_random_uuid());
create table public.medarbetare (id uuid primary key default gen_random_uuid(), user_id uuid, roll text not null default 'forare', namn text);
create table public.objekt_yta_anteckning (objekt_id uuid, yta_nyckel text, text text, skapad_av uuid, uppdaterad_at timestamptz);
create function public.ar_admin() returns boolean language sql stable security definer as $$ select exists (select 1 from public.medarbetare where user_id = auth.uid() and roll = 'admin') $$;
create function public.korvy_min_medarbetare() returns uuid language sql stable security definer as $$ select id from public.medarbetare where user_id = auth.uid() limit 1 $$;
create table public.planering_markeringar (id uuid primary key default gen_random_uuid(), objekt_id uuid not null, marker_id text not null, typ text not null, data jsonb, unique (objekt_id, marker_id));
alter table public.planering_markeringar enable row level security;
create policy pm_alla on public.planering_markeringar for all to authenticated using (true) with check (true);
create table public.markering_delete_logg (logg_id bigserial primary key, markering_id uuid, objekt_id uuid, marker_id text, typ text, data jsonb, raderad_at timestamptz not null default now());
alter table public.markering_delete_logg enable row level security;
create or replace function public.logg_raderad_markering() returns trigger language plpgsql security definer set search_path to 'public' as $function$
begin
  begin
    insert into markering_delete_logg (markering_id, objekt_id, marker_id, typ, data) values (OLD.id, OLD.objekt_id, OLD.marker_id, OLD.typ, OLD.data);
  exception when others then null;
  end;
  return OLD;
end; $function$;
create trigger trg_logg_raderad_markering after delete on public.planering_markeringar for each row execute function public.logg_raderad_markering();
grant usage on schema public to authenticated, anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant execute on all functions in schema public to authenticated, anon;
