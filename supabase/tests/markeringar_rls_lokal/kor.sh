#!/bin/sh
# Provar migrationen 20261224072630_markeringar_kraver_medarbetarrad mot en TOM lokal Postgres med riktiga roller och RLS (körs två gånger: går att köra om),
# sedan mutanter som alla ska få testet att FALLA.
#   pg_ctlcluster 16 main start
#   sh supabase/tests/markeringar_rls_lokal/kor.sh
set -e
D=$(cd "$(dirname "$0")" && pwd)
MIGDIR="$D/../../migrations"
NY=20261224072630_markeringar_kraver_medarbetarrad
NYFIL="${NYFIL:-$MIGDIR/$NY.sql}"
DB=t_mark_rls
PSQL="psql -X -v ON_ERROR_STOP=1 -q -t -A -d $DB -f -"
kor_en() {
  su postgres -c "dropdb --if-exists $DB" >/dev/null 2>&1 || true
  su postgres -c "createdb $DB"
  su postgres -c "$PSQL" < "$D/stub.sql" 2>&1
  for f in "$MIGDIR/20261020164116_kartkommentar_tabell.sql" "$MIGDIR/20261123184550_kartkommentar_viktigt.sql" "$MIGDIR/20261206164154_markeringar_aldrig_foraldralosa.sql" "$NYFIL" "$NYFIL"; do
    su postgres -c "$PSQL" < "$f" 2>&1
  done
  su postgres -c "$PSQL" < "$D/test.sql" 2>&1 || true
}
UT=$(kor_en)
if echo "$UT" | grep -q 'ERROR\|FEL:' || ! echo "$UT" | grep -q 'ALLA KONTROLLER OK'; then
  echo "$UT" | grep -E 'ERROR|FEL:' | head -3; echo "— kontrollen föll"; exit 1
fi
echo "ALLA KONTROLLER OK"
[ -n "$SKIPPA_MUTANTER" ] && exit 0
T=$(mktemp -d); chmod 755 "$T"
mutant() { # namn sed-uttryck
  sed "$2" "$MIGDIR/$NY.sql" > "$T/m.sql"
  if cmp -s "$MIGDIR/$NY.sql" "$T/m.sql"; then echo "FEL: mutanten '$1' ändrade ingenting"; exit 1; fi
  NYFIL="$T/m.sql" SKIPPA_MUTANTER=1 sh "$0" >/dev/null 2>&1 && { echo "FEL: mutanten '$1' överlevde"; exit 1; }
  echo "mutant dödad: $1"
}
mutant "slutad förare släpps in"        "s/and (aktiv is true or roll = 'maskin')//"
mutant "maskinkontot låses ute"         "s/aktiv is true or roll = 'maskin'/aktiv is true/"
mutant "bara maskinkontot släpps in"    "s/aktiv is true or roll = 'maskin'/roll = 'maskin'/"
mutant "vem som helst inloggad"         "s/where user_id = auth.uid() and/where/"
mutant "läsning öppen"                  "s/using ((select public.far_rora_markeringar()))/using (true)/"
mutant "skrivning öppen"                "s/with check ((select public.far_rora_markeringar()));/with check (true);/"
mutant "klienten kan sätta skapad_av"   "s/if auth.uid() is not null then/if new.skapad_av is null then/"
mutant "skapad_av sätts aldrig"         "s/new.skapad_av := public.korvy_min_medarbetare();/null;/"
mutant "skapad_av går att ändra"        "s/new.skapad_av := old.skapad_av;/null;/"
mutant "service-nyckelns värde nollas"  "s/if auth.uid() is not null then/if true then/"
mutant "vakten bara vid insert"         "s/before insert or update on/before insert on/"
mutant "anon får anropa funktionen"     "s/from public, anon;/from anon;/"
rm -rf "$T"
echo "MUTATIONSKONTROLL OK"
