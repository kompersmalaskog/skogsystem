-- larm_visat: MÄTT synlighet (Martin 2026-12-14). app_syntes var en antagen siffra för minikartan (sant så fort kartan låg i minifönstret).
-- Nu mäts det i DOM efter att sidan ritat: syns dokumentet där larmet ritas, finns larmraden/kortet i det, och finns larmramen?
-- Additivt och fail-soft: saknas kolumnerna skickar appen visningen utan dem (lib/larm/visatKo).
alter table public.larm_visat add column if not exists dokument_synligt boolean;
alter table public.larm_visat add column if not exists rad_ritad boolean;
alter table public.larm_visat add column if not exists ram_ritad boolean;
comment on column public.larm_visat.dokument_synligt is 'visibilityState = visible i dokumentet där larmet ritades (minifönstrets om kartan låg där, annars huvudfönstrets); null = ej mätt';
comment on column public.larm_visat.rad_ritad is 'Larmraden/kortet fanns i det dokumentets DOM ca 0,6 s efter att larmet visades; null = ej mätt';
comment on column public.larm_visat.ram_ritad is 'Larmramen (fast ram i larmets färg) fanns i DOM; false är rätt för ett kvitterat larm utan fara';
