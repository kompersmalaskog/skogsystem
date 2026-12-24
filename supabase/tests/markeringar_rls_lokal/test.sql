-- Rollerna mot planering_markeringar efter migrationen. Varje kontroll kastar 'FEL: …' om den inte håller.
\set ON_ERROR_STOP 1
insert into objekt values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b');
-- användare u1..u6 och deras medarbetarrader m1..m5 (u5 = inloggad utan rad)
insert into medarbetare (id, user_id, roll, aktiv) values
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'förare', true),
  ('10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000002', 'admin',  true),
  ('10000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000003', 'maskin', false),
  ('10000000-0000-0000-0000-000000000004', '20000000-0000-0000-0000-000000000004', 'förare', false);
-- en gammal rad (från före migrationen har skapad_av null); skapad här utan inloggning
insert into planering_markeringar (objekt_id, marker_id, typ, data) values ('00000000-0000-0000-0000-00000000000a', 'gammal', 'symbol', '{}');

create or replace function public.kolla(ok boolean, vad text) returns void language plpgsql as $$
begin if ok is not true then raise exception 'FEL: %', vad; end if; end $$;
grant execute on function public.kolla(boolean, text) to public;

-- Kör som en inloggad och gör allt: skapa, läsa, ändra, upsert, radera (direkt och via radera_markering), förfalska skapad_av.
create or replace function public.prova_tillaten(vem text, min uuid) returns void language plpgsql as $$
declare n int; o uuid := '00000000-0000-0000-0000-00000000000a'; annan uuid := '10000000-0000-0000-0000-000000000002';
begin
  insert into planering_markeringar (objekt_id, marker_id, typ, data, skapad_av) values (o, vem || '-1', 'symbol', '{}', gen_random_uuid());
  insert into planering_markeringar (objekt_id, marker_id, typ, data) values (o, vem || '-2', 'linje', '{}');
  perform kolla((select skapad_av from planering_markeringar where marker_id = vem || '-1') = min, vem || ': skapad_av sätts av databasen, klientens värde ignoreras');
  perform kolla((select skapad_av from planering_markeringar where marker_id = vem || '-2') = min, vem || ': skapad_av sätts när klienten inte skickar något');
  perform kolla((select count(*) from planering_markeringar where marker_id = 'gammal') = 1, vem || ': läser andras');
  update planering_markeringar set data = '{"v":1}', skapad_av = annan where marker_id = vem || '-1';
  get diagnostics n = row_count; perform kolla(n = 1, vem || ': ändrar');
  perform kolla((select skapad_av from planering_markeringar where marker_id = vem || '-1') = min, vem || ': skapad_av går inte att ändra');
  insert into planering_markeringar (objekt_id, marker_id, typ, data) values (o, 'gammal', 'symbol', '{"upsert":1}')
    on conflict (objekt_id, marker_id) do update set data = excluded.data, skapad_av = annan;
  perform kolla((select skapad_av is null and data ? 'upsert' from planering_markeringar where marker_id = 'gammal'), vem || ': upsert ändrar datan och rör inte skapad_av');
  update planering_markeringar set skapad_av = min where marker_id = 'gammal';
  perform kolla((select skapad_av is null from planering_markeringar where marker_id = 'gammal'), vem || ': kan inte ta på sig en gammal rad');
  delete from planering_markeringar where marker_id = vem || '-1';
  get diagnostics n = row_count; perform kolla(n = 1, vem || ': raderar');
  perform radera_markering(o, vem || '-2', 'planering', null);
  perform kolla((select count(*) from planering_markeringar where marker_id = vem || '-2') = 0, vem || ': raderar via radera_markering');
end $$;

create or replace function public.prova_nekad(vem text) returns void language plpgsql as $$
declare n int; o uuid := '00000000-0000-0000-0000-00000000000a';
begin
  perform kolla((select count(*) from planering_markeringar) = 0, vem || ': ser inga rader');
  begin
    insert into planering_markeringar (objekt_id, marker_id, typ, data) values (o, vem, 'symbol', '{}');
    raise exception 'FEL: % kunde skapa', vem;
  exception when insufficient_privilege then null; end;
  begin
    insert into planering_markeringar (objekt_id, marker_id, typ, data) values (o, 'mal', 'symbol', '{"kapad":1}')
      on conflict (objekt_id, marker_id) do update set data = excluded.data;
    raise exception 'FEL: % kunde upserta', vem;
  exception when insufficient_privilege then null; end;
  update planering_markeringar set data = '{"kapad":1}'; get diagnostics n = row_count; perform kolla(n = 0, vem || ': ändrar ingenting');
  delete from planering_markeringar; get diagnostics n = row_count; perform kolla(n = 0, vem || ': raderar ingenting');
  perform radera_markering(o, 'mal', 'planering', null);
end $$;
grant execute on function public.prova_tillaten(text, uuid), public.prova_nekad(text) to authenticated, anon;

set role authenticated;
set test.uid = '20000000-0000-0000-0000-000000000001'; select prova_tillaten('forare', '10000000-0000-0000-0000-000000000001');
set test.uid = '20000000-0000-0000-0000-000000000002'; select prova_tillaten('admin',  '10000000-0000-0000-0000-000000000002');
set test.uid = '20000000-0000-0000-0000-000000000003'; select prova_tillaten('maskin', '10000000-0000-0000-0000-000000000003');
-- steg 1: radering är öppen — en förare får radera en rad en annan skapat
set test.uid = '20000000-0000-0000-0000-000000000002'; insert into planering_markeringar (objekt_id, marker_id, typ, data) values ('00000000-0000-0000-0000-00000000000a', 'adminens', 'symbol', '{}');
set test.uid = '20000000-0000-0000-0000-000000000001'; delete from planering_markeringar where marker_id = 'adminens';
select kolla((select count(*) from planering_markeringar where marker_id = 'adminens') = 0, 'steg 1: förare raderar andras');
insert into planering_markeringar (objekt_id, marker_id, typ, data) values ('00000000-0000-0000-0000-00000000000a', 'mal', 'symbol', '{}');

set test.uid = '20000000-0000-0000-0000-000000000004'; select prova_nekad('slutad-forare');
set test.uid = '20000000-0000-0000-0000-000000000005'; select prova_nekad('utan-rad');
set test.uid = ''; select prova_nekad('utan-uid');

set role anon;
do $$
begin
  begin perform count(*) from planering_markeringar; raise exception 'FEL: anon kunde läsa';
  exception when insufficient_privilege then null; end;
  begin insert into planering_markeringar (objekt_id, marker_id, typ, data) values ('00000000-0000-0000-0000-00000000000a', 'anon', 'symbol', '{}'); raise exception 'FEL: anon kunde skapa';
  exception when insufficient_privilege then null; end;
  begin perform public.far_rora_markeringar(); raise exception 'FEL: anon får anropa far_rora_markeringar';
  exception when insufficient_privilege then null; end;
end $$;

reset role;
select kolla((select data = '{}'::jsonb from planering_markeringar where marker_id = 'mal'), 'de nekade lämnade raden orörd');

-- service-nyckeln (klockan): egen skapad_av gäller, annars null
set test.uid = '';
set role service_role;
insert into planering_markeringar (objekt_id, marker_id, typ, data) values ('00000000-0000-0000-0000-00000000000a', 'klocka', 'symbol', '{}');
insert into planering_markeringar (objekt_id, marker_id, typ, data, skapad_av) values ('00000000-0000-0000-0000-00000000000a', 'klocka-2', 'symbol', '{}', '10000000-0000-0000-0000-000000000001');
select kolla((select skapad_av is null from planering_markeringar where marker_id = 'klocka'), 'service utan värde: null');
select kolla((select skapad_av = '10000000-0000-0000-0000-000000000001' from planering_markeringar where marker_id = 'klocka-2'), 'service med värde: behålls');
reset role;

-- ta bort ett objekt tar fortfarande med sig markeringarna (kaskaden går förbi RLS)
insert into planering_markeringar (objekt_id, marker_id, typ, data) values ('00000000-0000-0000-0000-00000000000b', 'kaskad', 'symbol', '{}');
delete from objekt where id = '00000000-0000-0000-0000-00000000000b';
select kolla((select count(*) from planering_markeringar where marker_id = 'kaskad') = 0, 'kaskad');
select kolla((select count(*) from pg_policies where tablename = 'planering_markeringar') = 1, 'exakt en policy');
select 'ALLA KONTROLLER OK';
