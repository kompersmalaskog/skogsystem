-- MARKÄGARE VILL …: VAD är appens egna typer (Martin 2026-12-03: "slutavverkning, gallring, GROT, energiklippning").
-- Samma ord som objekt.typ, så att en trakt kan föreslå sitt eget VAD. Ersätter gallring/avverkning/skotning/ris_ut.
-- Tabellen var tom när det här skrevs (0 rader); en rad med ett gammalt värde stoppar migrationen i stället för att tyst skrivas om.
alter table public.markagare_tidskrav drop constraint if exists markagare_tidskrav_vad;
alter table public.markagare_tidskrav add constraint markagare_tidskrav_vad
  check (vad in ('slutavverkning', 'gallring', 'grot', 'energiklippning'));
