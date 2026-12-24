-- Säkerhet, steg 1 av 2 (Martin 2026-12-24): planering_markeringar kräver en medarbetarrad.
--
-- Förut: policyn "Anon full access" (ALL, true) för authenticated — varje inloggad, också utan medarbetarrad eller med avslutad anställning, kunde läsa,
-- ändra och radera alla markeringar. (anon har inga rättigheter sedan 20261020090831.)
-- Nu: läsa, skapa, ändra och radera kräver en medarbetarrad som är aktiv, ELLER har rollen 'maskin' (maskinkontot har aktiv = false med flit).
--
-- RADERING är öppen för alla med medarbetarrad TILLS VIDARE. Steg 2 (bara skaparen eller admin) kräver en appändring först: en nekad radering ger inget fel
-- (DELETE 0), så appen måste dölja "Ta bort" och säga till. Därför är det EN policy här, inte fyra.
--
-- skapad_av sätts av databasen på nya rader (den inloggades medarbetarrad); klienten kan inte sätta eller ändra den. Gamla rader har null.
-- Service-nyckeln (klockans "Markera här") har ingen inloggad användare: där gäller värdet den skickar, annars null.
-- Ingen foreign key med flit: "on delete set null" är en UPDATE, och vakten nedan håller skapad_av oförändrad.

create or replace function public.far_rora_markeringar()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from medarbetare where user_id = auth.uid() and (aktiv is true or roll = 'maskin'));
$$;
revoke all on function public.far_rora_markeringar() from public, anon;
grant execute on function public.far_rora_markeringar() to authenticated, service_role;

alter table public.planering_markeringar add column if not exists skapad_av uuid;

create or replace function public.planering_markeringar_skapad_av()
returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null then
      new.skapad_av := public.korvy_min_medarbetare();
    end if;
  else
    new.skapad_av := old.skapad_av;
  end if;
  return new;
end $$;
create or replace trigger a_planering_markeringar_skapad_av
  before insert or update on public.planering_markeringar
  for each row execute function public.planering_markeringar_skapad_av();

-- ALTER i stället för DROP + CREATE (DROP hänger i Supabase-MCP:n). Går att köra om.
do $$
begin
  if exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'planering_markeringar' and policyname = 'Anon full access') then
    alter policy "Anon full access" on public.planering_markeringar rename to planering_markeringar_medarbetare;
  end if;
end $$;
alter policy planering_markeringar_medarbetare on public.planering_markeringar
  to authenticated
  using ((select public.far_rora_markeringar()))
  with check ((select public.far_rora_markeringar()));
