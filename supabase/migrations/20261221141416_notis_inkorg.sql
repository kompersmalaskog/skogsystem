-- Notiser: varje push appen skickar till en person sparas också här, så att den går att läsa igen efter att
-- telefonen tagit bort den ur sin notislista (Martin 2026-12-21: "öppnar man notisen så försvinner den").
-- En rad per mottagare och notis. Bara servern (service-nyckeln) läser och skriver: RLS på utan policyer,
-- inga rättigheter för anon/authenticated — allt går via /api/notiser.
create table if not exists public.notis_inkorg (
  id uuid primary key default gen_random_uuid(),
  medarbetare_id uuid not null references public.medarbetare(id) on delete cascade,
  typ text not null,
  titel text not null,
  text text not null default '',
  url text,
  -- Notiser i samma grupp (t.ex. importlarmet) visas som EN rad: den senaste.
  grupp text,
  -- Var notisen kom ifrån (t.ex. 'ko:<notis_kö.id>'): samma utskick sparas aldrig två gånger.
  kalla text unique,
  skapad_at timestamptz not null default now(),
  oppnad_at timestamptz
);

create index if not exists notis_inkorg_medarbetare_idx on public.notis_inkorg (medarbetare_id, skapad_at desc);

alter table public.notis_inkorg enable row level security;
revoke all on public.notis_inkorg from anon, authenticated;

notify pgrst, 'reload schema';
