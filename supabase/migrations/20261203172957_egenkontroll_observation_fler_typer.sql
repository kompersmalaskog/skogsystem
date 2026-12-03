-- Fotoflödet i egenkontrollen (2026-12-03): observationen får tre typer till - Gränser, Upplägg, Toppar.
-- Bara en utvidgning: alla befintliga värden står kvar. En äldre app visar en ny typ som sitt råa värde (ObservationLista har fallback).
alter table public.egenkontroll_punkt drop constraint if exists egenkontroll_punkt_avvikelse_typ_check;
alter table public.egenkontroll_punkt add constraint egenkontroll_punkt_avvikelse_typ_check
  check (avvikelse_typ = any (array['korspar','stubbhojd','hansyn_skadad','hansyn','annat','grans','upplagg','toppar']::text[]));
