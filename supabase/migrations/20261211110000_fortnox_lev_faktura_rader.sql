-- Ej bokförda leverantörsfakturor ur Fortnox (Martin 2026-12-11: "sten koll på varje maskin").
--
-- Resultatvyn läser bara BOKFÖRDA verifikat (fortnox_voucher_rows). En leverantörsfaktura som är registrerad men inte bokförd är en
-- kostnad som finns men inte syns: 2026-12-11 låg 16 fakturor på 316 846 kr (inkl. moms) i Fortnox som "Ej bokförda". Den här tabellen
-- är en ÖGONBLICKSBILD av dem — synken (/api/fortnox/sync-supplier-invoices) skriver alla rader med ett nytt synk_id och tar sedan bort
-- de gamla, så en faktura som bokförts försvinner härifrån och syns i stället i fortnox_voucher_rows. Aldrig båda.
--
-- Raderna läses och räknas aldrig ihop med de bokförda talen: vyn visar dem som en egen rad i datakollen.

create table if not exists public.fortnox_lev_faktura_rader (
  id             bigserial primary key,
  synk_id        uuid not null,
  given_number   int not null,          -- Fortnox löpnummer (GivenNumber)
  leverantor     text,
  fakturadatum   date not null,
  row_num        int not null,
  account        text not null,
  debit          numeric not null default 0,
  credit         numeric not null default 0,
  costcenter     text,
  project        text,
  synced_at      timestamptz not null default now(),
  unique (synk_id, given_number, row_num)
);

create index if not exists idx_lev_faktura_rader_synk on public.fortnox_lev_faktura_rader (synk_id);

-- Synkens läge, bredvid de andra Fortnox-synkarnas.
alter table public.fortnox_sync_state
  add column if not exists lev_last_sync_at timestamptz,
  add column if not exists lev_last_status  text,      -- 'ok' | 'fel' | 'pågår' | 'saknar_behorighet'
  add column if not exists lev_last_error   text,
  add column if not exists lev_count        int,
  add column if not exists lev_synk_id      uuid;      -- den ögonblicksbild som gäller

-- Samma skydd som de andra Fortnox-tabellerna: bara admin (20260524153759), och aldrig ett maskinkonto (20261120150002).
alter table public.fortnox_lev_faktura_rader enable row level security;
drop policy if exists fortnox_lev_faktura_rader_admin on public.fortnox_lev_faktura_rader;
create policy fortnox_lev_faktura_rader_admin on public.fortnox_lev_faktura_rader
  for all to authenticated using (ar_admin()) with check (ar_admin());
drop policy if exists maskinkonto_nekar on public.fortnox_lev_faktura_rader;
create policy maskinkonto_nekar on public.fortnox_lev_faktura_rader as restrictive
  for all to authenticated using (not (select public.ar_maskinkonto())) with check (not (select public.ar_maskinkonto()));
