#!/usr/bin/env bash
# ABAB: kör golden-scenarierna omväxlande mot FÖRE-koden (en git-ref) och EFTER-koden (arbetsträdet), par för par, så att tidsbrus och
# körarens belastning slår lika åt båda hållen. Jämför sedan med jamfor.mjs.
# FÖRE ligger i en EGEN git worktree (utdatamappen/fore-worktree) med en egen next dev på port 3124; EFTER är arbetsträdet på 3123 och RÖRS ALDRIG.
# (Förut byttes components/planering/PlannerKarna.tsx i arbetsträdet mellan FÖRE och EFTER — dog körningen mitt i låg arbetsträdet kvar med FÖRE-filen och
# stängde man sessionen blev det en ocommittad ändring. Nu finns inget att återställa: arbetsträdet är aldrig ändrat.)
#
#   scripts/golden/abab.sh [--fore origin/main] [--par 2] [--lagen "planering maskin skordare enhetsk enhetsko"]
#                          [--inmatningar "mus touch"] [--scen start,plus] [--byt "components/planering/PlannerKarna.tsx"] [--ut /tmp/golden-ut/körning]
#
# --byt finns kvar för äldre anrop men används inte längre (hela FÖRE-trädet kommer ur git, inte bara de bytta filerna).
# KÖR INGET ANNAT TUNGT medan det här pågår (tsc, vitest, bygge): två next dev-servrar och en webbläsare tar minne och processor.
#
# ÅTERUPPTAGBAR: den minsta enhet som sparas är ett helt PAR = FÖRE och EFTER för samma läge × inmatning, körda efter varandra mot de två
# dev-servrarna i SAMMA session (par/<par>-<läge>-<inmatning>/{fore,efter}.json). Dör körningen (container, dator) mitt i ett par kastas det halva paret
# (.halv/) och paret körs om från början vid nästa start. Starta om med EXAKT samma kommando och samma --ut: färdiga par hoppas över.
# Varje par bär sin sessions-id; jamfor.mjs jämför bara FÖRE mot EFTER inom ett par, och klassar brus bara mot FÖRE-körningar i samma session —
# aldrig över en omstart. starter.log och kastade.log i utdatamappen säger hur många gånger körningen startats och vilka halva par som kastats.
set -u
REPO="$(cd "$(dirname "$0")/../.." && pwd)"
FORE=origin/main; PAR=2; LAGEN="planering maskin skordare enhetsk enhetsko"; INM="mus touch"; SCEN=""; BYT="components/planering/PlannerKarna.tsx"
UT="${GOLDEN_UT:-/tmp/golden-ut}/kornin-$(date +%H%M%S)"
while [ $# -gt 0 ]; do case "$1" in
  --fore) FORE="$2"; shift 2;; --par) PAR="$2"; shift 2;; --lagen) LAGEN="$2"; shift 2;; --inmatningar) INM="$2"; shift 2;;
  --scen) SCEN="$2"; shift 2;; --byt) BYT="$2"; shift 2;; --ut) UT="$2"; shift 2;; *) echo "okänt argument $1"; exit 2;; esac; done
cd "$REPO"
mkdir -p "$UT/par"
PORT_EFTER=3123; PORT_FORE="${GOLDEN_FORE_PORT:-3124}"
FW="$UT/fore-worktree"
FORE_SHA="$(git rev-parse --verify "$FORE^{commit}")" || { echo "hittar inte $FORE"; exit 2; }
# FÖRE-trädet: en egen worktree på exakt FÖRE-committen (återanvänds vid omstart om den redan står på rätt commit). node_modules delas via länk — inget installeras om.
if [ -d "$FW" ] && [ "$(git -C "$FW" rev-parse HEAD 2>/dev/null)" = "$FORE_SHA" ]; then :; else
  git worktree remove --force "$FW" 2>/dev/null; rm -rf "$FW"; git worktree prune
  git worktree add --detach "$FW" "$FORE_SHA" >/dev/null || { echo "kunde inte skapa FÖRE-worktree"; exit 2; }
fi
[ -e "$FW/node_modules" ] || ln -s "$REPO/node_modules" "$FW/node_modules"
FORE_PID=""
stad() {
  # bara det abab själv startat: FÖRE-servern och FÖRE-worktreen. Arbetsträdet (EFTER) är aldrig ändrat och behöver ingen återställning.
  [ -n "$FORE_PID" ] && GOLDEN_NEXT_PORT="$PORT_FORE" scripts/golden/server.sh stop >/dev/null 2>&1
  [ -z "${GOLDEN_BEHALL_FORE_TRAD:-}" ] && { git worktree remove --force "$FW" >/dev/null 2>&1; git worktree prune; }
}
trap stad EXIT
SESS="$(date +%Y%m%d-%H%M%S)-$$"
if [ -d "$UT/.halv" ] && [ -n "$(ls -A "$UT/.halv")" ]; then
  echo "$(date -u +%FT%TZ) kastade halva par: $(ls "$UT/.halv" | tr '\n' ' ')" >> "$UT/kastade.log"
fi
rm -rf "$UT/.halv"; mkdir -p "$UT/.halv"
echo "$(date -u +%FT%TZ) start session=$SESS $(uptime -p)" >> "$UT/starter.log"
# EFTER-servern (arbetsträdet) och mocken, sedan FÖRE-servern ur sin worktree; en i taget så att kompileringen inte tävlar om processorn
scripts/golden/server.sh start || exit 1
GOLDEN_REPO="$FW" GOLDEN_NEXT_PORT="$PORT_FORE" scripts/golden/server.sh start || exit 1
FORE_PID=1
echo "FÖRE=$FORE ($(git rev-parse --short "$FORE_SHA")) i egen worktree, port $PORT_FORE  EFTER=arbetsträdet, port $PORT_EFTER  par=$PAR  utdata=$UT  session=$SESS" | tee -a "$UT/KORNING.txt"
npid() { pgrep -f "next-server" | sort | tr '\n' ' '; }   # båda dev-servrarnas processer: ett par räknas bara om båda levt hela vägen
# kör ett scenario-läge (en inmatning) in i en fil; gör om upp till tre gånger om webbläsaren/nätet kraschar (ett saknat resultat är inget kodfel)
kor() { # $1=läge $2=inmatning $3=utfil $4=port (FÖRE eller EFTER-servern)
  export GOLDEN_BAS="http://127.0.0.1:$4"
  for forsok in 1 2 3; do
    if [ -n "${GOLDEN_LOGG:-}" ]; then # stegloggning i jobbloggen: hela utdata med klockslag i stället för bara sista raden
      node scripts/golden/golden.mjs --lage "$1" --inmatning "$2" --ut "$3" ${SCEN:+--scen "$SCEN"} 2>&1 | while IFS= read -r rad; do echo "$(date -u +%T) [$1/$2] $rad"; done
    else
      node scripts/golden/golden.mjs --lage "$1" --inmatning "$2" --ut "$3" ${SCEN:+--scen "$SCEN"} 2>&1 | tail -1
    fi
    [ -s "$3" ] && break
    echo "   (försök $forsok misslyckades, gör om)"
  done
}
for l in $LAGEN; do for i in $INM; do for p in $(seq 1 "$PAR"); do
  id="$p-$l-$i"
  [ -s "$UT/par/$id/fore.json" ] && [ -s "$UT/par/$id/efter.json" ] && { echo "par $id: klart sedan tidigare, hoppas över"; continue; }
  for omgang in 1 2 3; do
    rm -rf "$UT/.halv/$id"; mkdir -p "$UT/.halv/$id"
    t0=$(date +%s); np0="$(npid)"
    for v in fore efter; do
      [ "$v" = fore ] && port="$PORT_FORE" || port="$PORT_EFTER"
      sleep 2
      curl -s -o /dev/null -m 180 "localhost:$port/planering"; curl -s -o /dev/null -m 180 "localhost:$port/maskin"; sleep 3
      kor "$l" "$i" "$UT/.halv/$id/$v.json" "$port"
    done
    # paret räknas bara om båda dev-servrarna är SAMMA processer hela vägen (annars är FÖRE och EFTER inte körda i samma session)
    if [ "$np0" = "$(npid)" ] && [ -s "$UT/.halv/$id/fore.json" ] && [ -s "$UT/.halv/$id/efter.json" ]; then
      echo "$SESS" > "$UT/.halv/$id/session.txt"
      mv "$UT/.halv/$id" "$UT/par/$id"   # atomiskt: paret finns helt eller inte alls
      echo "   (par $id klart, $(( $(date +%s) - t0 )) s, session $SESS)"
      # delresultat efter varje par: avbryts körningen (tidsgräns, container) finns ändå en JAMFOR.txt över de par som blev klara
      node scripts/golden/jamfor.mjs "$UT" --tyst > "$UT/JAMFOR.txt" 2>&1 || true
      break
    fi
    echo "   (par $id: servern byttes eller en körning saknas — kastar och kör om, omgång $omgang)"
  done
done; done; done
STARTER=$(wc -l < "$UT/starter.log"); KASTADE=$(cat "$UT/kastade.log" 2>/dev/null | wc -l)
echo "Starter: $STARTER (omstarter: $(( STARTER - 1 )))  tillfällen med kastade halva par: $KASTADE" | tee -a "$UT/KORNING.txt"
node scripts/golden/jamfor.mjs "$UT" | tee "$UT/JAMFOR.txt"; exit "${PIPESTATUS[0]}"
