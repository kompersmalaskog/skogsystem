-- Larm som VISADES sparas, och maskinkontots kvittenser får en förare (2026-12-01, Martin).
--
-- 1. larm_visat: varje gång ett larmkort visas i körvyn (stora kartan eller minifönstret) sparas förare, maskin, objekt, markör, typ, avstånd och
--    tid — också när ingen trycker Sett. Förut fanns bara en anonym rad i fart_logg. Sett-tiden sätts på samma rad (`sett_at`) så uppföljningen
--    kan säga "visade N · kvitterade M" utan att gissa. Skrivs av appen som den inloggade; tiden kläms av servern; raderna går aldrig att ändra
--    eller radera (utom att `sett_at` sätts en gång, via larm_visat_sett). BARA ADMIN läser; förare och maskinkonton skriver sina egna rader men läser dem aldrig.
-- 2. Maskinkonton (H8E -26 m.fl., roll 'maskin') har ingen egen förare: `kvittens_satt_utford` slog bara upp roll 'forare', så Oskars och Martins
--    kvittenser stod på "H8E -26" (utford_kalla 'inloggad'). Nu slås föraren upp också för ett maskinkonto: Opti-passet först, sedan
--    skördarfilerna (fakt_produktion: den enda förare som producerat på maskinen den dagen), annars den inloggade. Maskinen ligger kvar som källa.
--
-- Additiv. Ingenting raderas. Ändrar bara `utford_*` på kvittenser som skrivits av ett maskinkonto.

-- ── Förare ur skördarfilerna ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────
-- Den enda förare (kopplad via operator_medarbetare) som har produktion på maskinen den svenska dagen. Två förare samma dag = en gissning = inget svar.
create or replace function public.produktion_forare(p_maskin text, p_tid timestamptz)
returns uuid language sql stable security definer set search_path = public as $$
  with d as (
    select distinct p.operator_id
    from fakt_produktion p
    where p.maskin_id = p_maskin
      and p.operator_id is not null
      and p.datum = (p_tid at time zone 'Europe/Stockholm')::date
  )
  select om.medarbetare_id
  from d join operator_medarbetare om on om.operator_id = d.operator_id
  where (select count(*) from d) = 1;
$$;

-- Opti-passet först, sedan skördarfilerna. Svarar med föraren och var svaret kom ifrån; null = vet inte.
create or replace function public.utford_forare(p_maskin text, p_tid timestamptz)
returns table (forare_id uuid, kalla text) language plpgsql stable security definer set search_path = public as $$
declare v uuid;
begin
  v := opti_forare(p_maskin, p_tid);
  if v is not null then return query select v, 'opti'::text; return; end if;
  v := produktion_forare(p_maskin, p_tid);
  if v is not null then return query select v, 'produktion'::text; return; end if;
end $$;

revoke all on function public.produktion_forare(text, timestamptz) from public, anon, authenticated;
revoke all on function public.utford_forare(text, timestamptz) from public, anon, authenticated;
grant execute on function public.produktion_forare(text, timestamptz) to service_role;
grant execute on function public.utford_forare(text, timestamptz) to service_role;

-- 'produktion' är en tredje källa.
alter table public.korvy_kvittens_forare drop constraint if exists korvy_kvittens_forare_utford_kalla_check;
alter table public.korvy_kvittens_forare add constraint korvy_kvittens_forare_utford_kalla_check check (utford_kalla is null or utford_kalla in ('opti', 'produktion', 'inloggad'));
alter table public.kommentar_sett_forare drop constraint if exists kommentar_sett_forare_utford_kalla_check;
alter table public.kommentar_sett_forare add constraint kommentar_sett_forare_utford_kalla_check check (utford_kalla is null or utford_kalla in ('opti', 'produktion', 'inloggad'));

-- Kvittenserna: förare OCH maskinkonton räknas. forare_id rörs aldrig (enhetens nyckel); den rättade föraren ligger i utford_av.
create or replace function public.kvittens_satt_utford()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  w record;
  f record;
  t timestamptz;
begin
  new.utford_av := new.forare_id;
  new.utford_kalla := 'inloggad';
  begin
    t := coalesce((to_jsonb(new) ->> 'kvitterad_at'), (to_jsonb(new) ->> 'sett_at'))::timestamptz;
    select m.roll, m.maskin_id into w from medarbetare m where m.id = new.forare_id;
    if w.roll in ('forare', 'maskin') and w.maskin_id is not null and t is not null then
      select * into f from utford_forare(w.maskin_id, t);
      if f.forare_id is not null then new.utford_av := f.forare_id; new.utford_kalla := f.kalla; end if;
    end if;
  exception when others then
    raise warning 'kvittens_satt_utford: %', sqlerrm;
  end;
  return new;
end $$;

-- ── larm_visat ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.larm_visat (
  id            uuid primary key,
  objekt_id     uuid not null references public.objekt(id) on delete cascade,
  marker_id     text not null,
  forare_id     uuid not null references public.medarbetare(id) on delete cascade,
  forare_namn   text,
  maskin_id     text,
  utford_av     uuid references public.medarbetare(id) on delete set null,
  utford_kalla  text check (utford_kalla is null or utford_kalla in ('opti', 'produktion', 'inloggad')),
  marker_type   text,
  marker_name   text,
  grupp         text,
  avstand_m     integer,
  okvitterad    boolean not null default true,
  visad_at      timestamptz not null default now(),
  sett_at       timestamptz,
  skapad_at     timestamptz not null default now(),
  check (sett_at is null or sett_at >= visad_at)
);
create index if not exists larm_visat_objekt_idx on public.larm_visat (objekt_id, visad_at);
create index if not exists larm_visat_forare_idx on public.larm_visat (forare_id, visad_at);

alter table public.larm_visat enable row level security;
-- Bara ADMIN läser (Martin 2026-12-01: förarna ska aldrig se hur ofta de larmat). Förare och maskinkonton får SKRIVA sina egna rader men inte läsa dem.
create policy larm_visat_sel on public.larm_visat for select to authenticated
  using (public.ar_admin());
create policy larm_visat_ins on public.larm_visat for insert to authenticated
  with check (forare_id = public.korvy_min_medarbetare());
-- Ingen update-policy: en UPDATE med WHERE kräver att raden går att LÄSA, och föraren läser inte. Sett sätts i stället via larm_visat_sett() nedan (egen rad, en gång).
-- Ingen delete-policy: en visad varning raderas aldrig.

-- INSERT: visningens tid är enhetens (kön kan skickas timmar senare) men kläms till [nu − 7 dygn, nu]; förare ur Opti/skördarfilerna.
create or replace function public.larm_visat_fore_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  w record;
  f record;
  maskin text;
begin
  new.skapad_at := now();
  new.visad_at := least(now(), greatest(coalesce(new.visad_at, now()), now() - interval '7 days'));
  new.sett_at := null;
  new.utford_av := new.forare_id;
  new.utford_kalla := 'inloggad';
  begin
    select m.roll, m.maskin_id into w from medarbetare m where m.id = new.forare_id;
    maskin := coalesce(w.maskin_id, new.maskin_id);
    if new.maskin_id is null then new.maskin_id := maskin; end if;
    if w.roll in ('forare', 'maskin') and maskin is not null then
      select * into f from utford_forare(maskin, new.visad_at);
      if f.forare_id is not null then new.utford_av := f.forare_id; new.utford_kalla := f.kalla; end if;
    end if;
  exception when others then
    raise warning 'larm_visat_fore_insert: %', sqlerrm;
  end;
  return new;
end $$;

-- UPDATE: bara `sett_at` får sättas, en gång. Tiden är enhetens (kläms mellan visningen och nu).
create or replace function public.larm_visat_fore_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce(current_setting('app.forare_omrakning', true), '') = 'on' then
    -- omräkningen (ny Opti-fil / kopplad profil) får bara röra utford_*
    new.sett_at := old.sett_at; new.visad_at := old.visad_at;
    return new;
  end if;
  if old.sett_at is not null then raise exception 'larm_visat: Sett är redan satt' using errcode = '42501'; end if;
  if (new.id, new.objekt_id, new.marker_id, new.forare_id, new.forare_namn, new.maskin_id, new.marker_type, new.marker_name, new.grupp, new.avstand_m, new.okvitterad, new.visad_at, new.skapad_at)
     is distinct from (old.id, old.objekt_id, old.marker_id, old.forare_id, old.forare_namn, old.maskin_id, old.marker_type, old.marker_name, old.grupp, old.avstand_m, old.okvitterad, old.visad_at, old.skapad_at) then
    raise exception 'larm_visat: bara sett_at får ändras' using errcode = '42501';
  end if;
  new.utford_av := old.utford_av; new.utford_kalla := old.utford_kalla;
  new.sett_at := least(now(), greatest(coalesce(new.sett_at, now()), old.visad_at));
  return new;
end $$;

create or replace trigger larm_visat_insert before insert on public.larm_visat for each row execute function public.larm_visat_fore_insert();
create or replace trigger larm_visat_update before update on public.larm_visat for each row execute function public.larm_visat_fore_update();

-- Sett på en egen visning. En vanlig UPDATE går inte (föraren får inte läsa raden, och en UPDATE med WHERE räknar då 0 rader utan fel); funktionen rör bara den egna raden, bara en gång.
create or replace function public.larm_visat_sett(p_id uuid, p_tid timestamptz)
returns boolean language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  update public.larm_visat set sett_at = coalesce(p_tid, now())
    where id = p_id and forare_id = public.korvy_min_medarbetare() and sett_at is null;
  get diagnostics n = row_count;
  return n > 0;
end $$;
revoke all on function public.larm_visat_sett(uuid, timestamptz) from public, anon;
grant execute on function public.larm_visat_sett(uuid, timestamptz) to authenticated;

comment on table public.larm_visat is
  'Varje larmkort som visades i körvyn (stora kartan eller minifönstret): vem, vilken maskin, vilket objekt/markör, avstånd, när — och när Sett trycktes (sett_at). Beviset på att föraren varnades, med eller utan Sett.';

-- ── Omräkningen ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
-- Som del 3 i "Föraren från Opti", men maskinkonton (roll 'maskin') räknas med och larm_visat ingår. Ändrar bara utford_*; tiderna är skyddade.
create or replace function public.forare_rakna_om(p_maskin text, p_fran timestamptz, p_till timestamptz)
returns void language plpgsql security definer set search_path = public as $$
declare
  d1 date := (p_fran at time zone 'Europe/Stockholm')::date - 1;
  d2 date := (p_till at time zone 'Europe/Stockholm')::date + 1;
begin
  if p_maskin is null or p_fran is null or p_till is null then return; end if;
  perform set_config('app.forare_omrakning', 'on', true);
  update skotar_lass set forare_kalla = forare_kalla
    where maskin_id = p_maskin and status <> 'struket' and datum between d1 and d2
      and coalesce(bekraftad_tid, skapad) between p_fran and p_till;
  update objekt_besok_kvittens set forare_kalla = forare_kalla
    where maskin_id = p_maskin and not coalesce(testlage, false) and kvitterad_at between p_fran and p_till;
  update korvy_kvittens_forare k set utford_kalla = k.utford_kalla
    from medarbetare m
    where m.id = k.forare_id and m.roll in ('forare', 'maskin') and m.maskin_id = p_maskin and k.kvitterad_at between p_fran and p_till;
  update kommentar_sett_forare k set utford_kalla = k.utford_kalla
    from medarbetare m
    where m.id = k.forare_id and m.roll in ('forare', 'maskin') and m.maskin_id = p_maskin and k.sett_at between p_fran and p_till;
  update larm_visat v set utford_kalla = v.utford_kalla
    where v.maskin_id = p_maskin and v.visad_at between p_fran and p_till;
  perform set_config('app.forare_omrakning', 'off', true);
end $$;

revoke all on function public.forare_rakna_om(text, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.forare_rakna_om(text, timestamptz, timestamptz) to service_role;

-- larm_visat har en egen utford-uträkning vid omräkning: samma regel som vid insert.
create or replace function public.larm_visat_rakna_om_utford()
returns trigger language plpgsql security definer set search_path = public as $$
declare f record;
begin
  if coalesce(current_setting('app.forare_omrakning', true), '') <> 'on' then return new; end if;
  begin
    select * into f from utford_forare(new.maskin_id, new.visad_at);
    if f.forare_id is not null then new.utford_av := f.forare_id; new.utford_kalla := f.kalla; end if;
  exception when others then
    raise warning 'larm_visat_rakna_om_utford: %', sqlerrm;
  end;
  return new;
end $$;
create or replace trigger larm_visat_utford before update on public.larm_visat for each row execute function public.larm_visat_rakna_om_utford();

-- ── Engångsrättning: kvittenser som maskinkonton redan skrivit ──────────────────────────────────────────────────────────────────────────────────
do $$
begin
  perform set_config('app.forare_omrakning', 'on', true);
  update public.korvy_kvittens_forare k set utford_kalla = k.utford_kalla
    from public.medarbetare m where m.id = k.forare_id and m.roll = 'maskin';
  update public.kommentar_sett_forare k set utford_kalla = k.utford_kalla
    from public.medarbetare m where m.id = k.forare_id and m.roll = 'maskin';
  perform set_config('app.forare_omrakning', 'off', true);
end $$;
