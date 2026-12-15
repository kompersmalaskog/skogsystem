-- "Går filerna in?": datorns namnkrock-suffix är samma fil.
--
-- Wisent skickar samma filnamn om och om igen (Görgeshult_Klipp-031226-161210.fpr). Datorn tar in filen och flyttar
-- den till Behandlade; finns namnet redan där får kopian ett suffix: '…161210_20261214_174011.fpr'. Ser molnet filen
-- först EFTER flytten heter den så i inkorgen, men i meta_importerade_filer står originalnamnet.
-- 14 dec 17:40 gav det larmet "1 fil väntar på importdatorn" fast filen var inläst 17:40:13. Falsklarm.
--
-- Jämförelsen tar nu bort suffixet _ÅÅÅÅMMDD_HHMMSS före ändelsen (samma form som unik_destination i
-- skogsmaskin_import_version_6.py) innan den letar i filloggen.
do $$
declare
  src text;
  ny  text;
begin
  select pg_get_functiondef('public.import_larm_kontroll()'::regprocedure) into src;
  if position('_\d{8}_\d{6}' in src) > 0 then
    return;
  end if;
  ny := replace(src,
    'where m.filnamn = i.filnamn);',
    E'where m.filnamn in (i.filnamn, regexp_replace(i.filnamn, \'_\\d{8}_\\d{6}(\\.[^.]+)$\', \'\\1\')));');
  if ny = src then
    raise exception 'import_larm_kontroll ser inte ut som väntat, inget ändrat';
  end if;
  execute ny;
end $$;
