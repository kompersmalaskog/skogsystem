-- SKICKA BILDEN TILL FÖRAREN (egenkontroll, skiss tavla 9–10, 2026-12-06, Martin: "kör").
-- Ett foto i egenkontrollen (Bra eller Dåligt) kan skickas till föraren som körde just där. Servern avgör VEM — maskinen ur hyttspåret
-- inom 15 m före fotot (avvikelse_korspar_fore) och föraren ur Opti/schemat (forare_for_maskin) — aldrig klienten.
-- En rad per foto och förare: samma bild skickas aldrig två gånger till samma person. Raden bär det föraren ska se (texten, trakten,
-- maskinen, dagen, regnet), så att hans sida inte behöver räkna om något.
--
-- Bara servern skriver (service-nyckeln, efter kravRoll admin). Föraren läser sina egna rader, admin alla, och föraren sätter
-- själv när han sett bilden (egenkontroll_foto_sett).

create table if not exists public.egenkontroll_foto_skickad (
  id uuid primary key default gen_random_uuid(),
  punkt_id uuid not null references public.egenkontroll_punkt(id) on delete cascade,
  egenkontroll_id uuid not null references public.egenkontroll(id) on delete cascade,
  forare_id uuid not null references public.medarbetare(id),
  maskin_id text not null,
  maskin_namn text,
  korde_datum date,
  regn_mm numeric,
  objekt_namn text,
  omdome text not null check (omdome in ('bra', 'avvikelse')),
  text text not null check (char_length(text) between 1 and 120),
  skickad_av uuid not null references public.medarbetare(id),
  skickad_at timestamptz not null default now(),
  sett_at timestamptz,
  unique (punkt_id, forare_id)
);

comment on table public.egenkontroll_foto_skickad is
  'Ett egenkontrollfoto skickat till föraren som körde där. Skrivs bara av servern; föraren läser sina egna rader.';

create index if not exists egenkontroll_foto_skickad_forare on public.egenkontroll_foto_skickad (forare_id, skickad_at desc);

alter table public.egenkontroll_foto_skickad enable row level security;

create policy egenkontroll_foto_skickad_las on public.egenkontroll_foto_skickad for select to authenticated
  using (forare_id = public.aktuell_medarbetare_id() or public.ar_admin());

revoke all on public.egenkontroll_foto_skickad from anon, authenticated;
grant select on public.egenkontroll_foto_skickad to authenticated;

-- Föraren har sett bilden: bara hans egen rad, bara en gång, tiden från servern.
create or replace function public.egenkontroll_foto_sett(p_id uuid)
returns void language sql security definer set search_path = public as $$
  update egenkontroll_foto_skickad set sett_at = now()
   where id = p_id and forare_id = public.aktuell_medarbetare_id() and sett_at is null
$$;

revoke all on function public.egenkontroll_foto_sett(uuid) from public, anon;
grant execute on function public.egenkontroll_foto_sett(uuid) to authenticated;
