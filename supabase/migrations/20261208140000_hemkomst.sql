-- Säker hemkomst (2026-12-08, Martin): föraren trycker "Jag går ut" på klockan med en tid "Hem senast". Trycker hen inte
-- "Jag är hemma" i tid larmar SERVERN (cronen /api/notis/flush, var 5:e minut) alla admin + de extra mottagarna.
-- Larmet kommer aldrig från klockan: ligger föraren skadad utan täckning kan klockan inte skicka något. Tystnad = larm.
-- Regler och tider: lib/hemkomst/regler.ts. Klockans inloggning: lib/hemkomst/klocka.ts.
--
-- ALLA tabeller här läses och skrivs BARA av serverrutterna (service role). Ingen policy för authenticated = ingen åtkomst
-- från klienten; webbsidan /hemkomst går via /api/hemkomst/*.

-- Ett pass = en tur ut i skogen.
create table if not exists public.hemkomst_pass (
  id              uuid primary key default gen_random_uuid(),
  medarbetare_id  uuid not null references public.medarbetare(id),
  startad_tid     timestamptz not null default now(),
  hem_senast      timestamptz not null,
  avslutad_tid    timestamptz,
  -- Sätts av servern när larmet köas; en gång per pass. Förlänger föraren efter larmet nollställs den inte (larmet har gått).
  larm_tid        timestamptz,
  -- Senast kända position (klockans GPS när hen tryckte något). Null = klockan gav ingen position.
  senaste_lat     double precision,
  senaste_lng     double precision,
  senaste_pos_tid timestamptz,
  -- Senast klockan hördes av, oavsett position.
  senast_hord_tid timestamptz not null default now(),
  check (hem_senast > startad_tid),
  check (avslutad_tid is null or avslutad_tid >= startad_tid)
);

-- Högst ETT pågående pass per person (ett nytt "Jag går ut" avslutar inte ett gammalt i tysthet — rutten svarar med det som pågår).
create unique index if not exists hemkomst_pass_ett_pagaende
  on public.hemkomst_pass (medarbetare_id) where avslutad_tid is null;

-- Cronen letar efter pass som ska larma.
create index if not exists hemkomst_pass_att_larma
  on public.hemkomst_pass (hem_senast) where avslutad_tid is null and larm_tid is null;

-- Kopplade klockor. Token visas för klockan EN gång; här ligger bara dess sha256.
create table if not exists public.hemkomst_klocka (
  id              uuid primary key default gen_random_uuid(),
  medarbetare_id  uuid not null references public.medarbetare(id),
  token_hash      text not null unique,
  skapad_tid      timestamptz not null default now(),
  senast_sedd_tid timestamptz,
  borttagen_tid   timestamptz
);

-- Kopplingskoden: sex siffror som visas i Skogsystem och skrivs in på klockan. Giltig i 10 minuter, används en gång.
create table if not exists public.hemkomst_kod (
  kod             text primary key check (kod ~ '^[0-9]{6}$'),
  medarbetare_id  uuid not null references public.medarbetare(id),
  giltig_till     timestamptz not null,
  anvand_tid      timestamptz
);

-- Extra mottagare av larmet utöver alla admin (Martin: "admin och flera").
create table if not exists public.hemkomst_mottagare (
  medarbetare_id  uuid primary key references public.medarbetare(id),
  tillagd_tid     timestamptz not null default now()
);

alter table public.hemkomst_pass enable row level security;
alter table public.hemkomst_klocka enable row level security;
alter table public.hemkomst_kod enable row level security;
alter table public.hemkomst_mottagare enable row level security;

revoke all on public.hemkomst_pass from anon, authenticated;
revoke all on public.hemkomst_klocka from anon, authenticated;
revoke all on public.hemkomst_kod from anon, authenticated;
revoke all on public.hemkomst_mottagare from anon, authenticated;
