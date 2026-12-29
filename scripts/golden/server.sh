#!/usr/bin/env bash
# Startar/stoppar golden-riggens servrar: mock-Supabase (54399) och next dev (3123) mot den.
#   scripts/golden/server.sh start | stop | status
# Loggar: $GOLDEN_UT/mock.log och $GOLDEN_UT/next.log (standard /tmp/golden-ut). Inget skrivs i repot.
set -u
REPO="${GOLDEN_REPO:-$(cd "$(dirname "$0")/../.." && pwd)}"   # GOLDEN_REPO: servera en annan kodkatalog (abab.sh startar FÖRE ur en egen worktree)
UT="${GOLDEN_UT:-/tmp/golden-ut}"; mkdir -p "$UT"
MOCK_PORT="${GOLDEN_MOCK_PORT:-54399}"; NEXT_PORT="${GOLDEN_NEXT_PORT:-3123}"
pidfil() { if [ "$1" = next ] && [ "$NEXT_PORT" != 3123 ]; then echo "$UT/next-$NEXT_PORT.pid"; else echo "$UT/$1.pid"; fi; }
case "${1:-}" in
  start)
    cd "$REPO"
    if ! curl -s "localhost:$MOCK_PORT/__journal" >/dev/null 2>&1; then
      nohup node scripts/golden/mock-supabase.mjs "$MOCK_PORT" > "$UT/mock.log" 2>&1 & echo $! > "$(pidfil mock)"
    fi
    if ! curl -s -o /dev/null "localhost:$NEXT_PORT/login" 2>/dev/null; then
      NEXT_PUBLIC_SUPABASE_URL="http://127.0.0.1:$MOCK_PORT" NEXT_PUBLIC_SUPABASE_ANON_KEY=golden-anon SUPABASE_SERVICE_ROLE_KEY=golden-svc \
        NEXT_TELEMETRY_DISABLED=1 NODE_OPTIONS=--max-old-space-size=4096 nohup npx next dev -p "$NEXT_PORT" > "$UT/$([ "$NEXT_PORT" = 3123 ] && echo next || echo "next-$NEXT_PORT").log" 2>&1 & echo $! > "$(pidfil next)"
    fi
    for i in $(seq 1 60); do curl -s -o /dev/null "localhost:$NEXT_PORT/login" && break; sleep 1; done
    # Värm upp sidorna så att första körningen inte väntar på kompilering
    curl -s -o /dev/null -m 120 "localhost:$NEXT_PORT/planering" ; curl -s -o /dev/null -m 120 "localhost:$NEXT_PORT/maskin"
    echo "servrar uppe: mock :$MOCK_PORT, next :$NEXT_PORT (loggar i $UT)";;
  stop)
    for n in next mock; do f="$(pidfil $n)"; [ -f "$f" ] && kill "$(cat "$f")" 2>/dev/null && rm -f "$f"; done
    pkill -f "next dev -p $NEXT_PORT" 2>/dev/null; pkill -f "mock-supabase.mjs $MOCK_PORT" 2>/dev/null; echo stoppade;;
  status)
    curl -s -o /dev/null "localhost:$MOCK_PORT/__journal" && echo "mock: uppe" || echo "mock: nere"
    curl -s -o /dev/null "localhost:$NEXT_PORT/login" && echo "next: uppe" || echo "next: nere";;
  *) echo "användning: $0 start|stop|status"; exit 2;;
esac
