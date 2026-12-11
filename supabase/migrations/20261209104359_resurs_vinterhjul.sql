-- Fordon (/kontroller): vinterhjul. Två valfria fält på resurs, för bil, lastbil och släp.
--
--   har_vinterhjul  boolean  NULL = ej angivet, true = ja, false = nej.
--   hjul_forvaring  text     var hjulen står ("Maskinhallen, hylla 2").
--
-- Kolumnen är medvetet NULL-bar och utan default: ett fordon som ingen frågat om är inte "utan vinterhjul",
-- det är okänt. false betyder att någon sagt nej.
-- Additiv. Inga rader ändras, ingen constraint, ingen RLS-ändring (tabellen nås bara med service-nyckeln).
--
-- KÖRS FÖRE production förs fram — och före en preview av koden öppnas mot prod: API:t väljer kolumnerna,
-- och PostgREST svarar med fel för en kolumn som inte finns, så /kontroller blir "Kunde inte läsa fordonen".

alter table public.resurs add column if not exists har_vinterhjul boolean;
alter table public.resurs add column if not exists hjul_forvaring text;

-- Kvitto: båda kolumnerna ska finnas.
select column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'public' and table_name = 'resurs' and column_name in ('har_vinterhjul', 'hjul_forvaring')
order by column_name;
