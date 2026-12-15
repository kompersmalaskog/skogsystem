-- Samma funktion som 20261209092649, med taket 14 dygn för maskiner som skickar sällan (kördes som en egen migration i prod).

CREATE OR REPLACE FUNCTION public.maskin_leverans(p_nu timestamptz DEFAULT now())
 RETURNS TABLE(maskin_id text, namn text, lage text, senaste_fil timestamptz, filer_idag integer, vanlig_dag boolean, brukar_borja time, brukar_sluta time, langsta_paus_dygn integer, dygn_sedan numeric)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  WITH nu AS (
    SELECT (p_nu AT TIME ZONE 'Europe/Stockholm') AS nlokal,
           (p_nu AT TIME ZONE 'Europe/Stockholm')::date AS idag,
           extract(isodow FROM p_nu AT TIME ZONE 'Europe/Stockholm')::int AS dow),
  maskiner AS (
    SELECT m.maskin_id, coalesce(nullif(trim(m.visningsnamn), ''), m.modell, m.maskin_id) AS namn
    FROM dim_maskin m, nu
    WHERE m.maskin_id <> 'TEST_MASKIN' AND coalesce(m.sander_filer, true) AND coalesce(m.bekraftad, true)
      AND (m.aktiv_till IS NULL OR m.aktiv_till >= nu.idag)),
  filer AS (
    SELECT f.maskin_id, f.importerad_tid AS t, (f.importerad_tid AT TIME ZONE 'Europe/Stockholm') AS lokal
    FROM meta_importerade_filer f, nu
    WHERE f.importerad_tid > p_nu - interval '28 days' AND f.importerad_tid <= p_nu
      AND f.maskin_id IN (SELECT maskin_id FROM maskiner)),
  dagar AS (
    SELECT maskin_id, lokal::date AS dag, min(lokal::time) AS forst, max(lokal::time) AS sist
    FROM filer, nu WHERE lokal::date < nu.idag GROUP BY 1, 2),
  -- Samma veckodag de fyra senaste veckorna: skickade maskinen minst tre av fyra är det en vanlig dag.
  veckodag AS (
    SELECT d.maskin_id, count(*) AS antal,
           percentile_disc(0.5) WITHIN GROUP (ORDER BY d.forst) AS forst,
           percentile_disc(0.5) WITHIN GROUP (ORDER BY d.sist) AS sist
    FROM dagar d, nu WHERE extract(isodow FROM d.dag)::int = nu.dow GROUP BY 1),
  paus AS (
    SELECT maskin_id, max(glapp) AS langsta FROM (
      SELECT maskin_id, dag - lag(dag) OVER (PARTITION BY maskin_id ORDER BY dag) AS glapp FROM dagar) g
    GROUP BY 1),
  idag AS (
    SELECT f.maskin_id, count(*) FILTER (WHERE f.lokal::date = nu.idag) AS n, max(f.t) AS senaste
    FROM filer f, nu GROUP BY 1)
  SELECT m.maskin_id, m.namn,
    CASE
      WHEN i.senaste IS NULL THEN 'ingen_data'
      -- Vanlig dag: skickar maskinen mitt på dagen är den på väg. Tre timmar utan fil när den brukar skicka = tyst.
      WHEN coalesce(v.antal, 0) >= 3 THEN
        CASE
          WHEN coalesce(i.n, 0) = 0 AND nu.nlokal::time > v.forst + interval '2 hours' THEN 'tyst'
          WHEN coalesce(i.n, 0) = 0 THEN 'inte_borjat'
          WHEN nu.nlokal::time >= v.sist THEN 'klar'
          WHEN p_nu - i.senaste > interval '3 hours' THEN 'tyst'
          ELSE 'skickar'
        END
      -- Skickar sällan (filerna samlar flera dagar): tyst först när pausen är längre än den längsta på fyra veckor, minst 7 och högst 14 dygn.
      WHEN p_nu - i.senaste > make_interval(days => least(14, greatest(7, coalesce(p.langsta, 0) + 1))) AND nu.dow <= 5 THEN 'tyst'
      WHEN coalesce(i.n, 0) > 0 THEN 'skickar'
      ELSE 'vilar'
    END AS lage,
    i.senaste, coalesce(i.n, 0)::int, coalesce(v.antal, 0) >= 3, v.forst, v.sist, p.langsta::int,
    round(extract(epoch FROM p_nu - i.senaste) / 86400, 1)
  FROM maskiner m CROSS JOIN nu
  LEFT JOIN veckodag v ON v.maskin_id = m.maskin_id
  LEFT JOIN paus p ON p.maskin_id = m.maskin_id
  LEFT JOIN idag i ON i.maskin_id = m.maskin_id
  ORDER BY m.namn;
$function$;
