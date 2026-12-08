-- Säker hemkomst (2026-12-08, Martin: "det måste vara automatiskt allt"). Ett pass startar AV SIG SJÄLVT när förarens maskin
-- börjar skicka hyttspår (kalla 'maskin'), eller med "Jag går ut" på klockan (kalla 'manuell', dagar utan maskin). "Hem senast"
-- räknas om av servern så länge maskinen skickar: sista signalen + tystnad + körtid till hembasen + marginal (lib/hemkomst/regler.ts).
-- iPhone-appen stänger passet när föraren kommer hem, och säger till när hen går från maskinen (då frågar klockan "Allt bra?"
-- var 20:e minut). Svarar ingen larmar SERVERN (cronen /api/notis/flush, var 5:e minut) alla admin + de extra mottagarna.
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
  -- Sätts när larmet går; ett svar från föraren efter larmet nollställer den (larmar igen om hen tystnar på nytt).
  larm_tid        timestamptz,
  -- 'stilla' = klockan såg föraren ligga stilla utan att svara, 'tyst' = klockan hördes inte av, 'hem' = inte hemma i tid.
  larm_orsak      text check (larm_orsak in ('stilla', 'tyst', 'hem')),
  -- Senast kända position (klockans GPS när hen tryckte något). Null = klockan gav ingen position.
  senaste_lat     double precision,
  senaste_lng     double precision,
  senaste_pos_tid timestamptz,
  -- Senast klockan hördes av, oavsett position.
  senast_hord_tid timestamptz not null default now(),
  -- Hur passet startade: 'maskin' = servern såg maskinen köra, 'manuell' = Jag går ut på klockan.
  kalla           text not null default 'manuell' check (kalla in ('manuell', 'maskin')),
  maskin_id       text,
  -- Maskinens senaste hyttspårspunkt (iPhone-appen lägger en zon runt den: går föraren därifrån börjar frågorna).
  senaste_maskin_tid timestamptz,
  maskin_lat      double precision,
  maskin_lng      double precision,
  -- Klockans vakt: medan föraren är borta från maskinen, gör ett farligt jobb eller kör motorsåg känner klockan efter rörelse och
  -- frågar bara när hen legat stilla. Klockan säger tyst "jag lever"; kontroll_senast = när servern senast ska ha hört det.
  -- Null = ingen vakt just nu.
  kontroll_orsak  text check (kontroll_orsak in ('borta', 'riskjobb', 'motorsag')),
  kontroll_start  timestamptz,
  kontroll_senast timestamptz,
  check ((kontroll_orsak is null) = (kontroll_senast is null)),
  -- Hur många gånger klockan frågat "Allt bra?" under passet (Martin: "det får inte bli tjatigt, då slutar folk använda den").
  -- Visas på /hemkomst så att 3-minutersgränsen kan justeras under testmånaden.
  antal_fragor    integer not null default 0,
  check (hem_senast > startad_tid),
  check (avslutad_tid is null or avslutad_tid >= startad_tid)
);

-- Högst ETT pågående pass per person (ett nytt "Jag går ut" avslutar inte ett gammalt i tysthet — rutten svarar med det som pågår).
create unique index if not exists hemkomst_pass_ett_pagaende
  on public.hemkomst_pass (medarbetare_id) where avslutad_tid is null;

-- Cronen letar efter pass som ska larma.
create index if not exists hemkomst_pass_att_larma
  on public.hemkomst_pass (hem_senast) where avslutad_tid is null and larm_tid is null;

-- Maskinens senaste signal i dag (sista punkten i dagens hyttspår). Används av cronen för att starta pass och räkna Hem senast.
-- Läser bara sista elementet ur points (arrayen kan vara hundratals KB). Bara service role.
create or replace function public.hemkomst_maskinsignal(p_maskin_ids text[], p_datum date)
returns table (maskin_id text, tid timestamptz, lat double precision, lng double precision)
language sql stable security definer set search_path = public as $$
  select distinct on (h.maskin_id) h.maskin_id,
         coalesce((h.points->-1->>'tid')::timestamptz, h.uppdaterad_at),
         (h.points->-1->>'lat')::double precision,
         (h.points->-1->>'lng')::double precision
    from hyttspar h
   where h.maskin_id = any(p_maskin_ids) and h.datum = p_datum and jsonb_array_length(h.points) > 0
   order by h.maskin_id, coalesce((h.points->-1->>'tid')::timestamptz, h.uppdaterad_at) desc;
$$;
revoke all on function public.hemkomst_maskinsignal(text[], date) from public, anon, authenticated;

-- Kopplade klockor. Token visas för klockan EN gång; här ligger bara dess sha256.
create table if not exists public.hemkomst_klocka (
  id              uuid primary key default gen_random_uuid(),
  medarbetare_id  uuid not null references public.medarbetare(id),
  -- 'klocka' (Apple Watch) eller 'iphone'. Bara den som har en kopplad enhet får automatiska pass (annars falsklarm).
  enhet           text not null default 'klocka' check (enhet in ('klocka', 'iphone')),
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
