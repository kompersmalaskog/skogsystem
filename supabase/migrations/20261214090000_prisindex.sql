-- Prisindex: priset mot kund följer Skogsmaskinindex (Martin 2026-12-14).
-- Värdena skrivs in för hand varje månad ur prenumerationen (transportindex.se).
-- Bara admin — samma som all ekonomi.
create table if not exists public.index_varde (
  serie   text not null,
  manad   date not null check (extract(day from manad) = 1),
  varde   numeric(10,2) not null check (varde > 0),
  skapad  timestamptz not null default now(),
  primary key (serie, manad)
);
create table if not exists public.index_avtal (
  id        uuid primary key default gen_random_uuid(),
  namn      text not null,
  kund      text,
  serie     text not null,
  enhet     text not null default 'kr per timme',
  baspris   numeric(12,2) not null check (baspris > 0),
  basmanad  date not null check (extract(day from basmanad) = 1),
  aktiv     boolean not null default true,
  skapad    timestamptz not null default now()
);

do $$ declare t text; begin
  foreach t in array array['index_varde','index_avtal'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_admin', t);
    execute format('create policy %I on public.%I for all to authenticated using (ar_admin()) with check (ar_admin())', t || '_admin', t);
    execute format('drop policy if exists maskinkonto_nekar on public.%I', t);
    execute format('create policy maskinkonto_nekar on public.%I as restrictive for all to authenticated using (not (select public.ar_maskinkonto())) with check (not (select public.ar_maskinkonto()))', t);
  end loop;
end $$;
