-- Minimal databas för att köra 20261215190319_skugga_molnimport.sql lokalt. Kör (från repo-roten):
--   createdb sk && psql sk -v ON_ERROR_STOP=1 -f supabase/tests/skugga_molnimport_lokal/stub.sql \
--     -f supabase/migrations/20261215190319_skugga_molnimport.sql -f supabase/tests/skugga_molnimport_lokal/test.sql
-- Funktionerna och triggrarna är prod-texten (läst 2026-12-15), tabellerna i stub_tabeller.sql.
do $$ begin create role anon; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
do $$ begin create role service_role bypassrls; exception when duplicate_object then null; end $$;
create schema if not exists auth;
create or replace function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;

\ir stub_tabeller.sql

grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;

CREATE OR REPLACE FUNCTION public.opti_tid_fran_utc(v timestamp with time zone, ar_utc boolean)
 RETURNS timestamp with time zone LANGUAGE sql STABLE PARALLEL SAFE
AS $function$
  SELECT CASE WHEN v IS NULL OR ar_utc THEN v ELSE (v AT TIME ZONE 'Europe/Stockholm') AT TIME ZONE 'UTC' END
$function$;
CREATE OR REPLACE FUNCTION public.opti_tid_lokal(t timestamp with time zone, ar_utc boolean)
 RETURNS timestamp without time zone LANGUAGE sql STABLE PARALLEL SAFE
AS $function$
  SELECT CASE WHEN t IS NULL THEN NULL WHEN ar_utc THEN t AT TIME ZONE 'Europe/Stockholm' ELSE t AT TIME ZONE 'UTC' END
$function$;
CREATE OR REPLACE FUNCTION public.opti_tid_utc(t timestamp with time zone, ar_utc boolean)
 RETURNS timestamp with time zone LANGUAGE sql STABLE PARALLEL SAFE
AS $function$
  SELECT CASE WHEN t IS NULL OR ar_utc THEN t ELSE (t AT TIME ZONE 'UTC') AT TIME ZONE 'Europe/Stockholm' END
$function$;
CREATE OR REPLACE FUNCTION public.opti_tid_markera_gammal_import() RETURNS trigger LANGUAGE plpgsql
AS $function$
BEGIN
  IF NEW.tid_ar_utc IS NOT TRUE THEN PERFORM set_config('app.opti_tid_gammal_import', '1', true); END IF;
  RETURN NEW;
END $function$;
CREATE OR REPLACE FUNCTION public.opti_tid_flagga() RETURNS trigger LANGUAGE plpgsql
AS $function$
BEGIN
  IF current_setting('app.opti_tid_gammal_import', true) IS DISTINCT FROM '1' OR NEW.tid_ar_utc IS NOT TRUE THEN RETURN NEW; END IF;
  NEW.tid_ar_utc := false;
  RETURN NEW;
END $function$;
CREATE OR REPLACE FUNCTION public.fpr_tid_markera_gammal_import() RETURNS trigger LANGUAGE plpgsql
AS $function$
BEGIN
  IF NEW.tid_ar_utc IS NOT TRUE THEN PERFORM set_config('app.fpr_tid_gammal_import', '1', true); END IF;
  RETURN NEW;
END $function$;
CREATE OR REPLACE FUNCTION public.fpr_lass_tid_flagga() RETURNS trigger LANGUAGE plpgsql
AS $function$ BEGIN RETURN NEW; END $function$;
CREATE OR REPLACE FUNCTION public.fpr_skotstatus_tid_flagga() RETURNS trigger LANGUAGE plpgsql
AS $function$ BEGIN RETURN NEW; END $function$;
CREATE OR REPLACE FUNCTION public.detalj_stam_behall_harledd_tidpunkt() RETURNS trigger LANGUAGE plpgsql
AS $function$
BEGIN
  IF NEW.tidpunkt IS NULL AND OLD.tidpunkt IS NOT NULL AND OLD.tidpunkt_kalla IS NOT NULL THEN
    NEW.tidpunkt := OLD.tidpunkt; NEW.tidpunkt_kalla := OLD.tidpunkt_kalla;
  END IF;
  RETURN NEW;
END $function$;
CREATE OR REPLACE FUNCTION public.dim_objekt_egen_skotning_fran_jobb() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if new.egen_skotning is not true and coalesce(new.vo_nummer, '') <> '' then
    if exists (select 1 from public.objekt o where o.vo_nummer = new.vo_nummer and o.egen_skotning is true) then
      new.egen_skotning := true;
    end if;
  end if;
  return new;
end;
$function$;
CREATE OR REPLACE FUNCTION public.dim_objekt_rensa_auto_ifyllt() RETURNS trigger LANGUAGE plpgsql
AS $function$ BEGIN RETURN NEW; END; $function$;
CREATE OR REPLACE FUNCTION public.satt_uppdaterad_tid() RETURNS trigger LANGUAGE plpgsql
AS $function$ BEGIN NEW.uppdaterad_tid := now(); RETURN NEW; END; $function$;
CREATE OR REPLACE FUNCTION public.fakt_skift_bara_utoka() RETURNS trigger LANGUAGE plpgsql
AS $function$
declare
  o_in timestamptz := opti_tid_utc(old.inloggning_tid, old.tid_ar_utc);
  n_in timestamptz := opti_tid_utc(new.inloggning_tid, new.tid_ar_utc);
begin
  if o_in is not null and (n_in is null or n_in > o_in) then
    new.inloggning_tid := opti_tid_fran_utc(o_in, new.tid_ar_utc);
  end if;
  return new;
end;
$function$;
CREATE OR REPLACE FUNCTION public.objekt_status_auto_vakt() RETURNS trigger LANGUAGE plpgsql
AS $function$
begin
  if new.status is distinct from old.status and coalesce(current_setting('app.status_auto', true), '') <> 'on' then
    new.status_auto_skal := null;
  end if;
  return new;
end
$function$;
CREATE OR REPLACE FUNCTION public.mif_markera_delvis_fel() RETURNS trigger LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare v_tabeller text;
begin
  if new.status = 'OK' then
    select string_agg(distinct tabell, ', ') into v_tabeller
      from import_fel
     where filnamn = new.filnamn and tid > now() - interval '5 minutes';
    if v_tabeller is not null then
      new.status := 'FEL';
      new.felmeddelande := coalesce(new.felmeddelande, 'Delvis import, fel i: ' || v_tabeller);
    end if;
  end if;
  return new;
end $function$;
CREATE OR REPLACE FUNCTION public.rebuild_fakt_sortiment(p_maskin_id text, p_objekt_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
AS $function$
DECLARE
  v_nya int;
BEGIN
  CREATE TEMP TABLE _ny_fakt_sortiment ON COMMIT DROP AS
  SELECT opti_tid_lokal(sm.tidpunkt, sm.tid_ar_utc)::date AS datum, st.maskin_id, st.objekt_id, st.sortiment_id,
         COUNT(*)::int AS stockar, SUM(st.volym_m3sob) AS volym_m3sob, SUM(st.volym_m3sub) AS volym_m3sub
  FROM detalj_stock st
  JOIN detalj_stam sm ON sm.maskin_id = st.maskin_id AND sm.stam_key = st.stem_key AND sm.objekt_id = st.objekt_id
  WHERE st.maskin_id = p_maskin_id AND st.objekt_id = p_objekt_id AND sm.tidpunkt IS NOT NULL
  GROUP BY 1, 2, 3, 4;
  SELECT COUNT(*) INTO v_nya FROM _ny_fakt_sortiment;
  DELETE FROM fakt_sortiment WHERE maskin_id = p_maskin_id AND objekt_id = p_objekt_id;
  INSERT INTO fakt_sortiment (datum, maskin_id, objekt_id, sortiment_id, stockar, volym_m3sob, volym_m3sub)
  SELECT datum, maskin_id, objekt_id, sortiment_id, stockar, volym_m3sob, volym_m3sub FROM _ny_fakt_sortiment;
  RETURN jsonb_build_object('status', 'ombyggd', 'rader_efter', v_nya);
END
$function$;

CREATE TRIGGER aa_opti_tid_flagga BEFORE UPDATE ON public.detalj_gps_spar FOR EACH ROW EXECUTE FUNCTION opti_tid_flagga('tidpunkt');
CREATE TRIGGER aa_opti_tid_markera BEFORE INSERT ON public.detalj_gps_spar FOR EACH ROW EXECUTE FUNCTION opti_tid_markera_gammal_import();
CREATE TRIGGER aa_opti_tid_flagga BEFORE UPDATE ON public.detalj_kontroll_stock FOR EACH ROW EXECUTE FUNCTION opti_tid_flagga('machine_measurement_date', 'operator_measurement_date', 'harvest_date');
CREATE TRIGGER aa_opti_tid_markera BEFORE INSERT ON public.detalj_kontroll_stock FOR EACH ROW EXECUTE FUNCTION opti_tid_markera_gammal_import();
CREATE TRIGGER aa_opti_tid_flagga BEFORE UPDATE ON public.detalj_stam FOR EACH ROW EXECUTE FUNCTION opti_tid_flagga('tidpunkt');
CREATE TRIGGER aa_opti_tid_markera BEFORE INSERT ON public.detalj_stam FOR EACH ROW EXECUTE FUNCTION opti_tid_markera_gammal_import();
CREATE TRIGGER trg_detalj_stam_behall_harledd_tidpunkt BEFORE UPDATE OF tidpunkt ON public.detalj_stam FOR EACH ROW EXECUTE FUNCTION detalj_stam_behall_harledd_tidpunkt();
CREATE TRIGGER dim_objekt_egen_skotning_fran_jobb BEFORE INSERT OR UPDATE OF vo_nummer ON public.dim_objekt FOR EACH ROW EXECUTE FUNCTION dim_objekt_egen_skotning_fran_jobb();
CREATE TRIGGER dim_objekt_rensa_auto_ifyllt BEFORE UPDATE OF skogsagare, inkopare, avverkningsform, bolag, grot_anpassad, huvudtyp, avtalsform ON public.dim_objekt FOR EACH ROW EXECUTE FUNCTION dim_objekt_rensa_auto_ifyllt();
CREATE TRIGGER dim_objekt_satt_uppdaterad_tid BEFORE UPDATE ON public.dim_objekt FOR EACH ROW EXECUTE FUNCTION satt_uppdaterad_tid();
CREATE TRIGGER trg_fakt_lass_tid_flagga BEFORE UPDATE ON public.fakt_lass FOR EACH ROW EXECUTE FUNCTION fpr_lass_tid_flagga();
CREATE TRIGGER trg_fakt_lass_tid_markera BEFORE INSERT ON public.fakt_lass FOR EACH ROW EXECUTE FUNCTION fpr_tid_markera_gammal_import();
CREATE TRIGGER aa_opti_tid_flagga BEFORE UPDATE ON public.fakt_skift FOR EACH ROW EXECUTE FUNCTION opti_tid_flagga('inloggning_tid', 'utloggning_tid', 'maskin_inloggning_tid');
CREATE TRIGGER aa_opti_tid_markera BEFORE INSERT ON public.fakt_skift FOR EACH ROW EXECUTE FUNCTION opti_tid_markera_gammal_import();
CREATE TRIGGER fakt_skift_bara_utoka BEFORE UPDATE ON public.fakt_skift FOR EACH ROW EXECUTE FUNCTION fakt_skift_bara_utoka();
CREATE TRIGGER trg_fakt_skotstatus_tid_flagga BEFORE UPDATE ON public.fakt_skotning_status FOR EACH ROW EXECUTE FUNCTION fpr_skotstatus_tid_flagga();
CREATE TRIGGER trg_fakt_skotstatus_tid_markera BEFORE INSERT ON public.fakt_skotning_status FOR EACH ROW EXECUTE FUNCTION fpr_tid_markera_gammal_import();
CREATE TRIGGER aa_opti_tid_flagga BEFORE UPDATE ON public.hpr_filer FOR EACH ROW EXECUTE FUNCTION opti_tid_flagga('fil_datum');
CREATE TRIGGER aa_opti_tid_markera BEFORE INSERT ON public.hpr_filer FOR EACH ROW EXECUTE FUNCTION opti_tid_markera_gammal_import();
CREATE TRIGGER mif_markera_delvis_fel BEFORE INSERT OR UPDATE ON public.meta_importerade_filer FOR EACH ROW EXECUTE FUNCTION mif_markera_delvis_fel();
CREATE TRIGGER objekt_status_auto_vakt BEFORE UPDATE OF status ON public.objekt FOR EACH ROW EXECUTE FUNCTION objekt_status_auto_vakt();

-- En AFTER-trigger som skriver i en ANNAN tabell (som detalj_stock_ins i prod). Den får aldrig följa med till skuggan.
create table public.andringslogg (tabell text, tid timestamptz default now());
create or replace function public.detalj_stock_ins() returns trigger language plpgsql set search_path = public as $$
begin insert into public.andringslogg (tabell) values (TG_TABLE_SCHEMA || '.' || TG_TABLE_NAME); return null; end $$;
create trigger a_andring_stock_ins after insert on public.detalj_stock for each row execute function public.detalj_stock_ins();
