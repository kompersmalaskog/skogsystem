-- Fotots kategorier följer brickornas ord: avlägg och risning tillkommer.
alter table public.egenkontroll_punkt drop constraint if exists egenkontroll_punkt_avvikelse_typ_check;
alter table public.egenkontroll_punkt add constraint egenkontroll_punkt_avvikelse_typ_check
  check (avvikelse_typ is null or avvikelse_typ in ('korspar','stubbhojd','hansyn_skadad','hansyn','annat','grans','upplagg','toppar','avlagg','risning'));
