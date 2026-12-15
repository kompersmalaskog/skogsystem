-- Kemikalieförteckningen (AFS 2023:10 7 kap. 6 §): var produkten finns som valda platser,
-- och om bladet anger ett hygieniskt gränsvärde (null = vet inte, läses ur bladets avsnitt 8).
alter table public.am_kemikalie add column if not exists platser text[];
alter table public.am_kemikalie add column if not exists gransvarde boolean;
comment on column public.am_kemikalie.platser is 'Platsnycklar: maskin:<maskin_id> | plats:<inventarie_plats.id> | lastbil';
comment on column public.am_kemikalie.gransvarde is 'Hygieniskt gränsvärde i säkerhetsbladet (avsnitt 8): true/false, null = står inte/inte läst';
