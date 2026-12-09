-- Datahälsa "Går filerna in?": molnet ser filerna, datorn ska ta in dem.
--
-- Molnimporten (Railway) lägger varje maskinfil i maskinfil_inkorg några minuter efter att maskinen skickat den.
-- Ligger en fil där i två timmar utan att importdatorn har tagit in den (ingen rad i meta_importerade_filer)
-- är det DATORN som står, inte maskinen. Det är skillnaden som larmet hittills inte kunde se.
--
-- Två timmar, inte mindre: 9 dec låg morgonens tre första filer 93 minuter innan datorn tog dem.
-- Bara de senaste 24 timmarna, så att gamla filer från innan inkorgen fanns aldrig larmar.
-- Larmet och push-notisen följer import_larm_kontroll() som förut: öppnas med texten, stängs vid nästa lyckade fil.
--
-- Ändringen läggs in i den körda definitionen (som 20261125092801), så inget annat i funktionen ändras.
do $$
declare
  src text;
  ny  text;
begin
  select pg_get_functiondef('public.import_larm_kontroll()'::regprocedure) into src;
  if position('väntar på importdatorn' in src) > 0 then
    return;
  end if;

  ny := replace(src, E'  v_n      int;\n', E'  v_n      int;\n  v_forst  timestamptz;\n');
  ny := replace(ny, E'  for r in\n    select t.maskin_id',
    E'  select count(*), min(i.mottagen_tid) into v_n, v_forst\n' ||
    E'    from maskinfil_inkorg i\n' ||
    E'   where i.mottagen_tid > v_nu - interval \'24 hours\'\n' ||
    E'     and i.mottagen_tid < v_nu - interval \'2 hours\'\n' ||
    E'     and i.filtyp in (\'mom\', \'hpr\', \'hqc\', \'fpr\')\n' ||
    E'     and not exists (select 1 from meta_importerade_filer m where m.filnamn = i.filnamn);\n' ||
    E'  if v_n > 0 then\n' ||
    E'    v_rader := v_rader || format(\'%s %s väntar på importdatorn sedan kl %s\',\n' ||
    E'      v_n, case when v_n = 1 then \'fil\' else \'filer\' end,\n' ||
    E'      to_char(v_forst at time zone \'Europe/Stockholm\', \'HH24:MI\'));\n' ||
    E'  end if;\n\n' ||
    E'  for r in\n    select t.maskin_id');

  if ny = src or position('v_forst  timestamptz' in ny) = 0 or position('väntar på importdatorn' in ny) = 0 then
    raise exception 'import_larm_kontroll ser inte ut som väntat, inget ändrat';
  end if;
  execute ny;
end $$;
