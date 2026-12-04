-- VAR UPPSTOD DET? (egenkontroll, skiss tavla 11, 2026-12-04).
-- Ett Dåligt foto (observation med status 'avvikelse') får en orsak: planeringen, inköpet, skördaren, skotaren, vädret/annat — flera går —
-- och valfritt "vad ändrar vi så det inte händer igen". Appens förslag sparas bredvid valet, så det går att se hur ofta förslaget stämde.
--
-- Fakta om platsen räknas av SERVERN, aldrig av appen: vilka av våra maskiner som körde inom 15 m före fotot (hyttspåret, samma funktion som
-- avvikelsen använder), vem som körde (forare_for_maskin) och regnet dagen innan maskinen var där (rundans sparade väder). Kontexten sparas
-- på raden när den skrivs första gången och ändras aldrig efter det.

create table if not exists public.egenkontroll_orsak (
  punkt_id uuid primary key references public.egenkontroll_punkt(id) on delete cascade,
  egenkontroll_id uuid not null references public.egenkontroll(id) on delete cascade,
  orsaker text[] not null
    check (cardinality(orsaker) between 1 and 5
      and orsaker <@ array['planering','inkop','skordare','skotare','vader_annat']::text[]),
  foreslaget text[] not null default '{}'
    check (foreslaget <@ array['planering','inkop','skordare','skotare','vader_annat']::text[]),
  atgard text check (atgard is null or char_length(atgard) between 1 and 280),
  kontext jsonb,
  skapad_av uuid references public.medarbetare(id),
  skapad_at timestamptz not null default now(),
  andrad_at timestamptz
);

comment on table public.egenkontroll_orsak is
  'Orsaken till ett Dåligt foto i egenkontrollen. orsaker = det som valdes, foreslaget = det appen föreslog, kontext = serverns fakta om platsen (maskiner, förare, regn dagen innan).';

-- Fakta om platsen. Bara läsning; samma svar som sparas på raden.
create or replace function public.egenkontroll_orsak_kontext(p_runda uuid, p_lat double precision, p_lng double precision, p_fore timestamptz default now())
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_objekt uuid;
  v_vader jsonb;
  v_spar jsonb;
  v_maskiner jsonb := '[]'::jsonb;
  v_senaste date;
  v_regn jsonb := null;
  t jsonb;
  v_forare uuid;
  v_namn text;
  v_forarnamn text;
  v_datum date;
begin
  if public.aktuell_medarbetare_id() is null and auth.role() <> 'service_role' then return null; end if;
  select e.objekt_id, e.vader into v_objekt, v_vader from egenkontroll e where e.id = p_runda;
  if v_objekt is null or p_lat is null or p_lng is null then return null; end if;

  v_spar := public.avvikelse_korspar_fore(v_objekt, p_lat, p_lng, coalesce(p_fore, now()), 15);
  for t in select * from jsonb_array_elements(coalesce(v_spar->'traffar', '[]'::jsonb)) loop
    if (t->>'roll') not in ('skordare','skotare') then continue; end if;
    v_datum := ((t->>'senaste')::timestamptz at time zone 'Europe/Stockholm')::date;
    select dm.visningsnamn into v_namn from dim_maskin dm where dm.maskin_id = t->>'maskin_id';
    v_forare := null; v_forarnamn := null;
    begin
      select f.forare_id into v_forare from public.forare_for_maskin(t->>'maskin_id', (t->>'senaste')::timestamptz, null) f limit 1;
    exception when others then v_forare := null;
    end;
    if v_forare is not null then
      select nullif(split_part(trim(m.namn), ' ', 1), '') into v_forarnamn from medarbetare m where m.id = v_forare and m.roll <> 'maskin';
    end if;
    v_maskiner := v_maskiner || jsonb_build_object('roll', t->>'roll', 'maskin_id', t->>'maskin_id', 'namn', v_namn, 'forare', v_forarnamn, 'datum', v_datum);
    if v_senaste is null or v_datum > v_senaste then v_senaste := v_datum; end if;
  end loop;

  -- Regnet dagen innan maskinen senast var här — bara om rundans väder har den dagen. Annars inget, aldrig en gissning.
  if v_senaste is not null and v_vader ? 'dygn' then
    select jsonb_build_object('datum', d->>'datum', 'mm', (d->>'nederbord_mm')::numeric)
      into v_regn
      from jsonb_array_elements(v_vader->'dygn') d
     where d->>'datum' = to_char(v_senaste - 1, 'YYYY-MM-DD') and d->>'nederbord_mm' is not null
     limit 1;
  end if;

  return jsonb_build_object('maskiner', v_maskiner, 'regn', v_regn);
end $$;

revoke all on function public.egenkontroll_orsak_kontext(uuid, double precision, double precision, timestamptz) from public, anon;
grant execute on function public.egenkontroll_orsak_kontext(uuid, double precision, double precision, timestamptz) to authenticated;

-- Servern sätter vem, när och kontexten. Raden hör till en Dåligt-observation i samma runda, och en klar runda är låst.
create or replace function public.egenkontroll_orsak_vakt()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_p record;
begin
  if exists (select 1 from egenkontroll e where e.id = coalesce(new.egenkontroll_id, old.egenkontroll_id) and e.status = 'klar') then
    raise exception 'Egenkontrollen ar avslutad och kan inte andras' using errcode = 'check_violation';
  end if;
  if tg_op = 'DELETE' then return old; end if;

  select p.egenkontroll_id, p.kalla, p.status, p.lat, p.lng, p.besvarad into v_p from egenkontroll_punkt p where p.id = new.punkt_id;
  if not found or v_p.egenkontroll_id <> new.egenkontroll_id then
    raise exception 'Punkten hor inte till rundan' using errcode = '23503';
  end if;
  if v_p.kalla <> 'observation' or v_p.status <> 'avvikelse' then
    raise exception 'Orsak finns bara pa ett Dåligt foto' using errcode = 'check_violation';
  end if;

  if tg_op = 'INSERT' then
    new.skapad_at := now();
    new.andrad_at := null;
    if auth.role() <> 'service_role' then new.skapad_av := public.aktuell_medarbetare_id(); end if;
    new.kontext := public.egenkontroll_orsak_kontext(new.egenkontroll_id, v_p.lat, v_p.lng, coalesce(v_p.besvarad, now()));
  else
    new.punkt_id := old.punkt_id;
    new.egenkontroll_id := old.egenkontroll_id;
    new.skapad_av := old.skapad_av;
    new.skapad_at := old.skapad_at;
    new.kontext := old.kontext;
    new.andrad_at := now();
  end if;
  return new;
end $$;

drop trigger if exists egenkontroll_orsak_vakt on public.egenkontroll_orsak;
create trigger egenkontroll_orsak_vakt
  before insert or update or delete on public.egenkontroll_orsak
  for each row execute function public.egenkontroll_orsak_vakt();

alter table public.egenkontroll_orsak enable row level security;

drop policy if exists egenkontroll_orsak_las on public.egenkontroll_orsak;
create policy egenkontroll_orsak_las on public.egenkontroll_orsak for select to authenticated
  using (public.aktuell_medarbetare_id() is not null);

drop policy if exists egenkontroll_orsak_skriv on public.egenkontroll_orsak;
create policy egenkontroll_orsak_skriv on public.egenkontroll_orsak for insert to authenticated
  with check (public.aktuell_medarbetare_id() is not null);

drop policy if exists egenkontroll_orsak_andra on public.egenkontroll_orsak;
create policy egenkontroll_orsak_andra on public.egenkontroll_orsak for update to authenticated
  using (public.aktuell_medarbetare_id() is not null)
  with check (public.aktuell_medarbetare_id() is not null);

revoke all on public.egenkontroll_orsak from anon;
grant select, insert, update on public.egenkontroll_orsak to authenticated;
