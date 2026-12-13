-- Offerter vid maskinbyte → värdeminskning per G15-timme (Martin 2026-12-13:
-- "när vi byter maskiner så ser vi värdeminskningen på ett bättre sätt … vi
-- lägger in offerterna"). Värdeminskning = (nypris − inbytespris) / inbytets
-- timmar: vad samma modell tappar på de timmar vi brukar köra den.
-- Appen FÖRESLÅR talet; dim_maskin.vardeminskning_kr_per_g15h ändras bara när
-- admin trycker Använd + Spara i Prislistan. Bara admin ser något av det här.
create table if not exists public.maskin_offert (
  id              uuid primary key default gen_random_uuid(),
  maskin_id       text not null,            -- den nya maskinen (dim_maskin.maskin_id)
  offert_datum    date,
  leverantor      text,
  nypris          numeric(14,2) not null check (nypris > 0),
  inbyte_namn     text,                     -- t.ex. "Rottne H8-E 2023 (R64101)"
  inbytespris     numeric(14,2) not null default 0 check (inbytespris >= 0),
  inbyte_timmar   numeric(10,1) check (inbyte_timmar > 0),
  pdf_path        text,                     -- i bucketen maskin-offert
  kommentar       text,
  skapad          timestamptz not null default now()
);
create index if not exists maskin_offert_maskin on public.maskin_offert (maskin_id, offert_datum desc);

alter table public.maskin_offert enable row level security;
drop policy if exists maskin_offert_admin on public.maskin_offert;
create policy maskin_offert_admin on public.maskin_offert
  for all to authenticated using (ar_admin()) with check (ar_admin());
drop policy if exists maskinkonto_nekar on public.maskin_offert;
create policy maskinkonto_nekar on public.maskin_offert as restrictive
  for all to authenticated using (not (select public.ar_maskinkonto())) with check (not (select public.ar_maskinkonto()));

-- PDF:erna: privat bucket, bara admin läser och laddar upp.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('maskin-offert', 'maskin-offert', false, 20971520, array['application/pdf'])
on conflict (id) do nothing;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'maskin_offert_admin_las') then
    create policy maskin_offert_admin_las on storage.objects for select to authenticated
      using (bucket_id = 'maskin-offert' and public.ar_admin());
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'maskin_offert_admin_ladda_upp') then
    create policy maskin_offert_admin_ladda_upp on storage.objects for insert to authenticated
      with check (bucket_id = 'maskin-offert' and public.ar_admin());
  end if;
end $$;

-- De två offerter Martin skickade 2026-12-13 (PDF:en laddas upp i appen).
insert into public.maskin_offert (maskin_id, offert_datum, leverantor, nypris, inbyte_namn, inbytespris, inbyte_timmar, kommentar)
select * from (values
  ('R64428', '2025-09-01'::date, 'Sundahls Maskinaffär', 3795000::numeric, 'Rottne H8-E 2023 (R64101)', 2200000::numeric, 5600::numeric, 'Affärsförslag'),
  ('A130743', '2026-02-18'::date, 'Ponsse AB', 4780000::numeric, 'Ponsse Elephant King AF 2021 (A110148)', 2400000::numeric, 7600::numeric, 'Kontrakt C00013540; timmar enligt Martin (cirka)')
) v(maskin_id, offert_datum, leverantor, nypris, inbyte_namn, inbytespris, inbyte_timmar, kommentar)
where not exists (select 1 from public.maskin_offert o where o.maskin_id = v.maskin_id and o.offert_datum = v.offert_datum);
