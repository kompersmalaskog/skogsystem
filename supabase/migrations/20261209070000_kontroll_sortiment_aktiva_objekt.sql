-- kontroll_fakt_sortiment_mot_stock: bara objekt med aktivitet senaste p_dagar dagarna (2026-12-09).
--
-- Varför: funktionen summerade ALLA 783 000 stockar varje gång. Med kall cache tog den 9,1 s i prod 2026-12-08
-- (EXPLAIN ANALYZE), och API:t avbryter efter 8 s (statement_timeout för authenticator). gap_check.py fick då
-- HTTP 500 "canceling statement due to statement timeout", och Datahälsan larmade "Sortiment mot stockarna:
-- kunde inte kontrolleras" — ett larm om kontrollen, inte om datan.
--
-- Nu: bara objekt som fått sortiment eller produktion de senaste p_dagar (standard 30) dagarna. Ett avslutat objekt
-- ändras inte, så det finns inget nytt att hitta där. Uppmätt 2026-12-08 med samma urval: 12 objekt, 0,23 s.
-- Hela historiken gav 0 avvikelser samma dag, så inget som larmade tidigare försvinner.
-- Gamla anrop ({p_tolerans: 0.01}) fungerar som förut.

DROP FUNCTION IF EXISTS public.kontroll_fakt_sortiment_mot_stock(numeric);

CREATE FUNCTION public.kontroll_fakt_sortiment_mot_stock(p_tolerans numeric DEFAULT 0.01, p_dagar integer DEFAULT 30)
 RETURNS TABLE(objekt_id text, namn text, huvudtyp text, fakt_sortiment_m3 numeric, stock_m3 numeric, skillnad_m3 numeric, skillnad_pct numeric, fakt_sortiment_rader bigint, stockar bigint, stockar_utan_nyckel bigint, stammar_utan_tidpunkt bigint)
 LANGUAGE sql
 STABLE
AS $function$
  WITH aktiva AS (
    SELECT objekt_id FROM fakt_sortiment WHERE objekt_id IS NOT NULL AND datum >= current_date - p_dagar
    UNION
    SELECT objekt_id FROM fakt_produktion WHERE objekt_id IS NOT NULL AND datum >= current_date - p_dagar),
  fs AS (
    SELECT objekt_id, sum(volym_m3sub) AS m3, count(*) AS rader
    FROM fakt_sortiment WHERE objekt_id IN (SELECT objekt_id FROM aktiva) GROUP BY 1),
  st AS (
    SELECT objekt_id, sum(volym_m3sub) AS m3, count(*) AS n
    FROM detalj_stock
    WHERE stem_key IS NOT NULL AND log_key IS NOT NULL AND objekt_id IN (SELECT objekt_id FROM aktiva)
    GROUP BY 1),
  alla AS (
    SELECT coalesce(fs.objekt_id, st.objekt_id) AS objekt_id,
           coalesce(fs.m3, 0) AS fs_m3, coalesce(st.m3, 0) AS st_m3,
           coalesce(fs.rader, 0) AS fs_rader, coalesce(st.n, 0) AS stockar
    FROM fs FULL JOIN st ON st.objekt_id = fs.objekt_id),
  avvik AS (
    SELECT * FROM alla
    WHERE greatest(fs_m3, st_m3) >= 1
      AND abs(fs_m3 - st_m3) > p_tolerans * greatest(fs_m3, st_m3))
  SELECT a.objekt_id, o.object_name, o.huvudtyp,
         round(a.fs_m3, 1), round(a.st_m3, 1), round(a.fs_m3 - a.st_m3, 1),
         round(100 * abs(a.fs_m3 - a.st_m3) / greatest(a.fs_m3, a.st_m3), 1),
         a.fs_rader, a.stockar,
         (SELECT count(*) FROM detalj_stock k
           WHERE k.objekt_id = a.objekt_id AND (k.stem_key IS NULL OR k.log_key IS NULL)),
         (SELECT count(*) FROM detalj_stam s WHERE s.objekt_id = a.objekt_id AND s.tidpunkt IS NULL)
  FROM avvik a LEFT JOIN dim_objekt o ON o.objekt_id = a.objekt_id
  ORDER BY abs(a.fs_m3 - a.st_m3) DESC;
$function$;

GRANT EXECUTE ON FUNCTION public.kontroll_fakt_sortiment_mot_stock(numeric, integer) TO authenticated, service_role;
