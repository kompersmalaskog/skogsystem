-- Skuggläget, rättelse 2026-12-16: kopior ur datorns Behandlade bär namnkrocks-suffixet _YYYYMMDD_HHMMSS (ibland _2 …).
-- Datorn läste samma fil under namnet utan suffix, och molnet läser den nu också så (molnimport/skugga.py basnamn).
-- Därför jämförs inkorgens filer med datorns metarader på basnamnet när omgången märker vad datorn redan läst.
-- Utan det läste molnet om tre gamla filer första natten (Brokamåla och Görgeshult, 14–15 dec).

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
