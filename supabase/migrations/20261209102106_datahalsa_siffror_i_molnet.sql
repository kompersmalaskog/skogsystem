-- Datahälsa "Stämmer siffrorna?": två kontroller flyttar från importdatorn till molnet.
--
-- 'stammar_utan_stockar' och 'fakt_sortiment_mot_stock' var redan rena databasfrågor, men det var gap_check.py på
-- datorn som anropade dem (06:30 och 18:30). Var datorn av fick vi inget svar alls (9 dec: ingen körning 06:30).
-- Nu kör pg_cron dem varje timme och skriver samma statusrader. Datorn får gärna skriva dem också tills den
-- stängs av: samma funktioner, samma svar.
--
-- En kontroll som inte går att köra skriver 'OKÄND' med felet, aldrig 'OK'.
create or replace function public.datahalsa_siffror_kontroll()
returns text
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_nu    timestamptz := now();
  v_rader text[];
  v_status text;
  v_text  text;
begin
  -- ── Stammar utan stockar ──
  begin
    select coalesce(array_agg(format('STAMMAR UTAN STOCKAR %s %s: %s stammar (%s, %s) men inga joinbara stockar — läs om filen',
             r.objekt_id, left(coalesce(r.namn, '?'), 30), r.stammar, r.kalla, coalesce(r.forsta::text, 'datum saknas'))), '{}')
      into v_rader
      from kontroll_stammar_utan_stockar(100) r;
    v_status := case when cardinality(v_rader) > 0 then 'LARM' else 'OK' end;
    v_text := case when cardinality(v_rader) > 0 then left(array_to_string(v_rader, E'\n'), 1500)
                   else 'Alla objekt med stammar har stockar' end;
  exception when others then
    v_rader := '{}'; v_status := 'OKÄND'; v_text := left('Kunde inte kontrolleras: ' || sqlerrm, 1500);
  end;
  insert into meta_datahalsa_status (id, kord_tid, status, larm_antal, sammanfattning)
  values ('stammar_utan_stockar', v_nu, v_status, cardinality(v_rader), v_text)
  on conflict (id) do update set kord_tid = excluded.kord_tid, status = excluded.status,
     larm_antal = excluded.larm_antal, sammanfattning = excluded.sammanfattning;

  -- ── Sortimentet mot stockarna (aktiva objekt, 1 %) ──
  begin
    select coalesce(array_agg(format('FAKT_SORTIMENT MOT STOCK %s %s: fakt_sortiment %s m³, stockar %s m³ (%s %%) — %s',
             r.objekt_id, left(coalesce(r.namn, '?'), 30), r.fakt_sortiment_m3, r.stock_m3, r.skillnad_pct,
             case when coalesce(r.stockar, 0) = 0 then 'inga joinbara stockar'
                  when coalesce(r.stammar_utan_tidpunkt, 0) > 0 then r.stammar_utan_tidpunkt || ' stammar utan tidpunkt'
                  when coalesce(r.fakt_sortiment_rader, 0) = 0 then 'ingen fakt_sortiment'
                  else 'ombyggnad saknas?' end)), '{}')
      into v_rader
      from kontroll_fakt_sortiment_mot_stock(0.01) r;
    v_status := case when cardinality(v_rader) > 0 then 'LARM' else 'OK' end;
    v_text := case when cardinality(v_rader) > 0 then left(array_to_string(v_rader, E'\n'), 1500)
                   else 'fakt_sortiment och stockarna säger samma sak för alla objekt' end;
  exception when others then
    v_rader := '{}'; v_status := 'OKÄND'; v_text := left('Kunde inte kontrolleras: ' || sqlerrm, 1500);
  end;
  insert into meta_datahalsa_status (id, kord_tid, status, larm_antal, sammanfattning)
  values ('fakt_sortiment_mot_stock', v_nu, v_status, cardinality(v_rader), v_text)
  on conflict (id) do update set kord_tid = excluded.kord_tid, status = excluded.status,
     larm_antal = excluded.larm_antal, sammanfattning = excluded.sammanfattning;

  return 'klar';
end $$;

revoke all on function public.datahalsa_siffror_kontroll() from public, anon, authenticated;

-- Varje timme, minut 40 (import-larm går :00/:15/:30/:45, avslut_ur_maskindata :25).
select cron.schedule('datahalsa-siffror', '40 * * * *', 'select public.datahalsa_siffror_kontroll()');
