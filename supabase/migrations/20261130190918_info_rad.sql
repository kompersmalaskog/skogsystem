-- Info — delat block mellan admin (Martin och Joacim), 2026-11-30.
-- Martin: "dela på info utan att behöva ringa varandra hela tiden … han sa att Daniel ska vara ledig eller
-- du ska göra detta, sen glömmer jag". En rad är antingen INFO (ett besked på en dag, bockas inte av) eller
-- ATT GÖRA (bockas av, kan ha en ansvarig). Varje rad får ett sett-kvitto per mottagare (info_sett).
-- Bara admin: RLS via ar_admin(); appen läser och skriver via /api/info (kravRoll admin + service-nyckeln).
-- Additiv: rör inga befintliga tabeller.

create table if not exists public.info_rad (
  id          uuid primary key default gen_random_uuid(),
  typ         text not null check (typ in ('info', 'att_gora')),
  text        text not null check (char_length(btrim(text)) between 1 and 500),
  -- Dagen raden gäller. Info har alltid en dag; att göra kan sakna (null = "Inget datum").
  dag         date,
  -- Att göra: vem som ska göra det. null = båda/alla admin.
  ansvarig_id uuid references public.medarbetare(id) on delete set null,
  skapad_av   uuid not null references public.medarbetare(id),
  skapad_at   timestamptz not null default now(),
  klar_av     uuid references public.medarbetare(id),
  klar_at     timestamptz,
  constraint info_rad_info_regler check (
    typ = 'att_gora' or (dag is not null and ansvarig_id is null and klar_at is null and klar_av is null)
  )
);

create index if not exists info_rad_dag_idx on public.info_rad (dag);
create index if not exists info_rad_oppen_idx on public.info_rad (typ) where klar_at is null;

create table if not exists public.info_sett (
  rad_id         uuid not null references public.info_rad(id) on delete cascade,
  medarbetare_id uuid not null references public.medarbetare(id) on delete cascade,
  sett_at        timestamptz not null default now(),
  primary key (rad_id, medarbetare_id)
);

alter table public.info_rad  enable row level security;
alter table public.info_sett enable row level security;

drop policy if exists info_rad_admin on public.info_rad;
create policy info_rad_admin on public.info_rad
  for all to authenticated using (public.ar_admin()) with check (public.ar_admin());

drop policy if exists info_sett_admin on public.info_sett;
create policy info_sett_admin on public.info_sett
  for all to authenticated using (public.ar_admin()) with check (public.ar_admin());
