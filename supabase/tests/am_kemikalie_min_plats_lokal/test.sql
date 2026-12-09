-- Varje kontroll: ett DO-block som kastar om något är fel. Körs som authenticated med test.uid satt.
\set ON_ERROR_STOP 1
create or replace function pg_temp.som(uid text) returns void language plpgsql as $$
begin perform set_config('test.uid', uid, false); end $$;
set role authenticated;

-- 1. Förare lägger till sin maskin
select pg_temp.som('10000000-0000-0000-0000-0000000000a1');
do $$ declare r text[]; begin
  r := am_kemikalie_min_plats('30000000-0000-0000-0000-000000000001','maskin:R64428',true);
  if not ('maskin:R64428' = any(r)) or not ('plats:20000000-0000-0000-0000-000000000002' = any(r)) then raise exception '1 fel: %', r; end if;
end $$;
-- 2. Dubblett läggs inte till två gånger
do $$ declare r text[]; begin
  r := am_kemikalie_min_plats('30000000-0000-0000-0000-000000000001','maskin:R64428',true);
  if array_length(r,1) <> 2 then raise exception '2 fel: %', r; end if; end $$;
-- 3. Förare får inte ändra platser direkt
do $$ declare n int; begin
  update am_kemikalie set platser = '{}' where id = '30000000-0000-0000-0000-000000000001';
  get diagnostics n = row_count; if n <> 0 then raise exception '3 fel: förare uppdaterade direkt'; end if; end $$;
-- 4. Okänd/avvecklad/fel typ/inaktiv/maskin-plats nekas
do $$ declare p text; begin
  foreach p in array array['maskin:R64101','maskin:X','maskin:FINNS_INTE','plats:20000000-0000-0000-0000-000000000003',
    'plats:20000000-0000-0000-0000-000000000004','plats:x','hallen'] loop
    begin perform am_kemikalie_min_plats('30000000-0000-0000-0000-000000000001',p,true); raise exception '4 fel: % gick', p;
    exception when sqlstate '22023' then null; end;
  end loop; end $$;
-- 5. Bilen där föraren är ansvarig, och lastbilen
do $$ declare r text[]; begin
  perform am_kemikalie_min_plats('30000000-0000-0000-0000-000000000001','plats:20000000-0000-0000-0000-000000000001',true);
  r := am_kemikalie_min_plats('30000000-0000-0000-0000-000000000001','lastbil',true);
  if array_length(r,1) <> 4 then raise exception '5 fel: %', r; end if; end $$;
-- 6. Ta bort egen maskin och egen bil går; andras plats (hallen, lastbilen) nekas
do $$ declare r text[]; begin
  perform am_kemikalie_min_plats('30000000-0000-0000-0000-000000000001','maskin:R64428',false);
  r := am_kemikalie_min_plats('30000000-0000-0000-0000-000000000001','plats:20000000-0000-0000-0000-000000000001',false);
  if 'maskin:R64428' = any(r) or 'plats:20000000-0000-0000-0000-000000000001' = any(r) then raise exception '6 fel: %', r; end if;
  begin perform am_kemikalie_min_plats('30000000-0000-0000-0000-000000000001','plats:20000000-0000-0000-0000-000000000002',false);
    raise exception '6 fel: tog bort hallen'; exception when sqlstate '42501' then null; end;
  begin perform am_kemikalie_min_plats('30000000-0000-0000-0000-000000000001','lastbil',false);
    raise exception '6 fel: tog bort lastbilen'; exception when sqlstate '42501' then null; end;
end $$;
-- 7. Annan förare får inte ta bort Oskars maskin
select pg_temp.som('10000000-0000-0000-0000-0000000000a1');
select am_kemikalie_min_plats('30000000-0000-0000-0000-000000000001','maskin:R64428',true);
select pg_temp.som('10000000-0000-0000-0000-0000000000a2');
do $$ begin
  begin perform am_kemikalie_min_plats('30000000-0000-0000-0000-000000000001','maskin:R64428',false);
    raise exception '7 fel'; exception when sqlstate '42501' then null; end; end $$;
-- 8. Inaktiv produkt nekas
do $$ begin
  begin perform am_kemikalie_min_plats('30000000-0000-0000-0000-000000000002','maskin:A030353',true);
    raise exception '8 fel'; exception when sqlstate 'P0002' then null; end; end $$;
-- 9. Admin tar bort vilken som helst; vem sätts av triggern
select pg_temp.som('10000000-0000-0000-0000-0000000000a3');
do $$ declare r text[]; a uuid; begin
  r := am_kemikalie_min_plats('30000000-0000-0000-0000-000000000001','lastbil',false);
  if 'lastbil' = any(r) then raise exception '9 fel: %', r; end if;
  select andrad_av into a from am_kemikalie where id = '30000000-0000-0000-0000-000000000001';
  if a <> '00000000-0000-0000-0000-0000000000a3' then raise exception '9 fel: andrad_av %', a; end if; end $$;
-- 10. Utan medarbetarrad nekas
select pg_temp.som('99999999-0000-0000-0000-000000000000');
do $$ begin
  begin perform am_kemikalie_min_plats('30000000-0000-0000-0000-000000000001','lastbil',true);
    raise exception '10 fel'; exception when sqlstate '42501' then null; end; end $$;
reset role;
-- 11. anon kan inte anropa
do $$ begin
  if has_function_privilege('anon','am_kemikalie_min_plats(uuid,text,boolean)','execute') then raise exception '11 fel'; end if; end $$;
select 'ALLA KONTROLLER OK' as svar;
