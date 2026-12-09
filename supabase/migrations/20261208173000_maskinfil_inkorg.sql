-- INKORGEN FÖR MASKINFILER (molnimport steg 1, Martin 2026-12-08: "flytta filerna från maskinerna till molnet så appen inte är
-- beroende av att datorn är på … tänk Apple, Tesla, SpaceX").
--
-- Varje fil som en maskin skickar (.mom/.hpr/.hqc/.fpr, och de packade varianterna med z) sparas ORÖRD i den privata bucketen
-- `maskinfiler` och får EN rad här. Raden är kön: status säger om filen väntar, är importerad, eller gick fel (med orsak).
-- Inkorgen bryr sig inte om varifrån filen kom (`kalla`): först OneDrive (som idag), senare Skogsystem Sändare i hytten.
--
-- Steg 1 SKRIVER INGET annat än inkorgen. Datorns import (auto_import_watch.py) går precis som förut; molnet läser bara och
-- sparar en kopia. Ingen fil i OneDrive flyttas eller raderas av molnet.
--
-- En fil känns igen på sitt INNEHÅLL (sha256), aldrig på namnet: samma fil två gånger blir en rad, och bucketens sökväg är
-- innehållets hash (`ab/abcd….hpr`), så en sparad råfil kan aldrig skrivas över med något annat.
--
-- Bara servern (service-nyckeln, molnimporten) skriver. Admin läser (för maskinhälsan i appen, kommer i ett senare steg).
--
-- ⚠ HPR-filer kan vara ~60 MB. Bucketen tillåter 200 MB, men projektets GLOBALA gräns (Supabase → Storage → Settings,
-- "Upload file size limit") måste också vara minst så stor, annars avvisas stora filer med 413.

-- 1) Inkorgen.
create table if not exists public.maskinfil_inkorg (
  id bigint generated always as identity primary key,
  sha256 text not null unique check (sha256 ~ '^[0-9a-f]{64}$'),
  filnamn text not null check (char_length(filnamn) between 1 and 400),
  filtyp text not null check (filtyp in ('mom', 'hpr', 'hqc', 'fpr', 'momz', 'hprz', 'hqcz', 'fprz')),
  storlek_byte bigint not null check (storlek_byte >= 0),
  kalla text not null check (kalla in ('onedrive', 'sandare')),
  kalla_ref text,
  lagring_sokvag text not null unique,
  mottagen_tid timestamptz not null default now(),
  status text not null default 'mottagen' check (status in ('mottagen', 'importerad', 'fel', 'hoppad')),
  forsok integer not null default 0 check (forsok >= 0),
  senaste_fel text,
  behandlad_tid timestamptz
);

comment on table public.maskinfil_inkorg is
  'En rad per mottagen maskinfil (känns igen på sha256). Råfilen ligger orörd i bucketen maskinfiler. Skrivs bara av molnimporten.';
comment on column public.maskinfil_inkorg.kalla_ref is
  'Källans eget id: OneDrive-objektets id, eller Sändarens maskin. Bara för felsökning.';
comment on column public.maskinfil_inkorg.status is
  'mottagen = sparad, väntar på import · importerad · fel (se senaste_fel) · hoppad (medvetet inte importerad, t.ex. okänd typ).';

create index if not exists maskinfil_inkorg_ko on public.maskinfil_inkorg (status, mottagen_tid);

alter table public.maskinfil_inkorg enable row level security;
revoke all on public.maskinfil_inkorg from anon, authenticated;
grant select on public.maskinfil_inkorg to authenticated;
drop policy if exists maskinfil_inkorg_las_admin on public.maskinfil_inkorg;
create policy maskinfil_inkorg_las_admin on public.maskinfil_inkorg for select to authenticated
  using (public.ar_admin());

-- 2) Var varje källa är i sin läsning (OneDrive: Microsofts delta-länk), så att en omstart fortsätter där den slutade.
create table if not exists public.maskinfil_kalla_lage (
  kalla text primary key check (kalla in ('onedrive', 'sandare')),
  lage text not null,
  uppdaterad timestamptz not null default now()
);
comment on table public.maskinfil_kalla_lage is
  'Molnimportens bokmärke per källa (OneDrive: delta-länken). Bara servern läser och skriver.';
alter table public.maskinfil_kalla_lage enable row level security;
revoke all on public.maskinfil_kalla_lage from anon, authenticated;

-- 3) Bucketen: privat, 200 MB per fil. Inga policyer för anon eller inloggade: bara service-nyckeln når filerna.
insert into storage.buckets (id, name, public, file_size_limit)
values ('maskinfiler', 'maskinfiler', false, 209715200)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

-- Verifiering:
--   select id, public, file_size_limit from storage.buckets where id = 'maskinfiler';      → false, 209715200
--   select count(*) from public.maskinfil_inkorg;                                           → 0 direkt efter körning
--   Som inloggad förare: select * from maskinfil_inkorg → 0 rader (RLS), som admin → alla.
--
-- Återställning (inget annat beror på tabellerna i steg 1):
--   drop table if exists public.maskinfil_inkorg; drop table if exists public.maskinfil_kalla_lage;
--   delete from storage.buckets where id = 'maskinfiler';   -- bara när bucketen är tom
