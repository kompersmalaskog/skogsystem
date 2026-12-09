#!/usr/bin/env bash
# Provar am_kemikalie_min_plats mot en lokal Postgres med riktiga roller och RLS.
#   pg_ctlcluster 16 main start && bash supabase/tests/am_kemikalie_min_plats_lokal/kor.sh [migrationsfil]
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"
MIG="${1:-$(ls "$DIR"/../../migrations/*_am_kemikalie_min_plats.sql | tail -1)}"
DB=am_min_plats_test
su postgres -c "dropdb --if-exists $DB && createdb $DB"
P() { su postgres -c "psql -X -q -v ON_ERROR_STOP=1 -d $DB"; }
P < "$DIR/stub.sql"
P < "$MIG"
P < "$DIR/test.sql"
