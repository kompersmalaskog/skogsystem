-- Info › Till förarna: ett besked från admin till alla förare (eller skördare/skotare). Mottagarna frysas när
-- beskedet skickas, och varje mottagare kvitterar med Uppfattat. Bara servern (service-nyckeln) läser och skriver:
-- RLS på utan policyer, inga rättigheter för anon/authenticated.
create table if not exists public.info_utskick (
  id uuid primary key default gen_random_uuid(),
  text text not null check (char_length(btrim(text)) between 1 and 500),
  grupp text not null check (grupp in ('alla', 'skordare', 'skotare')),
  skapad_av uuid not null references public.medarbetare(id),
  skapad_at timestamptz not null default now()
);

create table if not exists public.info_utskick_mottagare (
  utskick_id uuid not null references public.info_utskick(id) on delete cascade,
  medarbetare_id uuid not null references public.medarbetare(id) on delete cascade,
  uppfattat_at timestamptz,
  paminnd_at timestamptz,
  primary key (utskick_id, medarbetare_id)
);

create index if not exists info_utskick_skapad_idx on public.info_utskick (skapad_at desc);
create index if not exists info_utskick_mottagare_oppen_idx on public.info_utskick_mottagare (medarbetare_id) where uppfattat_at is null;

alter table public.info_utskick enable row level security;
alter table public.info_utskick_mottagare enable row level security;
revoke all on public.info_utskick from anon, authenticated;
revoke all on public.info_utskick_mottagare from anon, authenticated;

notify pgrst, 'reload schema';
