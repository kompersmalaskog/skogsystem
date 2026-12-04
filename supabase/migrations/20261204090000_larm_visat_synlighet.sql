-- larm_visat: sparar också om appen SYNTES när larmkortet visades (Martin 2026-12-04), så "kortet ritades" kan skiljas från "föraren kunde se det".
-- Fem nullbara kolumner (null = rad från före ändringen eller okänt). Klienten skickar dem; triggern och policyerna rörs inte.
--   fonster_synligt  huvudfönstrets visibilityState = visible
--   fonster_aktivt    huvudfönstret hade fokus
--   minikarta_oppen  minifönstret (Picture-in-Picture) var öppet
--   karta_i_mini     kartan, och därmed larmet, ritades i minifönstret
--   app_syntes       härlett i klienten: kartan i minifönstret, annars synligt OCH fokus
-- Additiv och idempotent; kan köras före koden (en äldre app skickar bara inte kolumnerna).
alter table public.larm_visat
  add column if not exists app_syntes boolean,
  add column if not exists fonster_synligt boolean,
  add column if not exists fonster_aktivt boolean,
  add column if not exists minikarta_oppen boolean,
  add column if not exists karta_i_mini boolean;
