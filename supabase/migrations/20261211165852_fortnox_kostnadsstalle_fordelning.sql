-- Intäkt som saknar kostnadsställe i Fortnox men som hör till en känd maskin.
-- Martin 2026-12-11: "rättar du bara i appen" — Fortnox rörs inte. Resultatvyn
-- (/api/fortnox/result-per-costcenter, lib/ekonomi/fordelning.ts) flyttar beloppet
-- från "utan kostnadsställe" till kostnadsstället. Företagets total ändras aldrig.
create table if not exists public.fortnox_kostnadsstalle_fordelning (
  id               bigint generated always as identity primary key,
  voucher_series   text    not null,
  voucher_number   int     not null,
  transaction_date date    not null,
  account          text    not null,
  costcenter       text    not null,
  belopp           numeric(14,2) not null check (belopp > 0),
  faktura          text,
  kommentar        text,
  skapad           timestamptz not null default now()
);
create index if not exists fortnox_ks_fordelning_dag on public.fortnox_kostnadsstalle_fordelning (transaction_date);

-- Bara admin, aldrig ett maskinkonto — samma som övriga Fortnox-tabeller.
alter table public.fortnox_kostnadsstalle_fordelning enable row level security;
drop policy if exists fortnox_kostnadsstalle_fordelning_admin on public.fortnox_kostnadsstalle_fordelning;
create policy fortnox_kostnadsstalle_fordelning_admin on public.fortnox_kostnadsstalle_fordelning
  for all to authenticated using (ar_admin()) with check (ar_admin());
drop policy if exists maskinkonto_nekar on public.fortnox_kostnadsstalle_fordelning;
create policy maskinkonto_nekar on public.fortnox_kostnadsstalle_fordelning as restrictive
  for all to authenticated using (not (select public.ar_maskinkonto())) with check (not (select public.ar_maskinkonto()));

-- Uppdraget norrut v17–26 (Kungsberget/Storvik/Ryd): Scorpion (SCO) + Elefanten A110148 (M10).
-- Skördarrader → SCO, skotarrader → M10, dieselindex delat i samma proportion per faktura.
-- Flytt (161 910 kr) och boende (27 671 kr) står kvar utan kostnadsställe (Martin 2026-12-11).
-- Summa: SCO 1 402 390,75 kr, M10 927 199,27 kr, totalt 2 329 590,02 kr (öre ur fakturaraderna).
insert into public.fortnox_kostnadsstalle_fordelning (voucher_series, voucher_number, transaction_date, account, costcenter, belopp, faktura, kommentar)
select v.* from (values
  ('B',104,'2026-05-27'::date,'3001','SCO', 25324.19,'2026106','Uppdrag norrut: skördare + dieselindex'),
  ('B',104,'2026-05-27'::date,'3001','M10', 15429.88,'2026106','Uppdrag norrut: skotare + dieselindex'),
  ('B',105,'2026-05-27'::date,'3001','SCO', 49035.65,'2026107','Uppdrag norrut: skördare + dieselindex'),
  ('B',105,'2026-05-27'::date,'3001','M10', 38458.48,'2026107','Uppdrag norrut: skotare + dieselindex'),
  ('B',106,'2026-05-29'::date,'3001','SCO',557589.82,'2026108','Uppdrag norrut: skördare + dieselindex'),
  ('B',106,'2026-05-29'::date,'3001','M10',437180.06,'2026108','Uppdrag norrut: skotare + dieselindex'),
  ('B',123,'2026-07-03'::date,'3001','SCO', 16811.59,'2026125','Uppdrag norrut: skördare + dieselindex'),
  ('B',123,'2026-07-03'::date,'3001','M10', 11506.60,'2026125','Uppdrag norrut: skotare + dieselindex'),
  ('B',124,'2026-07-03'::date,'3001','SCO', 15197.68,'2026126','Uppdrag norrut: skördare + dieselindex'),
  ('B',124,'2026-07-03'::date,'3001','M10', 13045.79,'2026126','Uppdrag norrut: skotare + dieselindex'),
  ('B',125,'2026-07-03'::date,'3001','SCO', 21643.67,'2026127','Uppdrag norrut: skördare + dieselindex'),
  ('B',125,'2026-07-03'::date,'3001','M10', 23765.60,'2026127','Uppdrag norrut: skotare + dieselindex'),
  ('B',126,'2026-07-03'::date,'3001','SCO',246333.25,'2026128','Uppdrag norrut: skördare + dieselindex'),
  ('B',126,'2026-07-03'::date,'3001','M10',192140.69,'2026128','Uppdrag norrut: skotare + dieselindex'),
  ('B',127,'2026-07-03'::date,'3001','SCO', 60998.01,'2026129','Uppdrag norrut: skördare + dieselindex'),
  ('B',128,'2026-07-03'::date,'3001','SCO', 19665.78,'2026130','Uppdrag norrut: skördare + dieselindex'),
  ('B',129,'2026-07-03'::date,'3001','SCO',153756.81,'2026131','Uppdrag norrut: skördare + dieselindex'),
  ('B',130,'2026-07-03'::date,'3001','SCO', 61202.51,'2026132','Uppdrag norrut: skördare + dieselindex'),
  ('B',130,'2026-07-03'::date,'3001','M10', 45515.38,'2026132','Uppdrag norrut: skotare + dieselindex'),
  ('B',131,'2026-07-03'::date,'3001','SCO',174831.79,'2026133','Uppdrag norrut: skördare + dieselindex'),
  ('B',131,'2026-07-03'::date,'3001','M10',150156.79,'2026133','Uppdrag norrut: skotare + dieselindex')
) as v(voucher_series, voucher_number, transaction_date, account, costcenter, belopp, faktura, kommentar)
where not exists (select 1 from public.fortnox_kostnadsstalle_fordelning f where f.faktura = v.faktura and f.costcenter = v.costcenter);
