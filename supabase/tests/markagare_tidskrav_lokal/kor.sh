#!/usr/bin/env bash
# Prov för markagare_tidskrav mot en LOKAL Postgres — aldrig mot prod.
#
#   bash supabase/tests/markagare_tidskrav_lokal/kor.sh
#
# Kräver en startad kluster:  pg_ctlcluster 16 main start
set -euo pipefail
DB="${DB:-tidskrav_test}"
HAR="$(cd "$(dirname "$0")" && pwd)"
ROT="$(cd "$HAR/../../.." && pwd)"
MIG=( "$ROT"/supabase/migrations/*_markagare_tidskrav.sql )
MIG2=( "$ROT"/supabase/migrations/*_markagare_tidskrav_vad_typer.sql )
if [ "${#MIG[@]}" -ne 1 ] || [ ! -f "${MIG[0]}" ]; then echo "FEL: ${#MIG[@]} migrationer matchar *_markagare_tidskrav.sql" >&2; exit 1; fi
su postgres -c "dropdb --if-exists $DB && createdb $DB"
su postgres -c "psql -q -v ON_ERROR_STOP=1 -d $DB -f $HAR/grund.sql"
echo "— migrationen (${MIG[0]##*/}), två gånger: den ska gå att köra om —"
su postgres -c "psql -q -v ON_ERROR_STOP=1 -d $DB -f ${MIG[0]}"
su postgres -c "psql -q -v ON_ERROR_STOP=1 -d $DB -f ${MIG[0]}"
su postgres -c "psql -q -v ON_ERROR_STOP=1 -d $DB -f ${MIG2[0]}"
su postgres -c "psql -q -v ON_ERROR_STOP=1 -d $DB -f ${MIG2[0]}"
echo "— provet —"
su postgres -c "psql -q -v ON_ERROR_STOP=1 -d $DB -f $HAR/test.sql"
su postgres -c "dropdb $DB"
echo KLART
