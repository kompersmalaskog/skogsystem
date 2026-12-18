-- Provar skuggläget (20261215190319_skugga_molnimport.sql) mot en lokal Postgres. Se stub.sql för hur det körs.
-- Faller med ett felmeddelande som säger vilken kontroll som inte höll. Sista raden är "ALLA KONTROLLER OK".
\set ON_ERROR_STOP 1

create or replace function pg_temp.kolla(villkor boolean, vad text) returns void language plpgsql as $$
begin
  if villkor is not true then raise exception 'FEL: %', vad; end if;
  raise notice 'ok: %', vad;
end $$;

-- ── Datorns data i public ───────────────────────────────────────────────────────────────────────────────
insert into public.objekt (vo_nummer, namn) values ('111', 'Brokamåla');
insert into public.dim_objekt (objekt_id, vo_nummer, object_name) values ('111', '111', 'Brokamåla');
insert into public.fakt_produktion (datum, maskin_id, operator_id, objekt_id, tradslag_id, volym_m3sub, filnamn, monitoring_start)
values (current_date - 1, 'GIANT', 'op1', '111', 'gran', 100, 'gammal.mom', now() - interval '1 day');
insert into public.detalj_stam (stam_key, maskin_id, objekt_id, tidpunkt, filnamn) values
  ('s1', 'GIANT', '111', now() - interval '1 day', 'gammal.hpr');
insert into public.detalj_stam (stam_key, maskin_id, objekt_id, tidpunkt, filnamn) values
  ('gamla', 'GIANT', '999', now() - interval '90 days', 'urgammal.hpr');  -- objekt utan produktion på 21 dagar
insert into public.detalj_stock (maskin_id, stem_key, log_key, objekt_id, sortiment_id, volym_m3sub, filnamn) values
  ('GIANT', 's1', 1, '111', 'TIM', 0.5, 'gammal.hpr');
insert into public.meta_importerade_filer (filnamn, filtyp, maskin_id, status, importerad_tid) values
  ('gammal.mom', 'MOM', 'GIANT', 'OK', now() - interval '1 day');
insert into public.extra_tid (datum, minuter) values (current_date, 30);
-- Ett importfel som kom efter att filen märktes OK. Kopian får inte göra om metaraden till FEL (triggrarna är av under kopian).
insert into public.import_fel (tabell, filnamn, felkod) values ('fakt_tid', 'gammal.mom', '23505');
insert into public.maskinfil_inkorg (sha256, filnamn, filtyp, storlek_byte, kalla, lagring_sokvag, mottagen_tid, packad) values
  (repeat('a', 64), 'gammal.mom', 'mom', 10, 'onedrive', 'aa/a.mom.gz', now() - interval '1 day 5 minutes', true),
  (repeat('b', 64), 'ny.mom', 'mom', 10, 'onedrive', 'bb/b.mom.gz', now() - interval '1 hour', true);
select pg_temp.kolla((select count(*) from public.andringslogg) = 1, 'stubbens AFTER-trigger skriver i public (som i prod)');

-- ── Skyddet ─────────────────────────────────────────────────────────────────────────────────────────────
select pg_temp.kolla(not has_schema_privilege('anon', 'skugga', 'usage'), 'anon når inte skuggan');
select pg_temp.kolla(not has_schema_privilege('authenticated', 'skugga', 'usage'), 'inloggade når inte skuggan');
select pg_temp.kolla(has_schema_privilege('service_role', 'skugga', 'usage'), 'service_role når skuggan');
select pg_temp.kolla(not has_table_privilege('service_role', 'skugga.extra_tid', 'insert'), 'vyn över public går inte att skriva i');
select pg_temp.kolla(has_table_privilege('service_role', 'skugga.extra_tid', 'select'), 'vyn över public går att läsa');
select pg_temp.kolla(not exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
                                 where n.nspname = 'skugga' and not t.tgisinternal and (t.tgtype & 2) = 0),
                     'inga AFTER-triggrar i skuggan');
select pg_temp.kolla((select count(*) from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
                      where n.nspname = 'skugga' and not t.tgisinternal) = 21, 'alla 21 BEFORE-triggrar följde med');
select pg_temp.kolla((select pg_get_triggerdef(t.oid) from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
                      where n.nspname = 'skugga' and t.tgname = 'mif_markera_delvis_fel') like '%skugga.mif_markera_delvis_fel()%',
                     'metaradens vakt läser skuggans import_fel');
select pg_temp.kolla((select column_default from information_schema.columns where table_schema = 'skugga' and table_name = 'fakt_produktion'
                      and column_name = 'id') like '%skugga.%', 'skuggan har egna id-sekvenser');
select pg_temp.kolla(not has_function_privilege('anon', 'skugga.aterstall()', 'execute'), 'anon kan inte starta om skuggan');
select pg_temp.kolla(not has_function_privilege('authenticated', 'skugga.jamfor()', 'execute'), 'inloggade kan inte jämföra');

-- ── Första omgången ────────────────────────────────────────────────────────────────────────────────────
select pg_temp.kolla((select count(*) from skugga.omgang) = 1, 'migrationen startade första omgången');
truncate skugga.omgang restart identity cascade;  -- börja om från noll, med datorns data ovan på plats
select pg_temp.kolla((select count(*) from skugga.nasta_filer()) = 0, 'utan omgång ger nasta_filer inget');
select skugga.aterstall() as svar \gset
select pg_temp.kolla((select count(*) from skugga.fakt_produktion) = 1, 'fakt_produktion kopierad');
select pg_temp.kolla((select count(*) from skugga.detalj_stam) = 1, 'detalj_stam: bara objekt med produktion senaste 21 dagarna');
select pg_temp.kolla((select count(*) from skugga.detalj_gps_spar) = 0, 'GPS-spåren börjar tomma');
select pg_temp.kolla((select count(*) from public.andringslogg) = 1, 'kopian startade inga triggrar i public');
select pg_temp.kolla((select status from skugga.meta_importerade_filer where filnamn = 'gammal.mom') = 'OK', 'kopian kör inga triggrar (metaraden är kvar OK)');
select pg_temp.kolla((select count(*) from skugga.korning where status = 'i_kopian') = 1, 'filen datorn läst är märkt i_kopian');
select pg_temp.kolla((select array_agg(filnamn) from skugga.nasta_filer()) = array['ny.mom'], 'molnet ska läsa den nya filen');

-- ── Molnet läser ny.mom i skuggan (som PostgREST: service_role, search_path skugga, public) ────────────
begin;
set local role service_role;
set local search_path = skugga, public;
insert into fakt_produktion (datum, maskin_id, operator_id, objekt_id, tradslag_id, volym_m3sub, filnamn, monitoring_start)
values (current_date, 'GIANT', 'op1', '111', 'gran', 42.5, 'ny.mom', date_trunc('day', now()));
insert into detalj_stam (stam_key, maskin_id, objekt_id, tidpunkt, filnamn) values ('s2', 'GIANT', '111', now(), 'ny.hpr');
insert into detalj_stock (maskin_id, stem_key, log_key, objekt_id, sortiment_id, volym_m3sub, filnamn) values ('GIANT', 's2', 1, '111', 'TIM', 0.7, 'ny.hpr');
select rebuild_fakt_sortiment('GIANT', '111');
insert into meta_importerade_filer (filnamn, filtyp, maskin_id, status) values ('ny.mom', 'MOM', 'GIANT', 'OK');
commit;
select pg_temp.kolla((select count(*) from public.fakt_produktion) = 1, 'public.fakt_produktion orörd');
select pg_temp.kolla((select count(*) from public.fakt_sortiment) = 0, 'public.fakt_sortiment orörd av skuggans rebuild');
select pg_temp.kolla((select sum(volym_m3sub) from skugga.fakt_sortiment) = 1.2, 'skuggans rebuild räknade på skuggans stockar');
select pg_temp.kolla((select count(*) from public.andringslogg) = 1, 'skuggans insert startade ingen trigger i public');
select pg_temp.kolla((select count(*) from public.meta_importerade_filer) = 1, 'public.meta orörd');
-- Skuggans rebuild skriver i skuggan även när den anropas med public först i sökvägen.
begin;
set local role service_role;
set local search_path = public;
select skugga.rebuild_fakt_sortiment('GIANT', '111');
commit;
select pg_temp.kolla((select count(*) from public.fakt_sortiment) = 0, 'skuggans rebuild skriver aldrig i public, oavsett sökväg');

-- Med ett fel i import_fel blir metaraden FEL (vakten läser skuggans import_fel, inte public:s).
begin;
set local role service_role;
set local search_path = skugga, public;
insert into import_fel (tabell, filnamn, felkod) values ('fakt_tid', 'trasig.mom', '23505');
insert into meta_importerade_filer (filnamn, filtyp, maskin_id, status) values ('trasig.mom', 'MOM', 'GIANT', 'OK');
commit;
select pg_temp.kolla((select status from skugga.meta_importerade_filer where filnamn = 'trasig.mom') = 'FEL', 'skuggans metavakt såg skuggans import_fel');
delete from skugga.meta_importerade_filer where filnamn = 'trasig.mom';
delete from skugga.import_fel;

-- ── Datorn läser samma fil i public ─────────────────────────────────────────────────────────────────────
insert into public.fakt_produktion (datum, maskin_id, operator_id, objekt_id, tradslag_id, volym_m3sub, filnamn, monitoring_start)
values (current_date, 'GIANT', 'op1', '111', 'gran', 42.5, 'ny.mom', date_trunc('day', now()));
insert into public.detalj_stam (stam_key, maskin_id, objekt_id, tidpunkt, filnamn)
select stam_key, maskin_id, objekt_id, tidpunkt, filnamn from skugga.detalj_stam where stam_key = 's2';
insert into public.detalj_stock (maskin_id, stem_key, log_key, objekt_id, sortiment_id, volym_m3sub, filnamn) values ('GIANT', 's2', 1, '111', 'TIM', 0.7, 'ny.hpr');
select public.rebuild_fakt_sortiment('GIANT', '111');
insert into public.meta_importerade_filer (filnamn, filtyp, maskin_id, status) values ('ny.mom', 'MOM', 'GIANT', 'OK');

select skugga.jamfor() as j \gset
select pg_temp.kolla((:'j'::jsonb ->> 'lika')::boolean, 'samma filer och samma resultat = lika');
select pg_temp.kolla((:'j'::jsonb -> 'filer' ->> 'bada')::int = 1, 'en fil lästes av båda');

-- ── En skillnad: molnet fick en annan volym ────────────────────────────────────────────────────────────
update skugga.fakt_produktion set volym_m3sub = 40 where filnamn = 'ny.mom';
select skugga.jamfor() as j \gset
select pg_temp.kolla(not (:'j'::jsonb ->> 'lika')::boolean, 'olika volym = inte lika');
select pg_temp.kolla((select (t ->> 'bara_moln')::int from jsonb_array_elements(:'j'::jsonb -> 'tabeller') t where t ->> 'tabell' = 'fakt_produktion') = 1,
                     'skillnaden syns i fakt_produktion');
select pg_temp.kolla((select t -> 'exempel_moln' -> 0 ->> 'volym_m3sub' from jsonb_array_elements(:'j'::jsonb -> 'tabeller') t where t ->> 'tabell' = 'fakt_produktion') = '40.0000',
                     'exemplet visar molnets rad');
update skugga.fakt_produktion set volym_m3sub = 42.5 where filnamn = 'ny.mom';

-- Appens egna ändringar (objekt) syns men fäller inte jämförelsen.
update public.objekt set namn = 'Brokamåla 2' where vo_nummer = '111';
select skugga.jamfor() as j \gset
select pg_temp.kolla((:'j'::jsonb ->> 'lika')::boolean, 'en ändring i appen (objekt) fäller inte jämförelsen');
select pg_temp.kolla((select (t ->> 'bara_dator')::int from jsonb_array_elements(:'j'::jsonb -> 'tabeller') t where t ->> 'tabell' = 'objekt') = 1,
                     'men den syns');

-- Datorn har läst en fil som molnet inte läst: inte lika.
insert into public.meta_importerade_filer (filnamn, filtyp, maskin_id, status) values ('bara_datorn.hpr', 'HPR', 'GIANT', 'OK');
select skugga.jamfor() as j \gset
select pg_temp.kolla(not (:'j'::jsonb ->> 'lika')::boolean, 'olika filer lästa = inte lika');
select pg_temp.kolla((:'j'::jsonb -> 'filer' -> 'bara_dator') = '["bara_datorn.hpr"]'::jsonb, 'filen som bara datorn läst namnges');

-- ── Ny omgång: skuggan börjar om från datorns data ────────────────────────────────────────────────────
select skugga.aterstall() as svar \gset
select pg_temp.kolla((:'svar'::jsonb ->> 'omgang')::int = 2, 'andra omgången');
select pg_temp.kolla((select count(*) from skugga.fakt_produktion) = 2, 'kopian har datorns båda rader');
select pg_temp.kolla((select count(*) from skugga.korning where omgang = 2 and status = 'i_kopian') = 2, 'båda inkorgsfilerna är med i kopian');
select pg_temp.kolla((select count(*) from skugga.nasta_filer()) = 0, 'inget kvar att läsa');
select pg_temp.kolla((select count(*) from public.andringslogg) = 2, 'bara datorns egen insert syns i loggen');
-- Ett nytt id efter kopian krockar inte.
insert into skugga.fakt_produktion (datum, maskin_id, objekt_id, filnamn) values (current_date, 'X', 'Y', 'z.mom');
select pg_temp.kolla(true, 'nytt id efter kopian gick att skriva');

-- En ny version av en kumulativ fil (samma namn) som kommer efter datorns import är INTE med i kopian.
insert into public.maskinfil_inkorg (sha256, filnamn, filtyp, storlek_byte, kalla, lagring_sokvag, mottagen_tid, packad) values
  (repeat('c', 64), 'gammal.mom', 'mom', 11, 'onedrive', 'cc/c.mom.gz', now(), true);
select skugga.aterstall() as svar \gset
select pg_temp.kolla((select array_agg(filnamn) from skugga.nasta_filer()) = array['gammal.mom'], 'den nya versionen läser molnet själv');

-- Natten: jämför och börjar om i ett anrop.
select skugga.natt() as n \gset
select pg_temp.kolla((:'n'::jsonb -> 'jamforelse') ? 'lika', 'natten jämförde');
select pg_temp.kolla((:'n'::jsonb -> 'ny_omgang' ->> 'omgang')::int = 4, 'natten började en ny omgång');
select pg_temp.kolla((select count(*) from skugga.jamforelse where omgang = 3) = 1, 'jämförelsen sparades på omgången den gällde');

-- En kopia ur datorns Behandlade (namnkrocks-suffix) är samma fil som datorn läste under basnamnet: med i kopian.
insert into public.meta_importerade_filer (filnamn, filtyp, maskin_id, status, importerad_tid) values
  ('basfil.mom', 'MOM', 'GIANT', 'OK', now());
insert into public.maskinfil_inkorg (sha256, filnamn, filtyp, storlek_byte, kalla, lagring_sokvag, mottagen_tid, packad) values
  (repeat('d', 64), 'basfil_20261216_093000.mom', 'mom', 12, 'onedrive', 'dd/d.mom.gz', now(), true);
select skugga.aterstall() as svar \gset
select pg_temp.kolla(not exists (select 1 from skugga.nasta_filer() where filnamn like 'basfil%'), 'Behandlade-kopian räknas som läst av datorn');
select pg_temp.kolla(skugga.basnamn('a_20261215_154256_2.fpr') = 'a.fpr' and skugga.basnamn('x_PONS_20261130075650.hpr') = 'x_PONS_20261130075650.hpr',
                     'basnamnet tar bara bort namnkrocks-suffixet');

-- Förarens nyckel (MOM och FPR säger olika) fäller inte jämförelsen; namnet gör det.
insert into public.dim_operator (operator_id, operator_key, operator_namn, maskin_id) values ('W_3', '1', 'Max', 'W');
insert into skugga.dim_operator (operator_id, operator_key, operator_namn, maskin_id) values ('W_3', '3', 'Max', 'W');
select skugga.jamfor() as j \gset
select pg_temp.kolla((select (t->>'bara_dator')::int + (t->>'bara_moln')::int from jsonb_array_elements(:'j'::jsonb -> 'tabeller') t
                      where t->>'tabell' = 'dim_operator') = 0, 'operator_key jämförs inte');
update skugga.dim_operator set operator_namn = 'Maxx' where operator_id = 'W_3';
select skugga.jamfor() as j \gset
select pg_temp.kolla((select (t->>'bara_moln')::int from jsonb_array_elements(:'j'::jsonb -> 'tabeller') t
                      where t->>'tabell' = 'dim_operator') = 1, 'namnet jämförs fortfarande');

select 'ALLA KONTROLLER OK';
