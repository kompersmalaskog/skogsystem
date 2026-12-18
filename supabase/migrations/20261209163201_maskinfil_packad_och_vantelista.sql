-- Molnimporten: stora filer packas, och en fil som inte går att spara stoppar inte de andra.
--
-- 9 dec 2026: H8E:s HPR-filer (Gallring Santhe, kumulativ, 21 265 stammar) kom aldrig in i inkorgen. Den första
-- (06:25 UTC) gick inte att spara, bokmärket stod sedan stilla och varje varv laddade ner allt sedan morgonen igen.
-- Från 14:27 kom inga filer alls in.
--
-- 1) packad: råfilen ligger gzip-packad i bucketen ('<sha>.<typ>.gz'). sha256 och storlek_byte är fortfarande den
--    opackade filens, så samma fil känns igen oavsett hur den sparats. Äldre rader är opackade (false).
-- 2) maskinfil_kalla_vantar: filer som inte gick att spara. Molnimporten provar dem först i varje varv och tar bort
--    raden när filen är sparad. Bokmärket kan då flyttas fram utan att någon fil tappas.
alter table public.maskinfil_inkorg add column if not exists packad boolean not null default false;
comment on column public.maskinfil_inkorg.packad is
  'true = råfilen ligger gzip-packad i bucketen (lagring_sokvag slutar på .gz). sha256/storlek_byte gäller den opackade filen.';

create table if not exists public.maskinfil_kalla_vantar (
  kalla text not null check (kalla in ('onedrive', 'sandare')),
  kalla_ref text not null,
  filnamn text not null,
  filtyp text not null,
  storlek_byte bigint,
  forsok integer not null default 1,
  senaste_fel text,
  forst_sedd timestamptz not null default now(),
  senast_forsok timestamptz not null default now(),
  primary key (kalla, kalla_ref)
);
comment on table public.maskinfil_kalla_vantar is
  'Maskinfiler som molnimporten såg men inte kunde spara. Provas igen varje varv; raden försvinner när filen är sparad.';
alter table public.maskinfil_kalla_vantar enable row level security;
revoke all on public.maskinfil_kalla_vantar from anon, authenticated;
grant select on public.maskinfil_kalla_vantar to authenticated;
create policy maskinfil_kalla_vantar_las_admin on public.maskinfil_kalla_vantar for select to authenticated
  using (public.ar_admin());

create or replace function public.maskinfil_vantar_spara(
  p_kalla text, p_kalla_ref text, p_filnamn text, p_filtyp text, p_storlek_byte bigint, p_fel text)
returns void
language sql
security definer
set search_path to 'public'
as $$
  insert into maskinfil_kalla_vantar (kalla, kalla_ref, filnamn, filtyp, storlek_byte, senaste_fel)
  values (p_kalla, p_kalla_ref, p_filnamn, p_filtyp, p_storlek_byte, p_fel)
  on conflict (kalla, kalla_ref) do update
     set forsok = maskinfil_kalla_vantar.forsok + 1, senaste_fel = excluded.senaste_fel,
         senast_forsok = now(), filnamn = excluded.filnamn, storlek_byte = excluded.storlek_byte;
$$;
revoke all on function public.maskinfil_vantar_spara(text, text, text, text, bigint, text) from public, anon, authenticated;
grant execute on function public.maskinfil_vantar_spara(text, text, text, text, bigint, text) to service_role;
