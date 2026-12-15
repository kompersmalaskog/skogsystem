-- "Finns i min maskin också" (2026-12-09, Martin): en förare lägger till sin egen plats på en produkt som redan finns,
-- i stället för att lägga upp den en gång till. Förare har ingen allmän ändringsrätt på am_kemikalie (bara admin och
-- skyddsombud, ar_am_lasare), så det går via den här smala funktionen som BARA lägger till eller tar bort EN platsnyckel.
--
-- Regler:
--   * Den som anropar måste ha en medarbetarrad.
--   * Produkten måste finnas och vara aktiv.
--   * Nyckeln måste vara en plats som finns: 'lastbil', 'maskin:<maskin_id>' (skördare/skotare i drift) eller
--     'plats:<inventarie_plats.id>' (aktiv plats utan maskin).
--   * Lägga till: vilken giltig plats som helst.
--   * Ta bort: admin och skyddsombud vilken som helst; andra bara sina egna — den egna maskinen (medarbetare.maskin_id)
--     eller en plats där de är ansvariga (bilen). Annars kan en förare tömma andras platser.
-- Vem och när sätts av triggern a_am_kemikalie_vakt som vid alla ändringar.

create or replace function public.am_kemikalie_min_plats(p_id uuid, p_plats text, p_lagg_till boolean)
returns text[]
language plpgsql security definer set search_path = public as $$
declare
  v_jag uuid := public.aktuell_medarbetare_id();
  v_min_maskin text;
  v_platser text[];
  v_giltig boolean := false;
  v_egen boolean := false;
begin
  if v_jag is null then
    raise exception 'Bara medarbetare' using errcode = '42501';
  end if;
  if p_id is null or p_plats is null or p_lagg_till is null then
    raise exception 'Saknar uppgift' using errcode = '22023';
  end if;

  select platser into v_platser from am_kemikalie where id = p_id and aktiv for update;
  if not found then
    raise exception 'Produkten finns inte' using errcode = 'P0002';
  end if;

  select maskin_id into v_min_maskin from medarbetare where id = v_jag;

  if p_plats = 'lastbil' then
    v_giltig := true;
  elsif p_plats like 'maskin:%' then
    v_giltig := exists (
      select 1 from dim_maskin m
      where m.maskin_id = substr(p_plats, 8)
        and m.maskin_typ in ('Harvester', 'Forwarder')
        and (m.aktiv_till is null or m.aktiv_till >= (now() at time zone 'Europe/Stockholm')::date));
    v_egen := v_min_maskin is not null and substr(p_plats, 8) = v_min_maskin;
  elsif p_plats ~ '^plats:[0-9a-fA-F-]{36}$' then
    v_giltig := exists (
      select 1 from inventarie_plats ip
      where ip.id = substr(p_plats, 7)::uuid and coalesce(ip.aktiv, true) and ip.maskin_id is null);
    v_egen := exists (
      select 1 from inventarie_plats ip
      where ip.id = substr(p_plats, 7)::uuid and ip.ansvarig_medarbetare_id = v_jag);
  end if;

  if p_lagg_till then
    if not v_giltig then
      raise exception 'Okänd plats' using errcode = '22023';
    end if;
    if not (p_plats = any (coalesce(v_platser, '{}'))) then
      v_platser := coalesce(v_platser, '{}') || p_plats;
      update am_kemikalie set platser = v_platser where id = p_id;
    end if;
  else
    if not (v_egen or public.ar_am_lasare()) then
      raise exception 'Du kan bara ta bort din egen plats' using errcode = '42501';
    end if;
    if p_plats = any (coalesce(v_platser, '{}')) then
      v_platser := array_remove(v_platser, p_plats);
      update am_kemikalie set platser = v_platser where id = p_id;
    end if;
  end if;

  return coalesce(v_platser, '{}');
end $$;

revoke all on function public.am_kemikalie_min_plats(uuid, text, boolean) from public, anon;
grant execute on function public.am_kemikalie_min_plats(uuid, text, boolean) to authenticated;
