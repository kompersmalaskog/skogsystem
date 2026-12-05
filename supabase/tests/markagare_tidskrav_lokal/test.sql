-- Prov för markagare_tidskrav. Varje kontroll säger OK eller kastar.
\set ON_ERROR_STOP on
insert into medarbetare values
  ('00000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000a', 'admin'),
  ('00000000-0000-0000-0000-00000000000f', '10000000-0000-0000-0000-00000000000f', 'forare'),
  ('00000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-00000000000b', 'maskin');
insert into objekt values ('20000000-0000-0000-0000-000000000001', 'Bondeskog', 'Anna Berg');

-- ── Admin lägger in, skapad_av sätts av databasen och kan inte förfalskas ───────────
set role authenticated;
select set_config('test.uid', '10000000-0000-0000-0000-00000000000a', false);
insert into markagare_tidskrav (objekt_id, vad, nar_typ, datum, skapad_av)
  values ('20000000-0000-0000-0000-000000000001', 'gallring', 'manad', '2027-02-01', '00000000-0000-0000-0000-00000000000f');
insert into markagare_tidskrav (markagare, plats_text, vad, nar_typ, datum, anteckning)
  values ('Sven Ek', 'Bjällerhult', 'grot', 'senast', '2027-03-15', 'ska plantera v. 14');
insert into markagare_tidskrav (objekt_id, vad, nar_typ, datum)
  values ('20000000-0000-0000-0000-000000000001', 'grot', 'senast', '2027-03-15');
do $$ declare v uuid; n int; begin
  select skapad_av into v from markagare_tidskrav where vad = 'gallring';
  if v <> '00000000-0000-0000-0000-00000000000a' then raise exception 'FEL: skapad_av ska vara den inloggade, är %', v; end if;
  select count(*) into n from markagare_tidskrav where objekt_id = '20000000-0000-0000-0000-000000000001';
  if n <> 2 then raise exception 'FEL: två krav på samma objekt ska gå, fick %', n; end if;
  raise notice 'OK  admin skapar; skapad_av = den inloggade; flera krav per objekt';
end $$;

-- ── Ogiltiga rader nekas ─────────────────────────────────────────────────────────
do $$ begin
  begin insert into markagare_tidskrav (vad, nar_typ, datum) values ('gallring', 'senast', '2027-01-01');
    raise exception 'FEL: krav utan objekt och utan markägare gick in'; exception when check_violation then null; end;
  begin insert into markagare_tidskrav (markagare, vad, nar_typ, datum) values ('X', 'gallring', 'manad', '2027-02-15');
    raise exception 'FEL: månadskrav mitt i månaden gick in'; exception when check_violation then null; end;
  begin insert into markagare_tidskrav (markagare, vad, nar_typ, datum) values ('X', 'plantering', 'senast', '2027-02-15');
    raise exception 'FEL: okänt vad gick in'; exception when check_violation then null; end;
  begin insert into markagare_tidskrav (markagare, vad, nar_typ, datum) values ('X', 'ris_ut', 'senast', '2027-02-15');
    raise exception 'FEL: det gamla vad-värdet ris_ut gick in'; exception when check_violation then null; end;
  insert into markagare_tidskrav (markagare, vad, nar_typ, datum) values ('X', 'slutavverkning', 'senast', '2027-02-15'), ('X', 'energiklippning', 'senast', '2027-02-15');
  delete from markagare_tidskrav where markagare = 'X';
  begin insert into markagare_tidskrav (markagare, vad, nar_typ, datum) values ('X', 'gallring', 'ungefar', '2027-02-15');
    raise exception 'FEL: okänd nar_typ gick in'; exception when check_violation then null; end;
  begin insert into markagare_tidskrav (markagare, vad, nar_typ, datum, lat) values ('X', 'gallring', 'senast', '2027-02-15', 56.6);
    raise exception 'FEL: lat utan lng gick in'; exception when check_violation then null; end;
  begin insert into markagare_tidskrav (markagare, vad, nar_typ, datum) values ('X', 'gallring', 'senast', '0002-02-15');
    raise exception 'FEL: år 0002 gick in'; exception when check_violation then null; end;
  begin insert into markagare_tidskrav (markagare, vad, nar_typ, datum) values ('   ', 'gallring', 'senast', '2027-02-15');
    raise exception 'FEL: tomt namn utan objekt gick in'; exception when check_violation then null; end;
  begin insert into markagare_tidskrav (objekt_id, vad, nar_typ, datum) values (gen_random_uuid(), 'gallring', 'senast', '2027-02-15');
    raise exception 'FEL: krav på ett objekt som inte finns gick in'; exception when foreign_key_violation then null; end;
  raise notice 'OK  ogiltiga rader nekas (inget objekt/namn, månad mitt i, okänt vad/när, halv plats, orimligt år)';
end $$;

-- ── Koppla senare, bocka av, skapad_av står kvar ────────────────────────────────
update markagare_tidskrav set objekt_id = '20000000-0000-0000-0000-000000000001', skapad_av = null where markagare = 'Sven Ek';
update markagare_tidskrav set klar_at = now() where vad = 'gallring';
do $$ declare r record; begin
  select * into r from markagare_tidskrav where markagare = 'Sven Ek';
  if r.objekt_id is null then raise exception 'FEL: kopplingen till objektet sparades inte'; end if;
  if r.skapad_av <> '00000000-0000-0000-0000-00000000000a' then raise exception 'FEL: skapad_av ändrades av en update'; end if;
  if r.andrad_at is null then raise exception 'FEL: andrad_at sattes inte'; end if;
  select * into r from markagare_tidskrav where vad = 'gallring';
  if r.klar_av <> '00000000-0000-0000-0000-00000000000a' then raise exception 'FEL: klar_av ska vara den som bockade av'; end if;
  raise notice 'OK  kopplas till objekt senare; klar_av = den som bockade; skapad_av orörd';
end $$;
update markagare_tidskrav set klar_at = null where vad = 'gallring';
do $$ begin
  if exists (select 1 from markagare_tidskrav where vad = 'gallring' and klar_av is not null) then raise exception 'FEL: klar_av stod kvar när kravet öppnades igen'; end if;
  raise notice 'OK  öppnas igen: klar_av rensas';
end $$;

-- ── Föraren läser men skriver inte ──────────────────────────────────────────────
select set_config('test.uid', '10000000-0000-0000-0000-00000000000f', false);
do $$ declare n int; begin
  select count(*) into n from markagare_tidskrav;
  if n <> 3 then raise exception 'FEL: föraren ska läsa alla 3 krav, läste %', n; end if;
  begin insert into markagare_tidskrav (markagare, vad, nar_typ, datum) values ('Y', 'gallring', 'senast', '2027-02-15');
    raise exception 'FEL: föraren kunde skapa'; exception when insufficient_privilege then null; end;
  update markagare_tidskrav set anteckning = 'hackad';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FEL: föraren ändrade % rader', n; end if;
  delete from markagare_tidskrav;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FEL: föraren raderade % rader', n; end if;
  raise notice 'OK  föraren läser alla, skapar/ändrar/raderar inget';
end $$;

-- ── Maskinkontot läser men skriver inte ─────────────────────────────────────────
select set_config('test.uid', '10000000-0000-0000-0000-00000000000b', false);
do $$ declare n int; begin
  select count(*) into n from markagare_tidskrav;
  if n <> 3 then raise exception 'FEL: maskinkontot ska läsa, läste %', n; end if;
  begin insert into markagare_tidskrav (markagare, vad, nar_typ, datum) values ('Y', 'gallring', 'senast', '2027-02-15');
    raise exception 'FEL: maskinkontot kunde skapa'; exception when insufficient_privilege then null; end;
  raise notice 'OK  maskinkontot läser, skapar inget';
end $$;

-- ── Objektet tas bort: kravet blir okopplat, aldrig borta ───────────────────────
reset role;
delete from objekt where id = '20000000-0000-0000-0000-000000000001';
do $$ declare n int; begin
  select count(*) into n from markagare_tidskrav;
  if n <> 3 then raise exception 'FEL: krav försvann när objektet togs bort (% kvar)', n; end if;
  if exists (select 1 from markagare_tidskrav where objekt_id is not null) then raise exception 'FEL: kopplingen stod kvar'; end if;
  if exists (select 1 from markagare_tidskrav where vad = 'gallring' and (markagare is distinct from 'Anna Berg' or plats_text is distinct from 'Bondeskog')) then
    raise exception 'FEL: markägare och trakt fylldes inte i ur objektet';
  end if;
  if not exists (select 1 from markagare_tidskrav where markagare = 'Sven Ek' and plats_text = 'Bjällerhult') then
    raise exception 'FEL: det inskrivna namnet skrevs över av objektets';
  end if;
  raise notice 'OK  objektet borttaget: kraven finns kvar, okopplade, med markägare och trakt i ord';
end $$;
