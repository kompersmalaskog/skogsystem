-- VEM KÖRDE VAR PÅ AVVERKNINGEN (egenkontroll, lagret "Förare", 2026-12-06, Martin: "så man vet vilken som ska göra det bättre
-- eller vilken som gjort det jävligt bra").
-- Hyttspåret säger var maskinen körde och när; Opti säger vem som satt i den då. Funktionen lämnar ut förarpassen för maskinerna
-- som har spår på objektet (samma regel som opti_forare: inloggning → utloggning, annars 16 h; ett pass utan kopplad profil
-- följer med utan förare, så det vinner över ett äldre pass precis som i opti_forare) och schemats förare per maskin och
-- dag (schema_forare kl 12), som reserv där inget pass finns. Appen delar spåret per punkt (lib/egenkontrollForare.ts).
--
-- Bara admin: vem som körde var är personuppgifter om kollegor. Förnamn, aldrig mer. SECURITY DEFINER eftersom fakt_skift,
-- operator_medarbetare och ledigheten inte är öppna för inloggade.

create or replace function public.egenkontroll_forarspar(p_objekt uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_pass jsonb;
  v_dag jsonb;
begin
  if not (coalesce(public.ar_admin(), false) or coalesce(auth.role(), '') = 'service_role') then return null; end if;

  with trakt as (
    select p_objekt as id
    union select o.hor_till_objekt_id from objekt o where o.id = p_objekt and o.hor_till_objekt_id is not null
  ), spar as (
    select distinct h.maskin_id, h.datum from hyttspar h
    where h.objekt_id in (select id from trakt) and h.roll in ('skordare', 'skotare') and h.maskin_id is not null
  ), maskiner as (
    select maskin_id, min(datum) - 1 as fran, max(datum) + 1 as till from spar group by maskin_id
  ), pass as (
    select s.maskin_id,
           opti_tid_utc(s.inloggning_tid, s.tid_ar_utc) as fran,
           coalesce(opti_tid_utc(s.utloggning_tid, s.tid_ar_utc), opti_tid_utc(s.inloggning_tid, s.tid_ar_utc) + interval '16 hours') as till,
           om.medarbetare_id as forare_id, s.id
    from fakt_skift s
    join maskiner m on m.maskin_id = s.maskin_id
    left join operator_medarbetare om on om.operator_id = s.operator_id
    where s.inloggning_tid is not null
      and (opti_tid_utc(s.inloggning_tid, s.tid_ar_utc) at time zone 'Europe/Stockholm')::date between m.fran and m.till
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'maskin_id', p.maskin_id, 'fran', p.fran, 'till', p.till, 'forare_id', me.id,
           'namn', nullif(split_part(trim(me.namn), ' ', 1), ''))
           order by p.maskin_id, p.fran, p.id), '[]'::jsonb)
    into v_pass
  from pass p left join medarbetare me on me.id = p.forare_id and coalesce(me.roll, '') <> 'maskin';

  with trakt as (
    select p_objekt as id
    union select o.hor_till_objekt_id from objekt o where o.id = p_objekt and o.hor_till_objekt_id is not null
  ), spar as (
    select distinct h.maskin_id, h.datum from hyttspar h
    where h.objekt_id in (select id from trakt) and h.roll in ('skordare', 'skotare') and h.maskin_id is not null
  ), dag as (
    select s.maskin_id, s.datum, public.schema_forare(s.maskin_id, ((s.datum + time '12:00') at time zone 'Europe/Stockholm')) as forare_id
    from spar s
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'maskin_id', d.maskin_id, 'datum', d.datum, 'forare_id', d.forare_id,
           'namn', nullif(split_part(trim(me.namn), ' ', 1), ''))
           order by d.maskin_id, d.datum), '[]'::jsonb)
    into v_dag
  from dag d join medarbetare me on me.id = d.forare_id and coalesce(me.roll, '') <> 'maskin'
  where d.forare_id is not null;

  return jsonb_build_object('pass', v_pass, 'dag', v_dag);
end $$;

revoke all on function public.egenkontroll_forarspar(uuid) from public, anon;
grant execute on function public.egenkontroll_forarspar(uuid) to authenticated;
