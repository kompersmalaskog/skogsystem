-- Symboler och kommentarer ska aldrig försvinna eller bli föräldralösa (Martin 2026-12-05).
-- 1. Raderingsloggen får veta VEM som raderade (inloggad användare, medarbetare), på vilken MASKIN och från vilken VY.
--    Appen raderar via radera_markering(), som lägger uppgifterna som transaktionslokala inställningar; triggern läser dem. En äldre app som raderar
--    direkt mot tabellen ger fortfarande en loggrad (vem = auth.uid(), maskin och vy tomma).
-- 2. kartkommentar_flytta(): en kommentar kan flyttas från en raderad markerings nyckel till en ny — det går inte med vanlig UPDATE (triggern
--    kartkommentar_tid återställer yta_nyckel och författare vid varje ändring, och RLS tillåter bara den egna kommentaren).

alter table public.markering_delete_logg add column if not exists raderad_av uuid;            -- auth.uid()
alter table public.markering_delete_logg add column if not exists raderad_medarbetare uuid;   -- medarbetare.id (för maskinkonton: maskinens rad)
alter table public.markering_delete_logg add column if not exists raderad_maskin text;
alter table public.markering_delete_logg add column if not exists raderad_vy text;

create or replace function public.logg_raderad_markering()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_vy text := nullif(current_setting('app.raderad_vy', true), '');
  v_maskin text := nullif(current_setting('app.raderad_maskin', true), '');
  v_med uuid;
begin
  begin
    begin v_med := public.korvy_min_medarbetare(); exception when others then v_med := null; end;
    insert into markering_delete_logg (markering_id, objekt_id, marker_id, typ, data, raderad_av, raderad_medarbetare, raderad_maskin, raderad_vy)
    values (OLD.id, OLD.objekt_id, OLD.marker_id, OLD.typ, OLD.data, auth.uid(), v_med, v_maskin, v_vy);
  exception when others then
    null;  -- loggning får aldrig stoppa appens radering
  end;
  return OLD;
end;
$function$;

-- Raderar en markering och talar om för loggen varifrån. SECURITY INVOKER: samma RLS som en vanlig radering (bara det man får radera).
create or replace function public.radera_markering(p_objekt uuid, p_marker text, p_vy text default null, p_maskin text default null)
returns void
language plpgsql
security invoker
set search_path to 'public'
as $function$
begin
  perform set_config('app.raderad_vy', coalesce(left(p_vy, 40), ''), true);
  perform set_config('app.raderad_maskin', coalesce(left(p_maskin, 80), ''), true);
  delete from public.planering_markeringar where objekt_id = p_objekt and marker_id = p_marker;
end;
$function$;
revoke all on function public.radera_markering(uuid, text, text, text) from public, anon;
grant execute on function public.radera_markering(uuid, text, text, text) to authenticated;

-- Triggern: en flytt (och bara en flytt) får byta yta_nyckel och behåller då författare, skapad_at och andrad_at.
create or replace function public.kartkommentar_satt_tid()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'INSERT' then
    -- Bara den engångskopiering som en migration gör får behålla de gamla tiderna.
    if coalesce(current_setting('app.kartkommentar_import', true), '') <> 'on' then
      new.skapad_at := now();
      new.andrad_at := now();
    end if;
  elsif coalesce(current_setting('app.kartkommentar_flytta', true), '') = 'on' then
    -- kartkommentar_flytta(): bara nyckeln får ändras. Allt annat — text, viktigt, författare, tider, objekt — är som det var.
    new.text       := old.text;
    new.viktigt    := old.viktigt;
    new.skapad_at  := old.skapad_at;
    new.skapad_av  := old.skapad_av;
    new.objekt_id  := old.objekt_id;
    new.andrad_at  := old.andrad_at;
  else
    new.skapad_at  := old.skapad_at;
    new.skapad_av  := old.skapad_av;
    new.objekt_id  := old.objekt_id;
    new.yta_nyckel := old.yta_nyckel;
    new.andrad_at  := now();
  end if;
  return new;
end
$$;

-- Flyttar kommentarerna från p_fran till p_till på ett objekt. Bara egna markeringar (marker:<id> / omrade:<id>) — Vidas nycklar flyttas aldrig —
-- och bara av en medarbetare. Returnerar antalet flyttade kommentarer.
-- Funktionen är SECURITY DEFINER och går förbi RLS, därför får den BARA flytta kommentarer från en markering som INTE finns i planering_markeringar för
-- objektet (raderad, alltså föräldralös). En kommentar på en markering som finns kvar — som någon annan skrivit — går aldrig att flytta (SQLSTATE 55000).
create or replace function public.kartkommentar_flytta(p_objekt uuid, p_fran text, p_till text)
returns integer
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_antal integer;
  v_fran_id text := substring(p_fran from '^[a-z]+:(.+)$');
begin
  if public.korvy_min_medarbetare() is null then
    raise exception 'Bara en medarbetare kan flytta en kommentar' using errcode = '42501';
  end if;
  if p_fran !~ '^(marker|omrade):[A-Za-z0-9_.-]+$' or p_till !~ '^(marker|omrade):[A-Za-z0-9_.-]+$' or p_fran = p_till then
    raise exception 'Ogiltig nyckel' using errcode = '22023';
  end if;
  if exists (select 1 from public.planering_markeringar where objekt_id = p_objekt and marker_id = v_fran_id) then
    raise exception 'Markeringen finns kvar – kommentaren är inte föräldralös och flyttas inte' using errcode = '55000';
  end if;
  perform set_config('app.kartkommentar_flytta', 'on', true);
  update public.kartkommentar set yta_nyckel = p_till where objekt_id = p_objekt and yta_nyckel = p_fran;
  get diagnostics v_antal = row_count;
  perform set_config('app.kartkommentar_flytta', '', true);
  return v_antal;
end;
$function$;
revoke all on function public.kartkommentar_flytta(uuid, text, text) from public, anon;
grant execute on function public.kartkommentar_flytta(uuid, text, text) to authenticated;
