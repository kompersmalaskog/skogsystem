#!/bin/sh
# Provar migrationen 20261206164154_markeringar_aldrig_foraldralosa mot en TOM lokal Postgres, sedan mutanter som alla ska få testet att FALLA.
#   pg_ctlcluster 16 main start
#   sh supabase/tests/markeringar_foraldralosa_lokal/kor.sh
set -e
D=$(cd "$(dirname "$0")" && pwd)
MIGDIR="${MIGDIR:-$D/../../migrations}"
NY=20261206164154_markeringar_aldrig_foraldralosa
DB=t_mark_foraldralos
PSQL="psql -v ON_ERROR_STOP=1 -q -t -A -d $DB -f -"
kor_en() {
  su postgres -c "dropdb --if-exists $DB" 2>/dev/null || true
  su postgres -c "createdb $DB"
  su postgres -c "$PSQL" < "$D/stub.sql" 2>&1 | { grep -v NOTICE || true; }
  for f in 20261020164116_kartkommentar_tabell 20261123184550_kartkommentar_viktigt $NY; do
    su postgres -c "$PSQL" < "$MIGDIR/$f.sql" 2>&1 | { grep -v NOTICE || true; }
  done
  su postgres -c "$PSQL" < "$D/test.sql" 2>&1 || true
}
UT=$(kor_en)
echo "$UT" | grep -E 'OK|FEL|ERROR' || true
if echo "$UT" | grep -q 'ERROR\|FEL:'; then echo "— en kontroll föll, se raden ovan"; exit 1; fi
echo "$UT" | grep -q 'ALLA KONTROLLER OK' || { echo "FEL: kontrollerna kördes aldrig (tom utdata)"; exit 1; }
[ -n "$SKIPPA_MUTANTER" ] && exit 0
T=$(mktemp -d)
mutant() {
  rm -rf "$T/m"; mkdir "$T/m"; cp "$MIGDIR"/20261020164116_kartkommentar_tabell.sql "$MIGDIR"/20261123184550_kartkommentar_viktigt.sql "$MIGDIR/$NY.sql" "$T/m/"
  sed -i "$2" "$T/m/$NY.sql"
  if cmp -s "$MIGDIR/$NY.sql" "$T/m/$NY.sql"; then echo "FEL: mutanten '$1' ändrade ingenting"; exit 1; fi
  MIGDIR="$T/m" SKIPPA_MUTANTER=1 sh "$0" >/dev/null 2>&1 && { echo "FEL: mutanten '$1' överlevde"; exit 1; }
  echo "mutant dödad: $1"
}
mutant "vy loggas inte" "s/v_vy, *\$/null,/;s/OLD.data, auth.uid(), v_med, v_maskin, v_vy/OLD.data, auth.uid(), v_med, v_maskin, null/"
mutant "maskin loggas inte" "s/OLD.data, auth.uid(), v_med, v_maskin, v_vy/OLD.data, auth.uid(), v_med, null, v_vy/"
mutant "vem loggas inte" "s/OLD.data, auth.uid(), v_med/OLD.data, null, v_med/"
mutant "inställningen är inte lokal (läcker)" "s/coalesce(left(p_vy, 40), ''), true/coalesce(left(p_vy, 40), ''), false/"
mutant "radera_markering ignorerar objektet" "s/where objekt_id = p_objekt and marker_id = p_marker;/where marker_id = p_marker;/"
mutant "flytta behåller inte tiden" "s/new.andrad_at  := old.andrad_at;/new.andrad_at := now();/"
mutant "Vidas nyckel kan flyttas" "s/(marker|omrade):\[A-Za-z0-9_.-\]+\$' or p_till/(marker|omrade|hansyn):[A-Za-z0-9_.-]+\$' or p_till/"
mutant "ingen medarbetarkontroll" "s/if public.korvy_min_medarbetare() is null then/if false then/"
mutant "flaggan nollställs inte" "s/perform set_config('app.kartkommentar_flytta', '', true);/null;/"
mutant "flytt från levande markering tillåts" "s/if exists (select 1 from public.planering_markeringar where objekt_id = p_objekt and marker_id = v_fran_id) then/if false then/"
mutant "kontrollen ignorerar objektet" "s/where objekt_id = p_objekt and marker_id = v_fran_id) then/where marker_id = v_fran_id) then/"
mutant "kontrollen jämför fel id" "s/marker_id = v_fran_id) then/marker_id = p_fran) then/"
mutant "anon får köra flytta" "s/revoke all on function public.kartkommentar_flytta(uuid, text, text) from public, anon;/grant execute on function public.kartkommentar_flytta(uuid, text, text) to anon;/"
echo "alla mutanter dödade"
