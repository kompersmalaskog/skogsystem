-- Skuggläget, rättelse 2026-12-16: kopior ur datorns Behandlade bär namnkrocks-suffixet _YYYYMMDD_HHMMSS (ibland _2 …).
-- Datorn läste samma fil under namnet utan suffix, och molnet läser den nu också så (molnimport/skugga.py basnamn).
-- Därför jämförs inkorgens filer med datorns metarader på basnamnet när omgången märker vad datorn redan läst.
-- Utan det läste molnet om tre gamla filer första natten (Brokamåla och Görgeshult, 14–15 dec).
--
-- Dessutom (18 dec): dim_operator.operator_key jämförs inte. Samma förare har olika nyckel i MOM- och FPR-filen
-- (Max Karlsson A030353_3: 1 och 3), och den fil som läses sist vinner. Ordningen mellan två filer som kommer samma
-- minut kan skilja mellan datorn och molnet. operator_id (som allt pekar på) och namnet jämförs som förut; nyckeln
-- visas i appen bara när namnet saknas.

create or replace function skugga.basnamn(p text) returns text
language sql immutable set search_path = pg_catalog as $$
  select regexp_replace(p, '_\d{8}_\d{6}(_\d+)?(\.[^.]+)$', '\2')
$$;
revoke all on function skugga.basnamn(text) from public, anon, authenticated;
grant execute on function skugga.basnamn(text) to service_role;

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
                where m.filnamn = skugga.basnamn(i.filnamn) and m.status = 'OK'
                  and m.importerad_tid >= i.mottagen_tid - interval '30 minutes');
  get diagnostics n = row_count;
  return jsonb_build_object('omgang', ny, 'kopierade', ut, 'i_kopian', n);
end $$;

revoke all on function skugga.aterstall() from public, anon, authenticated;
grant execute on function skugga.aterstall() to service_role;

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
      and column_name not in ('id', 'lass_id', 'stam_id', 'mom_fil_id', 'hpr_fil_id', 'weather_at_harvest', 'tid', 'operator_key')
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

revoke all on function skugga.jamfor() from public, anon, authenticated;
grant execute on function skugga.jamfor() to service_role;
