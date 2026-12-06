\set ON_ERROR_STOP on
grant select, insert, update, delete on all tables in schema public to authenticated;
create temp table t_fel (namn text);
create or replace function pg_temp.kolla(p_namn text, p_ok boolean) returns void language plpgsql as $$ begin if p_ok then raise notice 'OK %', p_namn; else raise exception 'FEL: %', p_namn; end if; end $$;

insert into public.objekt (id) values ('00000000-0000-0000-0000-0000000000a1'), ('00000000-0000-0000-0000-0000000000a2');
insert into public.medarbetare (id, user_id, roll, namn) values
  ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000000b0', 'forare', 'Oskar'),
  ('00000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-0000000000c0', 'admin', 'Martin');
insert into public.planering_markeringar (objekt_id, marker_id, typ, data) values
  ('00000000-0000-0000-0000-0000000000a1', '111', 'symbol', '{"x":1}'), ('00000000-0000-0000-0000-0000000000a1', '222', 'symbol', '{"x":2}'),
  ('00000000-0000-0000-0000-0000000000a2', '111', 'symbol', '{"x":3}');

-- 1. En äldre app raderar direkt mot tabellen: loggraden finns, med vem men utan vy.
set role authenticated; select set_config('test.uid', '00000000-0000-0000-0000-0000000000b0', false);
delete from public.planering_markeringar where objekt_id = '00000000-0000-0000-0000-0000000000a1' and marker_id = '111';
reset role;
select pg_temp.kolla('direkt radering loggas med vem', (select raderad_av = '00000000-0000-0000-0000-0000000000b0' and raderad_vy is null and raderad_maskin is null and raderad_medarbetare = '00000000-0000-0000-0000-00000000000b' from public.markering_delete_logg where marker_id = '111' and objekt_id = '00000000-0000-0000-0000-0000000000a1'));

insert into public.planering_markeringar (objekt_id, marker_id, typ, data) values ('00000000-0000-0000-0000-0000000000a1', '777', 'symbol', '{}'), ('00000000-0000-0000-0000-0000000000a2', '777', 'symbol', '{}');
-- 2. Via radera_markering: vy och maskin följer med.
set role authenticated;
select public.radera_markering('00000000-0000-0000-0000-0000000000a1', '222', 'korvy', 'R64428'); select public.radera_markering('00000000-0000-0000-0000-0000000000a1', '777', 'korvy', 'R64428');
reset role;
select pg_temp.kolla('radera_markering loggar vy, maskin och vem', (select raderad_vy = 'korvy' and raderad_maskin = 'R64428' and raderad_av = '00000000-0000-0000-0000-0000000000b0' and raderad_medarbetare = '00000000-0000-0000-0000-00000000000b' and data = '{"x":2}' from public.markering_delete_logg where marker_id = '222'));
select pg_temp.kolla('en annan trakts markering med samma id rörs inte', (select count(*) = 1 from public.planering_markeringar where objekt_id = '00000000-0000-0000-0000-0000000000a2' and marker_id = '777'));
set role authenticated; select public.radera_markering('00000000-0000-0000-0000-0000000000a1', 'finns-inte', 'planering', null); reset role;
select pg_temp.kolla('radera något som inte finns är inget fel', true);
-- Inställningen läcker inte in i nästa radering i en annan transaktion (set_config är lokal).
set role authenticated; delete from public.planering_markeringar where objekt_id = '00000000-0000-0000-0000-0000000000a2' and marker_id = '111'; reset role;
select pg_temp.kolla('vy läcker inte till en direkt radering efteråt', (select raderad_vy is null from public.markering_delete_logg where objekt_id = '00000000-0000-0000-0000-0000000000a2' and marker_id = '111'));

-- 3. Kommentarer.
select set_config('app.kartkommentar_import', 'on', false);
insert into public.kartkommentar (id, objekt_id, yta_nyckel, text, viktigt, skapad_av, skapad_at, andrad_at) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000a1', 'marker:222', 'Här kör vi inte', 'Inte i mörker', '00000000-0000-0000-0000-00000000000c', '2026-11-01 10:00+00', '2026-11-02 10:00+00'),
  ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000a1', 'hansyn:3', 'Vida', null, '00000000-0000-0000-0000-00000000000c', now(), now());
select set_config('app.kartkommentar_import', '', false);

-- Oskar (förare) flyttar MARTINS kommentar — det går inte med vanlig UPDATE men med funktionen.
set role authenticated; select set_config('test.uid', '00000000-0000-0000-0000-0000000000b0', false);
do $$ declare n int; begin update public.kartkommentar set yta_nyckel = 'marker:999' where id = '00000000-0000-0000-0000-0000000000d1'; get diagnostics n = row_count; if n <> 0 then raise exception 'FEL: förare ändrade annans kommentar'; end if; raise notice 'OK förare kan inte ändra en annans kommentar direkt'; end $$;
create temp table t_antal as select public.kartkommentar_flytta('00000000-0000-0000-0000-0000000000a1', 'marker:222', 'marker:333') as n;
reset role;
select pg_temp.kolla('flytta returnerar antalet', (select n = 1 from t_antal));
select pg_temp.kolla('nyckeln är ny, allt annat orört (text, viktigt, författare, tider)', (select yta_nyckel = 'marker:333' and text = 'Här kör vi inte' and viktigt = 'Inte i mörker' and skapad_av = '00000000-0000-0000-0000-00000000000c' and skapad_at = '2026-11-01 10:00+00' and andrad_at = '2026-11-02 10:00+00' from public.kartkommentar where id = '00000000-0000-0000-0000-0000000000d1'));
select pg_temp.kolla('en annan kommentar rörs inte', (select yta_nyckel = 'hansyn:3' from public.kartkommentar where id = '00000000-0000-0000-0000-0000000000d2'));

-- 4. Spärrar.
set role authenticated;
do $$ begin perform public.kartkommentar_flytta('00000000-0000-0000-0000-0000000000a1', 'hansyn:3', 'marker:1'); raise exception 'borde nekats'; exception when sqlstate '22023' then null; end $$;
do $$ begin perform public.kartkommentar_flytta('00000000-0000-0000-0000-0000000000a1', 'marker:1', 'marker:1'); raise exception 'borde nekats'; exception when sqlstate '22023' then null; end $$;
do $$ begin perform public.kartkommentar_flytta('00000000-0000-0000-0000-0000000000a1', 'marker:1', 'hansyn:3'); raise exception 'borde nekats'; exception when sqlstate '22023' then null; end $$;
select set_config('test.uid', '00000000-0000-0000-0000-0000000000ff', false);
do $$ begin perform public.kartkommentar_flytta('00000000-0000-0000-0000-0000000000a1', 'marker:333', 'marker:444'); raise exception 'borde nekats'; exception when sqlstate '42501' then null; end $$;
reset role;
select pg_temp.kolla('Vidas nyckel, lika nycklar och icke-medarbetare nekas', (select yta_nyckel = 'marker:333' from public.kartkommentar where id = '00000000-0000-0000-0000-0000000000d1'));

-- 4b. En markering som FINNS KVAR går aldrig att flytta kommentaren från, inte ens för en medarbetare (funktionen går förbi RLS).
insert into public.planering_markeringar (objekt_id, marker_id, typ, data) values ('00000000-0000-0000-0000-0000000000a1', '888', 'symbol', '{}');
select set_config('app.kartkommentar_import', 'on', false);
insert into public.kartkommentar (id, objekt_id, yta_nyckel, text, skapad_av, skapad_at, andrad_at) values
  ('00000000-0000-0000-0000-0000000000d3', '00000000-0000-0000-0000-0000000000a1', 'marker:888', 'Annans kommentar på levande symbol', '00000000-0000-0000-0000-00000000000c', now(), now()),
  ('00000000-0000-0000-0000-0000000000d4', '00000000-0000-0000-0000-0000000000a1', 'omrade:888', 'Område med samma id', '00000000-0000-0000-0000-00000000000c', now(), now());
select set_config('app.kartkommentar_import', '', false);
set role authenticated; select set_config('test.uid', '00000000-0000-0000-0000-0000000000b0', false);
do $$ begin perform public.kartkommentar_flytta('00000000-0000-0000-0000-0000000000a1', 'marker:888', 'marker:999'); raise exception 'borde nekats'; exception when sqlstate '55000' then null; end $$;
do $$ begin perform public.kartkommentar_flytta('00000000-0000-0000-0000-0000000000a1', 'omrade:888', 'marker:999'); raise exception 'borde nekats'; exception when sqlstate '55000' then null; end $$;
reset role;
select pg_temp.kolla('flytt från en markering som finns kvar nekas och kommentaren ligger kvar', (select count(*) = 2 from public.kartkommentar where id in ('00000000-0000-0000-0000-0000000000d3', '00000000-0000-0000-0000-0000000000d4') and yta_nyckel in ('marker:888', 'omrade:888')));
-- Samma markering på ett ANNAT objekt påverkar inte: kontrollen gäller objektet som anges.
select set_config('app.kartkommentar_import', 'on', false);
insert into public.kartkommentar (id, objekt_id, yta_nyckel, text, skapad_av, skapad_at, andrad_at) values ('00000000-0000-0000-0000-0000000000d5', '00000000-0000-0000-0000-0000000000a2', 'marker:888', 'Annat objekt, ingen sådan markering', '00000000-0000-0000-0000-00000000000c', now(), now());
select set_config('app.kartkommentar_import', '', false);
set role authenticated; select set_config('test.uid', '00000000-0000-0000-0000-0000000000b0', false);
select public.kartkommentar_flytta('00000000-0000-0000-0000-0000000000a2', 'marker:888', 'marker:999');
reset role;
select pg_temp.kolla('markeringen finns på ett annat objekt: den här kommentaren är föräldralös och får flyttas', (select yta_nyckel = 'marker:999' from public.kartkommentar where id = '00000000-0000-0000-0000-0000000000d5'));
-- Raderas markeringen blir kommentaren flyttbar.
set role authenticated; delete from public.planering_markeringar where objekt_id = '00000000-0000-0000-0000-0000000000a1' and marker_id = '888'; select public.kartkommentar_flytta('00000000-0000-0000-0000-0000000000a1', 'marker:888', 'marker:999'); reset role;
select pg_temp.kolla('efter radering går flytten', (select yta_nyckel = 'marker:999' from public.kartkommentar where id = '00000000-0000-0000-0000-0000000000d3'));

-- 5. Anon får inte köra funktionerna.
set role anon;
do $$ begin perform public.kartkommentar_flytta('00000000-0000-0000-0000-0000000000a1', 'marker:333', 'marker:444'); raise exception 'borde nekats'; exception when insufficient_privilege then null; end $$;
do $$ begin perform public.radera_markering('00000000-0000-0000-0000-0000000000a1', '1'); raise exception 'borde nekats'; exception when insufficient_privilege then null; end $$;
reset role;
select pg_temp.kolla('anon har ingen körrättighet', not has_function_privilege('anon', 'public.kartkommentar_flytta(uuid,text,text)', 'execute') and not has_function_privilege('anon', 'public.radera_markering(uuid,text,text,text)', 'execute') and has_function_privilege('authenticated', 'public.kartkommentar_flytta(uuid,text,text)', 'execute'));

-- 6. Flaggan sitter inte kvar: en vanlig ändring av egen kommentar får fortfarande inte byta nyckel.
set role authenticated; select set_config('test.uid', '00000000-0000-0000-0000-0000000000c0', false);
begin;
select public.kartkommentar_flytta('00000000-0000-0000-0000-0000000000a1', 'marker:333', 'marker:555');
update public.kartkommentar set yta_nyckel = 'marker:666', text = 'ändrad' where id = '00000000-0000-0000-0000-0000000000d1';
commit;
reset role;
select pg_temp.kolla('flaggan är nollställd efter flytten', (select yta_nyckel = 'marker:555' and text = 'ändrad' from public.kartkommentar where id = '00000000-0000-0000-0000-0000000000d1'));
select 'ALLA KONTROLLER OK';
