-- Tillägg till stubben i ../forare_fran_opti_lokal/stub.sql: det migrationen 20261201190000 behöver (auth, objekt, produktion, RLS-hjälpare).
create schema if not exists auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
alter table medarbetare add column if not exists user_id uuid;
create table objekt (id uuid primary key);
create table fakt_produktion (id serial primary key, datum date, maskin_id text, operator_id text, objekt_id text);
create function korvy_min_medarbetare() returns uuid language sql stable security definer as $$ select id from medarbetare where user_id = auth.uid() limit 1 $$;
create function ar_admin() returns boolean language sql stable security definer as $$ select exists (select 1 from medarbetare where user_id = auth.uid() and roll = 'admin') $$;
