-- SKUGGLÄGET FÖR MOLNIMPORTEN (molnimport steg 2, Martin 2026-12-15: "kör på det").
--
-- Molnet läser in samma maskinfiler som datorn, med SAMMA import (skogsmaskin_import_version_6.py), men allt det skriver
-- hamnar i schemat `skugga`. Appen läser aldrig därifrån. Varje natt jämförs molnets resultat med datorns, tabell för tabell,
-- och sedan börjar molnet om från en färsk kopia av datorns data. Så prövas varje dags filer från samma utgångsläge.
--
-- Bytet (att molnet tar över) görs först när jämförelsen varit lika en vecka, med minst en stor HPR med.
--
-- ⚠ Kräver ett klick i Supabase: Project Settings → Data API → Exposed schemas → lägg till `skugga` → Save.
--   Utan det svarar databasen 404 till molnet, och molnet väntar (appen påverkas inte).
--
-- SÄKERHET — appens riktiga data kan inte röras härifrån:
--   * Bara service_role når schemat (anon och inloggade har ingen USAGE).
--   * Tabeller som importen bara LÄSER ligger här som vyer över public med enbart SELECT: en skrivning genom dem nekas.
--   * Inga AFTER-triggrar kopieras (de skriver i andra tabeller i public). BEFORE-triggrarna som kopieras ändrar bara raden
--     de sitter på; listan är uttömmande och en ny, okänd BEFORE-trigger stoppar migrationen i stället för att tyst följa med.
--   * Importens två RPC:er: rebuild_fakt_sortiment finns här som kopia mot skugga-tabellerna; exec_sql finns INTE här (anropet
--     ger 404 och importen loggar en varning, precis som när den saknas).
--   * I molnet går importen dessutom genom en vakt (molnimport/skugga_vakt.py) som tvingar schemat skugga på varje anrop
--     till databasen och stoppar allt annat (lagring, auth).

create schema if not exists skugga;
revoke all on schema skugga from public, anon, authenticated;
grant usage on schema skugga to service_role;

comment on schema skugga is
  'Molnimportens skuggläge: samma import som datorn, men resultatet hamnar här. Appen läser aldrig härifrån. Se molnimport/README.md.';

-- 1) Vilka tabeller som finns här, och hur de fylls och jämförs.
--    slag:    kopia    = hela tabellen kopieras från public varje natt
--             delkopia = bara rader för objekt som körts de senaste 21 dagarna (stora tabeller)
--             tom      = börjar tom varje natt (GPS-spåren, 5 GB)
--             vy       = importen läser bara; vy över public med enbart SELECT
--    jamfor:  hel = hela tabellen · filer = rader från filerna båda har läst · objekt = objekt som molnets filer rörde
--             gps = filerna båda läst, via objekt · hpr = hpr_stammar via hpr_filer · nej
--    raknas:  false = appen ändrar också tabellen under dagen; skillnader visas men fäller inte jämförelsen
create table if not exists skugga.lista (
  tabell text primary key,
  slag text not null check (slag in ('kopia', 'delkopia', 'tom', 'vy')),
  urval text,
  jamfor text not null default 'nej' check (jamfor in ('hel', 'filer', 'objekt', 'gps', 'hpr', 'nej')),
  raknas boolean not null default true
);
revoke all on skugga.lista from public, anon, authenticated;
grant select on skugga.lista to service_role;

insert into skugga.lista (tabell, slag, urval, jamfor, raknas) values
  ('fakt_produktion',                       'kopia', null, 'hel', true),
  ('fakt_tid',                              'kopia', null, 'hel', true),
  ('fakt_skift',                            'kopia', null, 'hel', true),
  ('fakt_avbrott',                          'kopia', null, 'hel', true),
  ('fakt_sortiment',                        'kopia', null, 'hel', true),
  ('fakt_lass',                             'kopia', null, 'hel', true),
  ('fakt_lass_sortiment',                   'kopia', null, 'hel', true),
  ('fakt_skotning_status',                  'kopia', null, 'hel', true),
  ('fakt_kalibrering',                      'kopia', null, 'hel', true),
  ('fakt_kalibrering_historik',             'kopia', null, 'hel', true),
  ('fakt_maskin_statistik',                 'kopia', null, 'hel', true),
  ('mom_tider',                             'kopia', null, 'hel', true),
  ('maskin_service',                        'kopia', null, 'hel', true),
  ('detalj_kontroll_stam',                  'kopia', null, 'hel', true),
  ('detalj_kontroll_stock',                 'kopia', null, 'hel', true),
  ('detalj_kontroll_stock_matpunkt',        'kopia', null, 'hel', true),
  ('dim_sortiment',                         'kopia', null, 'hel', true),
  ('dim_sortiment_pris',                    'kopia', null, 'hel', true),
  ('dim_tradslag',                          'kopia', null, 'hel', true),
  ('dim_operator',                          'kopia', null, 'hel', true),
  ('dim_destination',                       'kopia', null, 'hel', true),
  ('dim_objekt_sortiment_fonster',          'kopia', null, 'hel', true),
  ('dim_objekt_sortiment_fonster_historik', 'kopia', null, 'hel', true),
  ('hpr_filer',                             'kopia', null, 'hel', true),
  ('meta_importerade_filer',                'kopia', null, 'filer', true),
  ('import_fel',                            'kopia', null, 'filer', true),
  ('dim_objekt',                            'kopia', null, 'hel', false),
  ('dim_maskin',                            'kopia', null, 'hel', false),
  ('objekt',                                'kopia', null, 'hel', false),
  ('objekt_alt_nummer',                     'kopia', null, 'hel', false),
  ('arbetsdag',                             'kopia', null, 'hel', false),
  ('maskin_ko',                             'kopia', null, 'hel', false),
  ('detalj_stam',  'delkopia', 'objekt_id in (select objekt_id from public.fakt_produktion where datum >= current_date - 21)', 'objekt', true),
  ('detalj_stock', 'delkopia', 'objekt_id in (select objekt_id from public.fakt_produktion where datum >= current_date - 21)', 'objekt', true),
  ('hpr_stammar',  'delkopia', 'hpr_fil_id in (select id from public.hpr_filer where created_at > now() - interval ''21 days'')', 'hpr', true),
  ('detalj_gps_spar',                       'tom', null, 'gps', true),
  ('extra_tid',                             'vy', null, 'nej', true),
  ('maskiner',                              'vy', null, 'nej', true),
  ('operator_medarbetare',                  'vy', null, 'nej', true),
  ('hyttspar',                              'vy', null, 'nej', true),
  ('skotare_objekt_manuell',                'vy', null, 'nej', true),
  ('vy_uppf_prod_per_objekt',               'vy', null, 'nej', true),
  ('helikopter_lass',                       'vy', null, 'nej', true)
on conflict (tabell) do update set slag = excluded.slag, urval = excluded.urval, jamfor = excluded.jamfor, raknas = excluded.raknas;

-- 2) Tabellerna (struktur, index och standardvärden som i public; egna sekvenser) och vyerna.
do $$
declare
  r record;
  c record;
  seq text;
begin
  for r in select tabell, slag from skugga.lista order by tabell loop
    if r.slag = 'vy' then
      execute format('create or replace view skugga.%1$I with (security_invoker = true) as select * from public.%1$I', r.tabell);
      execute format('revoke all on skugga.%I from public, anon, authenticated, service_role', r.tabell);
      execute format('grant select on skugga.%I to service_role', r.tabell);
      continue;
    end if;

    execute format('create table if not exists skugga.%1$I (like public.%1$I including all)', r.tabell);

    -- Standardvärden som pekar på public:s sekvenser får egna sekvenser här (annars förbrukar molnet appens id-nummer).
    for c in
      select column_name, column_default from information_schema.columns
      where table_schema = 'skugga' and table_name = r.tabell and column_default like 'nextval(%'
        and column_default not like '%skugga.%'
    loop
      seq := left(r.tabell || '_' || c.column_name, 59) || '_seq';
      execute format('create sequence if not exists skugga.%I', seq);
      execute format('alter table skugga.%I alter column %I set default nextval(%L)', r.tabell, c.column_name, 'skugga.' || seq);
      execute format('alter sequence skugga.%I owned by skugga.%I.%I', seq, r.tabell, c.column_name);
      execute format('revoke all on sequence skugga.%I from public, anon, authenticated', seq);
      execute format('grant usage, select, update on sequence skugga.%I to service_role', seq);
    end loop;

    execute format('alter table skugga.%I enable row level security', r.tabell);
    execute format('revoke all on skugga.%I from public, anon, authenticated', r.tabell);
    execute format('grant select, insert, update, delete on skugga.%I to service_role', r.tabell);
  end loop;
end $$;

-- 3) Två funktioner som kopior mot skugga-tabellerna. Texten tas ur public, så kopian är alltid samma som appens.
create or replace function skugga._kopiera_funktion(p_namn text) returns void
language plpgsql set search_path = pg_catalog as $$
declare
  def text;
begin
  def := pg_get_functiondef(('public.' || p_namn)::regproc);
  if position(('FUNCTION public.' || p_namn || '(') in def) = 0 then
    raise exception 'skugga: kunde inte läsa public.%', p_namn;
  end if;
  def := replace(def, 'FUNCTION public.' || p_namn || '(', 'FUNCTION skugga.' || p_namn || '(');
  def := regexp_replace(def, E'\n SET search_path TO [^\n]*', '', 'g');
  if position(E'\n LANGUAGE plpgsql' in def) = 0 then
    raise exception 'skugga: public.% är inte plpgsql', p_namn;
  end if;
  def := replace(def, E'\n LANGUAGE plpgsql', E'\n LANGUAGE plpgsql\n SET search_path TO skugga, public');
  execute def;
  execute format('revoke all on function skugga.%I from public, anon, authenticated', p_namn);
end $$;
revoke all on function skugga._kopiera_funktion(text) from public, anon, authenticated, service_role;

select skugga._kopiera_funktion('rebuild_fakt_sortiment');
grant execute on function skugga.rebuild_fakt_sortiment(text, text) to service_role;
-- Metaradens vakt läser import_fel; i skuggan ska den läsa skuggans import_fel.
select skugga._kopiera_funktion('mif_markera_delvis_fel');

-- 4) BEFORE-triggrarna. Uttömmande lista över funktioner som bara ändrar raden de sitter på (lästa 2026-12-15).
do $$
declare
  t record;
  def text;
  gammal_sokvag text := current_setting('search_path');
  sakra constant text[] := array[
    'opti_tid_flagga', 'opti_tid_markera_gammal_import', 'detalj_stam_behall_harledd_tidpunkt',
    'dim_objekt_egen_skotning_fran_jobb', 'dim_objekt_rensa_auto_ifyllt', 'satt_uppdaterad_tid',
    'fpr_lass_tid_flagga', 'fpr_tid_markera_gammal_import', 'fakt_skift_bara_utoka', 'fpr_skotstatus_tid_flagga',
    'objekt_status_auto_vakt', 'mif_markera_delvis_fel'];
begin
  perform set_config('search_path', 'pg_catalog', true);  -- så att pg_get_triggerdef skriver ut public.-namn
  for t in
    select tg.oid, tg.tgname, c.relname, p.proname
    from pg_trigger tg
    join pg_class c on c.oid = tg.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    join pg_proc p on p.oid = tg.tgfoid
    where n.nspname = 'public' and not tg.tgisinternal
      and (tg.tgtype & 2) = 2  -- BEFORE
      and c.relname in (select tabell from skugga.lista where slag <> 'vy')
  loop
    if not (t.proname = any (sakra)) then
      raise exception 'skugga: okänd BEFORE-trigger %.% (%). Läs funktionen och lägg till den i listan om den bara ändrar raden.',
        t.relname, t.tgname, t.proname;
    end if;
    def := pg_get_triggerdef(t.oid);
    def := replace(def, ' ON public.' || t.relname || ' ', ' ON skugga.' || t.relname || ' ');
    if t.proname = 'mif_markera_delvis_fel' then
      def := replace(def, 'public.mif_markera_delvis_fel(', 'skugga.mif_markera_delvis_fel(');
    end if;
    if position(' ON skugga.' in def) = 0 then
      raise exception 'skugga: kunde inte flytta trigger %.%: %', t.relname, t.tgname, def;
    end if;
    execute format('drop trigger if exists %I on skugga.%I', t.tgname, t.relname);
    execute def;
  end loop;
  perform set_config('search_path', gammal_sokvag, true);
end $$;

-- 5) Omgångar, körningar och jämförelser.
create table if not exists skugga.omgang (
  id bigint generated always as identity primary key,
  startad timestamptz not null default now(),
  kopierade jsonb
);
create table if not exists skugga.korning (
  omgang bigint not null references skugga.omgang (id) on delete cascade,
  inkorg_id bigint not null,
  filnamn text not null,
  status text not null check (status in ('i_kopian', 'ok', 'fel', 'hoppad')),
  fel text,
  sekunder numeric,
  tid timestamptz not null default now(),
  primary key (omgang, inkorg_id)
);
create table if not exists skugga.jamforelse (
  id bigint generated always as identity primary key,
  omgang bigint not null references skugga.omgang (id) on delete cascade,
  tid timestamptz not null default now(),
  lika boolean not null,
  resultat jsonb not null
);
comment on table skugga.korning is 'Varje inkorgsfil molnet läst i en omgång: ok, fel (med orsak), hoppad, eller i_kopian (datorn hade redan läst den).';
comment on table skugga.jamforelse is 'Nattens jämförelse molnet mot datorn. lika = inga skillnader i tabeller som räknas och samma filer lästa.';
do $$
declare t text;
begin
  foreach t in array array['omgang', 'korning', 'jamforelse'] loop
    execute format('alter table skugga.%I enable row level security', t);
    execute format('revoke all on skugga.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on skugga.%I to service_role', t);
  end loop;
end $$;

-- 6) Nästa filer för molnet: inkorgens filer de senaste tre dagarna som omgången inte läst, äldst först.
create or replace function skugga.nasta_filer(p_max integer default 20)
returns table (inkorg_id bigint, filnamn text, filtyp text, lagring_sokvag text, packad boolean, mottagen_tid timestamptz)
language sql stable security definer set search_path = skugga, public as $$
  select i.id, i.filnamn, i.filtyp, i.lagring_sokvag, coalesce(i.packad, false), i.mottagen_tid
  from public.maskinfil_inkorg i
  where i.mottagen_tid > now() - interval '3 days'
    and exists (select 1 from skugga.omgang)
    and not exists (select 1 from skugga.korning k
                    where k.omgang = (select max(id) from skugga.omgang) and k.inkorg_id = i.id)
  order by i.mottagen_tid, i.id
  limit greatest(1, least(p_max, 200))
$$;

-- 7) Börja om: töm skuggan och kopiera datorns data (körs av natt() nedan; stoppar inte appen, skuggan är egen). Filer som datorn redan läst efter att de kom till inkorgen är med i
--    kopian och märks i_kopian; resten läser molnet själv.
create or replace function skugga.aterstall() returns jsonb
language plpgsql security definer set search_path = skugga, public set statement_timeout = '15min' as $$
declare
  r record;
  s record;
  kol text;
  n bigint;
  ny bigint;
  ut jsonb := '{}';
begin
  perform pg_advisory_xact_lock(hashtext('skugga.aterstall'));
  for r in select tabell, slag, urval from skugga.lista where slag <> 'vy' order by tabell loop
    execute format('alter table skugga.%I disable trigger user', r.tabell);
    execute format('truncate skugga.%I', r.tabell);
    select string_agg(quote_ident(column_name), ', ' order by ordinal_position) into kol
    from information_schema.columns
    where table_schema = 'skugga' and table_name = r.tabell and is_generated = 'NEVER';
    if r.slag = 'kopia' then
      execute format('insert into skugga.%1$I (%2$s) select %2$s from public.%1$I', r.tabell, kol);
    elsif r.slag = 'delkopia' then
      execute format('insert into skugga.%1$I (%2$s) select %2$s from public.%1$I where %3$s', r.tabell, kol, r.urval);
    end if;
    get diagnostics n = row_count;
    if r.slag = 'tom' then n := 0; end if;
    ut := ut || jsonb_build_object(r.tabell, n);
    for s in
      select column_name, pg_get_serial_sequence(format('skugga.%I', r.tabell), column_name) as seq
      from information_schema.columns
      where table_schema = 'skugga' and table_name = r.tabell and column_default like 'nextval(%'
    loop
      if s.seq is not null then
        execute format('select setval(%L, coalesce((select max(%I) from skugga.%I), 0) + 1, false)', s.seq, s.column_name, r.tabell);
      end if;
    end loop;
    execute format('alter table skugga.%I enable trigger user', r.tabell);
  end loop;

  insert into skugga.omgang (kopierade) values (ut) returning id into ny;
  insert into skugga.korning (omgang, inkorg_id, filnamn, status)
  select ny, i.id, i.filnamn, 'i_kopian'
  from public.maskinfil_inkorg i
  where i.mottagen_tid > now() - interval '3 days'
    and exists (select 1 from public.meta_importerade_filer m
                where m.filnamn = i.filnamn and m.status = 'OK'
                  and m.importerad_tid >= i.mottagen_tid - interval '30 minutes');
  get diagnostics n = row_count;
  return jsonb_build_object('omgang', ny, 'kopierade', ut, 'i_kopian', n);
end $$;

-- 8) Jämför omgången: molnets resultat mot datorns. Kolumner som bara säger NÄR eller VILKET radnummer
--    (id, skapad/uppdaterad/importerad, interna id-pekare) och vädret (hämtas vid importen) jämförs inte.
create or replace function skugga.jamfor() returns jsonb
language plpgsql security definer set search_path = skugga, public set statement_timeout = '15min' as $$
declare
  o record;
  r record;
  kol text;
  urval text;
  kalla_d text;
  kalla_m text;
  f_moln text[];
  f_dator text[];
  f_bada text[];
  bara_d bigint;
  bara_m bigint;
  rader_d bigint;
  rader_m bigint;
  ex_d jsonb;
  ex_m jsonb;
  tabeller jsonb := '[]';
  lika boolean;
  ut jsonb;
begin
  select * into o from skugga.omgang order by id desc limit 1;
  if o.id is null then
    raise exception 'skugga: ingen omgång att jämföra';
  end if;

  select coalesce(array_agg(distinct filnamn), '{}') into f_moln from skugga.meta_importerade_filer
  where status = 'OK' and importerad_tid > o.startad;
  select coalesce(array_agg(distinct filnamn), '{}') into f_dator from public.meta_importerade_filer
  where status = 'OK' and importerad_tid > o.startad;
  select coalesce(array_agg(x), '{}') into f_bada from (select unnest(f_moln) intersect select unnest(f_dator)) q(x);

  for r in select tabell, jamfor, raknas from skugga.lista where jamfor <> 'nej' order by raknas desc, tabell loop
    select string_agg(format('%1$I::text as %1$I', column_name), ', ' order by ordinal_position) into kol
    from information_schema.columns
    where table_schema = 'skugga' and table_name = r.tabell
      and column_name not in ('id', 'lass_id', 'stam_id', 'mom_fil_id', 'hpr_fil_id', 'weather_at_harvest', 'tid')
      and column_name !~ '(^|_)(skapad|uppdaterad|created|updated|importerad)(_|$)';

    kalla_d := format('public.%I', r.tabell);
    kalla_m := format('skugga.%I', r.tabell);
    urval := 'true';
    if r.jamfor = 'filer' then
      urval := format('filnamn = any (%L::text[])', f_bada);
    elsif r.jamfor = 'objekt' then
      urval := format('objekt_id in (select objekt_id from skugga.%I where filnamn = any (%L::text[]))', r.tabell, f_bada);
    elsif r.jamfor = 'gps' then
      -- GPS-spåren har en rad per fil; jämför bara filerna båda läst (objekt_id-indexet gör det snabbt).
      urval := format('objekt_id in (select objekt_id from skugga.%I where filnamn = any (%L::text[])) and filnamn = any (%L::text[])',
                      r.tabell, f_bada, f_bada);
    elsif r.jamfor = 'hpr' then
      select string_agg(format('s.%1$I::text as %1$I', column_name), ', ' order by ordinal_position) into kol
      from information_schema.columns
      where table_schema = 'skugga' and table_name = 'hpr_stammar' and column_name not in ('id', 'hpr_fil_id');
      kol := 'f.filnamn::text as filnamn, ' || kol;
      kalla_d := 'public.hpr_stammar s join public.hpr_filer f on f.id = s.hpr_fil_id';
      kalla_m := 'skugga.hpr_stammar s join skugga.hpr_filer f on f.id = s.hpr_fil_id';
      urval := format('f.filnamn = any (%L::text[])', f_bada);
    end if;

    execute format('select count(*) from %s where %s', kalla_d, urval) into rader_d;
    execute format('select count(*) from %s where %s', kalla_m, urval) into rader_m;
    execute format('select count(*) from (select %1$s from %2$s where %4$s except all select %1$s from %3$s where %4$s) x',
                   kol, kalla_d, kalla_m, urval) into bara_d;
    execute format('select count(*) from (select %1$s from %3$s where %4$s except all select %1$s from %2$s where %4$s) x',
                   kol, kalla_d, kalla_m, urval) into bara_m;
    ex_d := null;
    ex_m := null;
    if bara_d > 0 then
      execute format('select jsonb_agg(to_jsonb(x)) from (select %1$s from %2$s where %4$s except all select %1$s from %3$s where %4$s limit 3) x',
                     kol, kalla_d, kalla_m, urval) into ex_d;
    end if;
    if bara_m > 0 then
      execute format('select jsonb_agg(to_jsonb(x)) from (select %1$s from %3$s where %4$s except all select %1$s from %2$s where %4$s limit 3) x',
                     kol, kalla_d, kalla_m, urval) into ex_m;
    end if;
    tabeller := tabeller || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
      'tabell', r.tabell, 'raknas', r.raknas, 'rader_dator', rader_d, 'rader_moln', rader_m,
      'bara_dator', bara_d, 'bara_moln', bara_m, 'exempel_dator', ex_d, 'exempel_moln', ex_m)));
  end loop;

  lika := cardinality(f_moln) = cardinality(f_bada) and cardinality(f_dator) = cardinality(f_bada)
          and not exists (select 1 from jsonb_array_elements(tabeller) t
                          where (t->>'raknas')::boolean and ((t->>'bara_dator')::bigint > 0 or (t->>'bara_moln')::bigint > 0));
  ut := jsonb_build_object(
    'omgang', o.id, 'fran', o.startad, 'till', now(), 'lika', lika,
    'filer', jsonb_build_object(
      'moln', cardinality(f_moln), 'dator', cardinality(f_dator), 'bada', cardinality(f_bada),
      'bara_moln', (select coalesce(jsonb_agg(x), '[]') from (select unnest(f_moln) except select unnest(f_bada)) q(x)),
      'bara_dator', (select coalesce(jsonb_agg(x), '[]') from (select unnest(f_dator) except select unnest(f_bada)) q(x)),
      'fel_i_molnet', (select coalesce(jsonb_agg(jsonb_build_object('filnamn', filnamn, 'fel', fel)), '[]')
                       from skugga.korning where omgang = o.id and status = 'fel')),
    'tabeller', tabeller);
  insert into skugga.jamforelse (omgang, lika, resultat) values (o.id, lika, ut);
  return ut;
end $$;

-- 9) Natten: jämför, börja sedan om. Körs av pg_cron i databasen (PostgREST stoppar en fråga efter 8 s; kopian tar längre).
--    Går jämförelsen inte att göra skrivs felet som en jämförelse som inte är lika, och omstarten görs ändå.
create or replace function skugga.natt() returns jsonb
language plpgsql security definer set search_path = skugga, public set statement_timeout = '30min' as $$
declare
  j jsonb;
  a jsonb;
  o bigint;
begin
  select max(id) into o from skugga.omgang;
  if o is not null then
    begin
      j := skugga.jamfor();
    exception when others then
      j := jsonb_build_object('fel', sqlerrm);
      insert into skugga.jamforelse (omgang, lika, resultat) values (o, false, j);
    end;
  end if;
  a := skugga.aterstall();
  return jsonb_build_object('jamforelse', j, 'ny_omgang', a);
end $$;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'skugga-natt';
    -- 01:30 UTC = 02:30 svensk vintertid (03:30 sommartid). Maskinerna skickar sällan något då.
    perform cron.schedule('skugga-natt', '30 1 * * *', 'select skugga.natt()');
  end if;
end $$;

revoke all on function skugga.natt() from public, anon, authenticated;
revoke all on function skugga.nasta_filer(integer) from public, anon, authenticated;
revoke all on function skugga.aterstall() from public, anon, authenticated;
revoke all on function skugga.jamfor() from public, anon, authenticated;
grant execute on function skugga.nasta_filer(integer) to service_role;
grant execute on function skugga.aterstall() to service_role;
grant execute on function skugga.jamfor() to service_role;

-- 10) Första omgången börjar nu (annars väntar molnet till natten).
select skugga.aterstall() where not exists (select 1 from skugga.omgang);

-- PostgREST läser om schemat (behövs när skugga redan är exponerat).
notify pgrst, 'reload schema';
