-- Minimal efterbildning av prod: roller, auth.uid(), medarbetare, dim_maskin, inventarie_plats och am_kemikalie med prods RLS och trigger.
do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated; grant usage on schema public to anon, authenticated;
create table medarbetare (id uuid primary key, user_id uuid, roll text, maskin_id text, skyddsombud boolean default false);
create function aktuell_medarbetare_id() returns uuid language sql stable security definer set search_path = public
  as $$ select id from medarbetare where user_id = auth.uid() limit 1 $$;
create function ar_am_lasare() returns boolean language sql stable security definer set search_path = public
  as $$ select exists (select 1 from medarbetare where user_id = auth.uid() and (roll = 'admin' or skyddsombud)) $$;
create table dim_maskin (maskin_id text primary key, maskin_typ text, aktiv_till date);
create table inventarie_plats (id uuid primary key, namn text, maskin_id text, ansvarig_medarbetare_id uuid, aktiv boolean default true);
create table am_kemikalie (id uuid primary key, namn text, aktiv boolean not null default true, platser text[],
  skapad_tid timestamptz, skapad_av uuid, sdb_sokvag text, sdb_tid timestamptz, andrad_tid timestamptz, andrad_av uuid);
create function am_kemikalie_vakt() returns trigger language plpgsql security definer set search_path = public as $$
begin new.andrad_tid := now(); new.andrad_av := aktuell_medarbetare_id(); return new; end $$;
create trigger a_am_kemikalie_vakt before insert or update on am_kemikalie for each row execute function am_kemikalie_vakt();
alter table am_kemikalie enable row level security;
create policy las on am_kemikalie for select to authenticated using (aktuell_medarbetare_id() is not null);
create policy andra on am_kemikalie for update to authenticated using (ar_am_lasare()) with check (ar_am_lasare());
grant select, insert, update on am_kemikalie to authenticated;

insert into medarbetare values
 ('00000000-0000-0000-0000-0000000000a1','10000000-0000-0000-0000-0000000000a1','forare','R64428',false), -- Oskar, H8
 ('00000000-0000-0000-0000-0000000000a2','10000000-0000-0000-0000-0000000000a2','forare','A030353',false), -- annan förare
 ('00000000-0000-0000-0000-0000000000a3','10000000-0000-0000-0000-0000000000a3','admin',null,false);
insert into dim_maskin values ('R64428','Harvester',null),('A030353','Forwarder',null),('R64101','Harvester','2026-03-11'),('X','Truck',null);
insert into inventarie_plats values
 ('20000000-0000-0000-0000-000000000001','Oskars bil',null,'00000000-0000-0000-0000-0000000000a1',true),
 ('20000000-0000-0000-0000-000000000002','Hallen',null,null,true),
 ('20000000-0000-0000-0000-000000000003','Gammal',null,null,false),
 ('20000000-0000-0000-0000-000000000004','Hyttskåp','R64428',null,true);
insert into am_kemikalie (id, namn, platser) values
 ('30000000-0000-0000-0000-000000000001','Biohyd 46', array['plats:20000000-0000-0000-0000-000000000002']);
insert into am_kemikalie (id, namn, aktiv) values ('30000000-0000-0000-0000-000000000002','Borttagen', false);
