-- Databasfel som appen får från PostgREST (status 300, 400 och 5xx) — så ett fel som en sida tyst sväljer syns i
-- Datahälsa och ger en push till admin. Felet med beskeden till förarna (info_utskick_mottagare svarade 300 i tre
-- veckor) syntes ingenstans. Bara servern skriver (service-nyckeln), bara admin läser sammanställningen.
create table if not exists public.db_fel (
  id bigint generated always as identity primary key,
  skapad_at timestamptz not null default now(),
  kalla text not null check (kalla in ('server', 'klient')),
  tabell text not null check (char_length(tabell) between 1 and 120),
  status int not null,
  kod text,
  meddelande text check (char_length(meddelande) <= 300)
);
create index if not exists db_fel_skapad_idx on public.db_fel (skapad_at desc);
alter table public.db_fel enable row level security;
revoke all on public.db_fel from anon, authenticated;

create or replace function public.db_fel_sammanfattning(p_timmar int default 24)
returns table (tabell text, status int, kod text, meddelande text, antal bigint, forst timestamptz, senast timestamptz)
language plpgsql security definer set search_path = public as $$
begin
  if not public.ar_admin() then raise exception 'bara admin' using errcode = '42501'; end if;
  return query
    select f.tabell, f.status, f.kod,
           (array_agg(f.meddelande order by f.skapad_at desc))[1],
           count(*), min(f.skapad_at), max(f.skapad_at)
    from public.db_fel f
    where f.skapad_at > now() - make_interval(hours => greatest(1, least(p_timmar, 168)))
    group by f.tabell, f.status, f.kod
    order by count(*) desc
    limit 50;
end $$;
revoke all on function public.db_fel_sammanfattning(int) from public, anon;
grant execute on function public.db_fel_sammanfattning(int) to authenticated;
