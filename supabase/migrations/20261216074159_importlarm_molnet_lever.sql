-- "Går filerna in?": larma när MOLNET slutar läsa maskinfilerna.
--
-- 9–11 dec stod molnimporten still i två dygn (Railways provperiod tog slut) och ingenting i Datahälsan märkte det:
-- datorn tog ju in filerna. När datorn stängs av är molnet den enda vägen in, så det måste larma själv.
--
-- Molnimporten (Railway) sparar sitt bokmärke i OneDrive varje varv, en gång i minuten, också när inga filer kommit
-- (maskinfil_kalla_lage.uppdaterad). Två nya rader i import_larm_kontroll():
--   1. Bokmärket äldre än 30 min (eller saknas): "Molnet har inte läst maskinfilerna sedan kl 08:12".
--      30 min ger plats för en omstart/ny version (några minuter) utan falsklarm.
--   2. En fil har stått i väntelistan (maskinfil_kalla_vantar) i över 2 h: "1 fil har inte gått att spara i molnet sedan kl X".
-- Larmet går som förut till admins som notis ("Importen felar").
do $$
declare
  src    text;
  ny     text;
  ankare text := E'  for r in\n    select t.maskin_id, coalesce(d.visningsnamn, t.maskin_id) namn, t.senast';
begin
  select pg_get_functiondef('public.import_larm_kontroll()'::regprocedure) into src;
  if position('maskinfil_kalla_lage' in src) > 0 then
    return;
  end if;
  ny := replace(src, ankare,
    E'  select max(l.uppdaterad) into v_forst from maskinfil_kalla_lage l where l.kalla = ''onedrive'';\n'
    || E'  if v_forst is null then\n'
    || E'    v_rader := v_rader || ''Molnet har aldrig läst maskinfilerna''::text;\n'
    || E'  elsif v_forst < v_nu - interval ''30 minutes'' then\n'
    || E'    v_rader := v_rader || format(''Molnet har inte läst maskinfilerna sedan %s'',\n'
    || E'      case when (v_forst at time zone ''Europe/Stockholm'')::date = v_idag\n'
    || E'           then to_char(v_forst at time zone ''Europe/Stockholm'', ''"kl" HH24:MI'')\n'
    || E'           else to_char(v_forst at time zone ''Europe/Stockholm'', ''FMDD/FMMM "kl" HH24:MI'') end);\n'
    || E'  end if;\n\n'
    || E'  select count(*), min(w.forst_sedd) into v_n, v_forst\n'
    || E'    from maskinfil_kalla_vantar w\n'
    || E'   where w.forst_sedd < v_nu - interval ''2 hours'';\n'
    || E'  if v_n > 0 then\n'
    || E'    v_rader := v_rader || format(''%s %s inte gått att spara i molnet sedan kl %s'',\n'
    || E'      v_n, case when v_n = 1 then ''fil har'' else ''filer har'' end,\n'
    || E'      to_char(v_forst at time zone ''Europe/Stockholm'', ''HH24:MI''));\n'
    || E'  end if;\n\n'
    || ankare);
  if ny = src then
    raise exception 'import_larm_kontroll ser inte ut som väntat, inget ändrat';
  end if;
  execute ny;
end $$;
