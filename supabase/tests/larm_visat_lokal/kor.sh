#!/bin/sh
# Provar migrationen 20261201175817_larm_visat_och_maskinforare mot en TOM lokal Postgres: stub (som "Föraren från Opti"), migrationerna 20261120140001–4,
# stub_extra, den nya migrationen, test.sql, sedan mutanter som alla ska få testet att FALLA.
#
#   pg_ctlcluster 16 main start
#   sh supabase/tests/larm_visat_lokal/kor.sh
set -e
D=$(cd "$(dirname "$0")" && pwd)
MIGDIR="${MIGDIR:-$D/../../migrations}"
DB=t_larm_visat
PSQL="psql -v ON_ERROR_STOP=1 -q -t -A -d $DB -f -"
kor_en() {
  su postgres -c "dropdb --if-exists $DB" 2>/dev/null || true
  su postgres -c "createdb $DB"
  grep -vE '^create role (authenticated|service_role|anon)' "$D/../forare_fran_opti_lokal/stub.sql" > /tmp/larm_visat_stub.sql
  ROLLER="do \$\$ begin create role authenticated; exception when duplicate_object then null; end \$\$; do \$\$ begin create role service_role; exception when duplicate_object then null; end \$\$; do \$\$ begin create role anon; exception when duplicate_object then null; end \$\$;"
  { echo "$ROLLER"; cat /tmp/larm_visat_stub.sql; cat "$D/stub_extra.sql"; } | su postgres -c "$PSQL" 2>&1 | { grep -v NOTICE || true; }
  for f in 20261120140001_forare_fran_opti_1_kolumner 20261120140002_forare_fran_opti_2_slagning 20261120140003_forare_fran_opti_3_omrakning \
           20261120140004_forare_fran_opti_4_triggers 20261201175817_larm_visat_och_maskinforare; do
    su postgres -c "$PSQL" < "$MIGDIR/$f.sql" 2>&1 | { grep -v NOTICE || true; }
  done
  UT=$(su postgres -c "$PSQL" < "$D/test.sql" 2>&1) || true
  echo "$UT"
}
UT=$(kor_en)
echo "$UT" | grep -E 'OK|FEL|ERROR' || true
if echo "$UT" | grep -q 'ERROR'; then echo "— en kontroll föll, se raden ovan"; exit 1; fi
echo "$UT" | grep -q 'ALLA KONTROLLER OK' || { echo "FEL: kontrollerna kördes aldrig (tom utdata)"; exit 1; }

[ -n "$SKIPPA_MUTANTER" ] && exit 0
T=$(mktemp -d)
mutant() { # namn sed-uttryck
  rm -rf "$T/m"; mkdir "$T/m"; cp "$D/../../migrations"/2026112014000*.sql "$D/../../migrations/20261201175817_larm_visat_och_maskinforare.sql" "$T/m/"
  sed -i "$2" "$T/m/20261201175817_larm_visat_och_maskinforare.sql"
  if cmp -s "$D/../../migrations/20261201175817_larm_visat_och_maskinforare.sql" "$T/m/20261201175817_larm_visat_och_maskinforare.sql"; then echo "FEL: mutanten '$1' ändrade ingenting"; exit 1; fi
  R=$(MIGDIR="$T/m" SKIPPA_MUTANTER=1 sh "$0" 2>&1) && { echo "FEL: mutanten '$1' överlevde"; exit 1; }
  echo "mutant dödad: $1"
}
mutant "maskinkonton räknas inte i kvittensen" "s/if w.roll in ('forare', 'maskin') and w.maskin_id is not null and t is not null/if w.roll in ('forare') and w.maskin_id is not null and t is not null/"
mutant "skördarfilerna ignoreras" "s/v := produktion_forare(p_maskin, p_tid);/v := null;/"
mutant "två förare samma dag gissas" "s/where (select count(\*) from d) = 1;/;/"
mutant "ingen klämning av visningstiden" "s/new.visad_at := least(now(), greatest(coalesce(new.visad_at, now()), now() - interval '7 days'));/new.visad_at := coalesce(new.visad_at, now());/"
mutant "andra kolumner får ändras" "s/raise exception 'larm_visat: bara sett_at får ändras' using errcode = '42501';/null;/"
mutant "Sett kan sättas om" "s/if old.sett_at is not null then raise exception 'larm_visat: Sett är redan satt' using errcode = '42501'; end if;//"
mutant "vem som helst skriver" "s/with check (forare_id = public.korvy_min_medarbetare());\$/with check (true);/"
mutant "förare läser" "s/  using (public.ar_admin());/  using (true);/"
mutant "Sett på någon annans rad" "s/where id = p_id and forare_id = public.korvy_min_medarbetare() and sett_at is null;/where id = p_id and sett_at is null;/"
mutant "Sett-funktionen öppen för anon" "s/revoke all on function public.larm_visat_sett(uuid, timestamptz) from public, anon;//"
mutant "omräkningen rör inte larm_visat" "s/  update larm_visat v set utford_kalla = v.utford_kalla/  update larm_visat v set utford_kalla = v.utford_kalla where false and true/"
rm -rf "$T"
echo "MUTATIONSKONTROLL OK"
