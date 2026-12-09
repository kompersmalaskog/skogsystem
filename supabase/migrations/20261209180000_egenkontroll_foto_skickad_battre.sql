-- EN KNAPP I EGENKONTROLLEN (2026-12-09): fotot kan nu få omdömet "Bättre" (tonen 'battre') och skickas till föraren.
-- Tabellen tog bara 'bra' och 'avvikelse'. Additiv: inga rader ändras. Utan den ger "Skicka till föraren" på ett Bättre-foto ett fel.
alter table public.egenkontroll_foto_skickad drop constraint if exists egenkontroll_foto_skickad_omdome_check;
alter table public.egenkontroll_foto_skickad
  add constraint egenkontroll_foto_skickad_omdome_check check (omdome in ('bra', 'battre', 'avvikelse'));
