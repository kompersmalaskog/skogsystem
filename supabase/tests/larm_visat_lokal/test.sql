-- Kontroller för migrationen 20261201190000_larm_visat_och_maskinforare. Varje kontroll kastar vid fel; sista raden är "ALLA KONTROLLER OK".
create function chk(namn text, villkor boolean) returns void language plpgsql as $$
begin if villkor is not true then raise exception 'KONTROLL FALLER: %', namn; end if; end $$;
create function som(u uuid) returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', coalesce(u::text, ''), false); end $$;

insert into medarbetare (id, namn, roll, maskin_id, user_id) values
  ('00000000-0000-0000-0000-0000000000a1', 'Martin', 'admin', null, '00000000-0000-0000-0000-0000000000b1'),
  ('00000000-0000-0000-0000-0000000000a2', 'Oskar', 'forare', 'R64428', '00000000-0000-0000-0000-0000000000b2'),
  ('00000000-0000-0000-0000-0000000000a3', 'H8E -26', 'maskin', 'R64428', '00000000-0000-0000-0000-0000000000b3'),
  ('00000000-0000-0000-0000-0000000000a4', 'Stefan', 'forare', 'PONS1', '00000000-0000-0000-0000-0000000000b4'),
  ('00000000-0000-0000-0000-0000000000a5', 'Giant', 'maskin', 'PONS1', '00000000-0000-0000-0000-0000000000b5');
insert into operator_medarbetare values
  ('R64428_8', '00000000-0000-0000-0000-0000000000a2'),
  ('R64428_9', '00000000-0000-0000-0000-0000000000a1'),
  ('PONS1_12', '00000000-0000-0000-0000-0000000000a4');
insert into objekt values ('11111111-1111-1111-1111-111111111111');
grant usage on schema public, auth to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant execute on all functions in schema auth to authenticated;

-- Skördarfilerna: 22 nov (söndag) bara Martin; 23 nov bara Oskar; 24 nov BÅDA; PONS1 24 nov Stefan.
insert into fakt_produktion (datum, maskin_id, operator_id) values
  ('2026-11-22', 'R64428', 'R64428_9'), ('2026-11-23', 'R64428', 'R64428_8'),
  ('2026-11-24', 'R64428', 'R64428_8'), ('2026-11-24', 'R64428', 'R64428_9'),
  ('2026-11-24', 'PONS1', 'PONS1_12');

do $$ begin
  perform chk('produktion: en förare den dagen → hen', produktion_forare('R64428', '2026-11-22 07:16:00+00') = '00000000-0000-0000-0000-0000000000a1');
  perform chk('produktion: en annan dag → Oskar', produktion_forare('R64428', '2026-11-23 09:00:00+00') = '00000000-0000-0000-0000-0000000000a2');
  perform chk('produktion: två förare samma dag → inget svar', produktion_forare('R64428', '2026-11-24 09:00:00+00') is null);
  perform chk('produktion: ingen fil den dagen → inget svar', produktion_forare('R64428', '2026-11-25 09:00:00+00') is null);
  perform chk('produktion: svensk dag, inte UTC (22:30 UTC 22 nov = 23:30 svensk tid 22 nov)', produktion_forare('R64428', '2026-11-22 22:30:00+00') = '00000000-0000-0000-0000-0000000000a1');
  perform chk('utford_forare: produktion som källa', (select kalla from utford_forare('R64428', '2026-11-22 07:16:00+00')) = 'produktion');
end $$;

-- KVITTENS skriven av maskinkontot H8E -26 (förut stod den kvar på maskinkontot med källa 'inloggad').
select som('00000000-0000-0000-0000-0000000000b3');
set role authenticated;
insert into korvy_kvittens_forare (objekt_id, marker_id, forare_id, innehall_hash) values ('11111111-1111-1111-1111-111111111111', 'm-22nov', '00000000-0000-0000-0000-0000000000a3', 'h');
insert into korvy_kvittens_forare (objekt_id, marker_id, forare_id, innehall_hash) values ('11111111-1111-1111-1111-111111111111', 'm-24nov', '00000000-0000-0000-0000-0000000000a3', 'h');
reset role;
-- Kvittenstiden är satt av servern (now()) och går inte att flytta med omräkningsflaggan (den lämnar tiden orörd, med flit);
-- för testet flyttas den bakåt med tidstriggern avstängd.
alter table korvy_kvittens_forare disable trigger korvy_kvittens_forare_tid;
update korvy_kvittens_forare set kvitterad_at = '2026-11-22 07:16:36+00' where marker_id = 'm-22nov';
update korvy_kvittens_forare set kvitterad_at = '2026-11-24 09:00:00+00' where marker_id = 'm-24nov';
alter table korvy_kvittens_forare enable trigger korvy_kvittens_forare_tid;
do $$ begin
  perform chk('forare_id rörs aldrig (maskinkontot)', (select count(*) from korvy_kvittens_forare where forare_id = '00000000-0000-0000-0000-0000000000a3') = 2);
end $$;
select forare_rakna_om('R64428', '2026-11-21 00:00:00+00', '2026-11-26 00:00:00+00');
do $$ begin
  perform chk('maskinkonto 22 nov → Martin via produktion', (select utford_av from korvy_kvittens_forare where marker_id = 'm-22nov') = '00000000-0000-0000-0000-0000000000a1');
  perform chk('… källa produktion', (select utford_kalla from korvy_kvittens_forare where marker_id = 'm-22nov') = 'produktion');
  perform chk('två förare samma dag → maskinen kvar, inloggad', (select utford_av from korvy_kvittens_forare where marker_id = 'm-24nov') = '00000000-0000-0000-0000-0000000000a3');
  perform chk('omräkningen rör inte kvittenstiden', (select kvitterad_at from korvy_kvittens_forare where marker_id = 'm-22nov') = '2026-11-22 07:16:36+00');
end $$;

-- Opti-passet går före skördarfilerna: Oskars pass 24 nov täcker 09:00.
insert into fakt_skift (maskin_id, operator_id, datum, inloggning_tid, utloggning_tid) values
  ('R64428', 'R64428_8', '2026-11-24', '2026-11-24 05:47:00+00', '2026-11-24 16:27:00+00');
do $$ begin
  perform chk('Opti-filen kom: omräkning → Oskar (källa opti)', (select utford_av from korvy_kvittens_forare where marker_id = 'm-24nov') = '00000000-0000-0000-0000-0000000000a2'
    and (select utford_kalla from korvy_kvittens_forare where marker_id = 'm-24nov') = 'opti');
end $$;

-- LARM_VISAT: visningstiden kläms till [nu − 7 dygn, nu], så dessa rader använder en dag nära nu (tre dygn bakåt).
create table dd as select (now() - interval '3 days')::date as d;
grant select on dd to authenticated;
insert into fakt_produktion (datum, maskin_id, operator_id) select d, 'R64428', 'R64428_9' from dd;
insert into fakt_produktion (datum, maskin_id, operator_id) select d, 'PONS1', 'PONS1_12' from dd;
select som('00000000-0000-0000-0000-0000000000b3');
set role authenticated;
insert into larm_visat (id, objekt_id, marker_id, forare_id, forare_namn, maskin_id, marker_type, marker_name, grupp, avstand_m, okvitterad, visad_at) values
  ('20000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'steep-1', '00000000-0000-0000-0000-0000000000a3', 'H8E -26', 'R64428', 'steep', 'Brant', 'fara', null, true, ((select d from dd)::timestamptz + interval '7 hours 20 minutes')),
  ('20000000-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'raa-1', '00000000-0000-0000-0000-0000000000a3', 'H8E -26', 'R64428', 'raa_yta', 'Fornlämning', 'kultur', null, true, now() - interval '30 days'),
  ('20000000-0000-0000-0000-000000000003', '11111111-1111-1111-1111-111111111111', 'warn-1', '00000000-0000-0000-0000-0000000000a3', 'H8E -26', 'R64428', 'warning', 'Varning', 'fara', 38, true, now() + interval '3 days');
reset role;
do $$ begin
  perform chk('visad: maskinkontot → Martin ur skördarfilerna', (select utford_av from larm_visat where id = '20000000-0000-0000-0000-000000000001') = '00000000-0000-0000-0000-0000000000a1'
    and (select utford_kalla from larm_visat where id = '20000000-0000-0000-0000-000000000001') = 'produktion');
  perform chk('visad: forare_id är maskinkontot', (select forare_id from larm_visat where id = '20000000-0000-0000-0000-000000000001') = '00000000-0000-0000-0000-0000000000a3');
  perform chk('visad: klientens tid används', (select visad_at from larm_visat where id = '20000000-0000-0000-0000-000000000001') = ((select d from dd)::timestamptz + interval '7 hours 20 minutes'));
  perform chk('visad: 30 dygn gammal tid kläms till nu − 7 dygn', (select visad_at from larm_visat where id = '20000000-0000-0000-0000-000000000002') >= now() - interval '7 days 1 minute'
    and (select visad_at from larm_visat where id = '20000000-0000-0000-0000-000000000002') <= now() - interval '6 days 23 hours');
  perform chk('visad: framtida tid kläms till nu', (select visad_at from larm_visat where id = '20000000-0000-0000-0000-000000000003') <= now());
  perform chk('visad: avstånd sparas', (select avstand_m from larm_visat where id = '20000000-0000-0000-0000-000000000003') = 38);
end $$;

-- Sett på samma rad: via larm_visat_sett(), en gång, bara på den egna raden. (En vanlig UPDATE går inte: ingen update-policy, och föraren får inte läsa raden.)
select som('00000000-0000-0000-0000-0000000000b3');
set role authenticated;
select chk('Sett: egen rad → true', larm_visat_sett('20000000-0000-0000-0000-000000000001', (select d from dd)::timestamptz + interval '7 hours 20 minutes 5 seconds'));
select chk('Sett en andra gång → false (sätts bara en gång)', not larm_visat_sett('20000000-0000-0000-0000-000000000001', now()));
select chk('Sett på en okänd rad → false', not larm_visat_sett('20000000-0000-0000-0000-0000000000ff', now()));
reset role;
select som('00000000-0000-0000-0000-0000000000b4');
set role authenticated;
select chk('Sett på någon annans rad → false', not larm_visat_sett('20000000-0000-0000-0000-000000000002', now()));
reset role;
do $$ begin
  set local role anon;
  begin perform larm_visat_sett('20000000-0000-0000-0000-000000000001', now()); reset role; perform chk('anon får inte köra Sett', false);
  exception when sqlstate '42501' then reset role; end;
end $$;
do $$ begin
  perform chk('Sett: sett_at satt', (select sett_at from larm_visat where id = '20000000-0000-0000-0000-000000000001') = ((select d from dd)::timestamptz + interval '7 hours 20 minutes 5 seconds'));
  perform chk('Sett: någon annans rad rördes inte', (select sett_at from larm_visat where id = '20000000-0000-0000-0000-000000000002') is null);
end $$;
-- Förare och maskinkonton kan inte ändra en rad direkt (ingen update-policy): raden rörs inte, ingen kolumn.
do $$ declare n int; begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b3', true);
  update larm_visat set marker_name = 'Hackat' where id = '20000000-0000-0000-0000-000000000002';
  get diagnostics n = row_count;
  reset role;
  perform chk('direkt UPDATE som förare ändrar inget', n = 0 and (select marker_name from larm_visat where id = '20000000-0000-0000-0000-000000000002') = 'Fornlämning');
end $$;
-- Skyddet i triggern (djupförsvar, gäller också superuser): bara sett_at får ändras, en gång.
do $$ begin
  begin update larm_visat set marker_name = 'Hackat' where id = '20000000-0000-0000-0000-000000000002'; perform chk('andra kolumner går inte att ändra', false);
  exception when sqlstate '42501' then null; end;
  begin update larm_visat set sett_at = now() where id = '20000000-0000-0000-0000-000000000001'; perform chk('Sett kan inte sättas två gånger', false);
  exception when sqlstate '42501' then null; end;
end $$;
do $$ begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b3', true);
  delete from larm_visat where id = '20000000-0000-0000-0000-000000000001';
  reset role;
  perform chk('en visad varning raderas aldrig (ingen delete-policy)', exists (select 1 from larm_visat where id = '20000000-0000-0000-0000-000000000001'));
end $$;

-- RLS: skriva under någon annans namn nekas; läsa: egna rader för förare, alla för admin.
do $$ begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b4', true);   -- Stefan
  begin
    insert into larm_visat (id, objekt_id, marker_id, forare_id) values ('20000000-0000-0000-0000-000000000009', '11111111-1111-1111-1111-111111111111', 'x', '00000000-0000-0000-0000-0000000000a2');
    reset role; perform chk('kan inte skriva som en annan', false);
  exception when sqlstate '42501' then reset role; end;
end $$;
do $$ declare n int; begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b4', true);   -- Stefan (förare): ser inget
  select count(*) into n from larm_visat; reset role;
  perform chk('förare ser inga rader', n = 0);
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b3', true);   -- maskinkontot: skrev raderna men läser dem inte
  select count(*) into n from larm_visat; reset role;
  perform chk('maskinkonto ser inga rader, inte ens sina egna', n = 0);
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', true);   -- Martin (admin)
  select count(*) into n from larm_visat; reset role;
  perform chk('admin ser alla', n = 3);
end $$;

-- Ny Opti-fil räknar om visade larm också (utford), men rör aldrig tiderna.
insert into fakt_skift (maskin_id, operator_id, datum, inloggning_tid, utloggning_tid) values
  ('R64428', 'R64428_9', (select d from dd), (select d from dd)::timestamptz + interval '7 hours 5 minutes', (select d from dd)::timestamptz + interval '14 hours 33 minutes');
do $$ begin
  perform chk('Opti-fil efteråt: visat larm → Martin via opti', (select utford_kalla from larm_visat where id = '20000000-0000-0000-0000-000000000001') = 'opti');
  perform chk('… tiderna orörda', (select visad_at from larm_visat where id = '20000000-0000-0000-0000-000000000001') = ((select d from dd)::timestamptz + interval '7 hours 20 minutes')
    and (select sett_at from larm_visat where id = '20000000-0000-0000-0000-000000000001') = ((select d from dd)::timestamptz + interval '7 hours 20 minutes 5 seconds'));
end $$;

-- Förare med egen maskin (Stefan, PONS1): utford ur skördarfilerna; admin utan maskin → inloggad.
select som('00000000-0000-0000-0000-0000000000b4');
set role authenticated;
insert into larm_visat (id, objekt_id, marker_id, forare_id, visad_at) values
  ('20000000-0000-0000-0000-000000000010', '11111111-1111-1111-1111-111111111111', 'q', '00000000-0000-0000-0000-0000000000a4', ((select d from dd)::timestamptz + interval '8 hours'));
reset role;
select som('00000000-0000-0000-0000-0000000000b1');
set role authenticated;
insert into larm_visat (id, objekt_id, marker_id, forare_id, visad_at) values
  ('20000000-0000-0000-0000-000000000011', '11111111-1111-1111-1111-111111111111', 'q', '00000000-0000-0000-0000-0000000000a1', ((select d from dd)::timestamptz + interval '8 hours'));
reset role;
do $$ begin
  perform chk('Stefan: förare + maskin → hans egen utford', (select utford_av from larm_visat where id = '20000000-0000-0000-0000-000000000010') = '00000000-0000-0000-0000-0000000000a4');
  perform chk('admin utan maskin → inloggad', (select utford_kalla from larm_visat where id = '20000000-0000-0000-0000-000000000011') = 'inloggad');
end $$;
select 'ALLA KONTROLLER OK';
