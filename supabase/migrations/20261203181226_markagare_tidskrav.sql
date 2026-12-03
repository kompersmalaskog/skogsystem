-- MARKÄGARE VILL … — tidskrav från markägaren, EN tabell för hela appen (Martin 2026-12-03).
--
-- "Vill ha gallrat i februari", "riset ut senast 15 mars, ska plantera v. 14". Läggs in i Översikten under telefonsamtalet;
-- planeringsvyn, maskinkön och maskinvyn läser SAMMA rader senare (egna PR:er).
--
-- En rad = ETT krav: VAD (gallring · avverkning · skotning · ris_ut) och NÄR (nar_typ + datum):
--   manad    → under hela månaden; datum = månadens FÖRSTA dag (CHECK)
--   senast   → klart senast datum (inklusive)
--   tidigast → får börja tidigast datum (inklusive)
-- Flera krav per objekt går (ett för avverkningen, ett för riset …).
--
-- Kopplingen: objekt_id när trakten finns. Finns den inte än räcker markägarens namn (markagare) och plats i ord (plats_text,
-- valfri lat/lng); raden kopplas till objektet senare med en update av objekt_id. Tas objektet bort blir kravet okopplat igen
-- (on delete set null) — ett markägarkrav försvinner aldrig tyst. Därför fyller databasen i markagare och plats_text ur objektet
-- när kravet kopplas (om de är tomma): då står det kvar vems och var även om objektet försvinner.
--
-- "Påbörjat" och "klart" LAGRAS INTE: läsaren räknar dem ur objektet (objekt.fas/status/grot_status) — lib/tidskrav/tidskrav.ts.
-- klar_at sätts bara när någon bockar av kravet för hand (t.ex. ett okopplat krav, eller när markägaren ändrat sig).
--
-- Redan i databasen och MEDVETET inte återanvänt:
--   objekt.planerad_start/planerad_slut — 0 rader i prod, ett datum per trakt, inget "vad", inget för trakter som inte finns.
--   objekt.ar/manad                    — PLANERARENS månad (helikoptern läser den). Läsaren jämför kravet mot den
--                                        ("planerad i april – markägaren vill ha det i februari"), skriver aldrig dit.
--   dim_objekt.grot_senast/grot_skal    — GROT-listans "markägaren vill ha det bort" (0 rader i prod). Samma sak som Ris ut, men
--                                        bara för GROT-trakter, en per trakt och utan "vad". Flyttas till den här tabellen i
--                                        en egen PR (GROT-listan och påminnelserna läser den då) — se PR-texten.
--
-- Rättigheter: alla inloggade läser (förarna och maskindatorerna ska se kraven); bara admin skriver, och skapad_av är alltid
-- den inloggade (sätts av databasen, kan inte förfalskas). Maskinkontot skriver aldrig.

create table if not exists public.markagare_tidskrav (
  id          uuid primary key default gen_random_uuid(),
  objekt_id   uuid references public.objekt(id) on delete set null,
  markagare   text,
  plats_text  text,
  lat         double precision,
  lng         double precision,
  vad         text not null,
  nar_typ     text not null,
  datum       date not null,
  anteckning  text,
  skapad_av   uuid references public.medarbetare(id) on delete set null,
  skapad_at   timestamptz not null default now(),
  andrad_at   timestamptz,
  klar_at     timestamptz,
  klar_av     uuid references public.medarbetare(id) on delete set null,
  constraint markagare_tidskrav_vad check (vad in ('gallring', 'avverkning', 'skotning', 'ris_ut')),
  constraint markagare_tidskrav_nar_typ check (nar_typ in ('manad', 'senast', 'tidigast')),
  constraint markagare_tidskrav_manad_forsta check (nar_typ <> 'manad' or extract(day from datum) = 1),
  constraint markagare_tidskrav_rimligt_datum check (datum between date '2020-01-01' and date '2100-12-31'),
  constraint markagare_tidskrav_kopplad check (objekt_id is not null or nullif(btrim(markagare), '') is not null or nullif(btrim(plats_text), '') is not null),
  constraint markagare_tidskrav_plats_par check ((lat is null) = (lng is null)),
  constraint markagare_tidskrav_klar_par check (klar_av is null or klar_at is not null)
);

comment on table public.markagare_tidskrav is
  'Markägarens tidskrav (vad + när) per objekt, eller per markägare innan objektet finns. EN källa för hela appen. Påbörjat/klart räknas ur objektet, lagras inte.';
comment on column public.markagare_tidskrav.datum is
  'manad: månadens första dag. senast: sista dagen (inklusive). tidigast: första dagen (inklusive).';

create index if not exists markagare_tidskrav_objekt_idx on public.markagare_tidskrav (objekt_id) where objekt_id is not null;
create index if not exists markagare_tidskrav_datum_idx on public.markagare_tidskrav (datum);

-- Vem och när: skapad_av är alltid den inloggade; ändrad_at sätts vid varje ändring.
create or replace function public.markagare_tidskrav_satt_vem()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare o record;
begin
  new.markagare := nullif(btrim(new.markagare), '');
  new.plats_text := nullif(btrim(new.plats_text), '');
  new.anteckning := nullif(btrim(new.anteckning), '');
  if new.objekt_id is not null and (new.markagare is null or new.plats_text is null) then
    select namn, markagare into o from public.objekt where id = new.objekt_id;
    if found then
      new.markagare := coalesce(new.markagare, nullif(btrim(o.markagare), ''));
      new.plats_text := coalesce(new.plats_text, nullif(btrim(o.namn), ''));
    end if;
  end if;
  if tg_op = 'INSERT' then
    new.skapad_av := coalesce(public.korvy_min_medarbetare(), new.skapad_av);
    new.skapad_at := now();
  else
    new.skapad_av := old.skapad_av;   -- vem som lade in kravet ändras aldrig
    new.skapad_at := old.skapad_at;
    new.andrad_at := now();
    if new.klar_at is not null and old.klar_at is null then
      new.klar_av := coalesce(public.korvy_min_medarbetare(), new.klar_av);
    elsif new.klar_at is null then
      new.klar_av := null;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists markagare_tidskrav_satt_vem on public.markagare_tidskrav;
create trigger markagare_tidskrav_satt_vem
  before insert or update on public.markagare_tidskrav
  for each row execute function public.markagare_tidskrav_satt_vem();

alter table public.markagare_tidskrav enable row level security;

drop policy if exists markagare_tidskrav_las on public.markagare_tidskrav;
create policy markagare_tidskrav_las on public.markagare_tidskrav
  for select to authenticated using (true);

drop policy if exists markagare_tidskrav_skapa on public.markagare_tidskrav;
create policy markagare_tidskrav_skapa on public.markagare_tidskrav
  for insert to authenticated
  with check ((select public.ar_admin()) and not (select public.ar_maskinkonto()));

drop policy if exists markagare_tidskrav_andra on public.markagare_tidskrav;
create policy markagare_tidskrav_andra on public.markagare_tidskrav
  for update to authenticated
  using ((select public.ar_admin()) and not (select public.ar_maskinkonto()))
  with check ((select public.ar_admin()) and not (select public.ar_maskinkonto()));

drop policy if exists markagare_tidskrav_radera on public.markagare_tidskrav;
create policy markagare_tidskrav_radera on public.markagare_tidskrav
  for delete to authenticated
  using ((select public.ar_admin()) and not (select public.ar_maskinkonto()));

revoke all on public.markagare_tidskrav from anon;
grant select, insert, update, delete on public.markagare_tidskrav to authenticated;
grant all on public.markagare_tidskrav to service_role;
revoke all on function public.markagare_tidskrav_satt_vem() from public, anon;
