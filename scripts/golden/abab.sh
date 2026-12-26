#!/usr/bin/env bash
# ABAB: kör golden-scenarierna omväxlande mot FÖRE-koden (en git-ref) och EFTER-koden (arbetsträdet) i SAMMA dev-server,
# så att tidsbrus, kompileringsordning och cache slår lika åt båda hållen. Jämför sedan med jamfor.mjs.
#
#   scripts/golden/abab.sh [--fore origin/main] [--par 2] [--lagen "planering maskin skordare enhetsk enhetsko"]
#                          [--inmatningar "mus touch"] [--scen start,plus] [--byt "app/planering/page.tsx"] [--ut /tmp/golden-ut/körning]
#
# --byt är filerna som byts mellan FÖRE och EFTER (standard: bara sidan). Filer som bara finns EFTER (nya hooks) ligger kvar och är oanvända i FÖRE.
# Arbetsträdet återställs alltid (trap). KÖR INGET ANNAT TUNGT medan det här pågår (tsc, vitest, bygge): filen byts under benen på dem.
#
# ÅTERUPPTAGBAR: den minsta enhet som sparas är ett helt PAR = FÖRE och EFTER för samma läge × inmatning, körda efter varandra i SAMMA
# next dev-session (par/<par>-<läge>-<inmatning>/{fore,efter}.json). Dör körningen (container, dator) mitt i ett par kastas det halva paret
# (.halv/) och paret körs om från början vid nästa start. Starta om med EXAKT samma kommando och samma --ut: färdiga par hoppas över.
# Varje par bär sin sessions-id; jamfor.mjs jämför bara FÖRE mot EFTER inom ett par, och klassar brus bara mot FÖRE-körningar i samma session —
# aldrig över en omstart. starter.log och kastade.log i utdatamappen säger hur många gånger körningen startats och vilka halva par som kastats.
set -u
REPO="$(cd "$(dirname "$0")/../.." && pwd)"
FORE=origin/main; PAR=2; LAGEN="planering maskin skordare enhetsk enhetsko"; INM="mus touch"; SCEN=""; BYT="app/planering/page.tsx"
UT="${GOLDEN_UT:-/tmp/golden-ut}/kornin-$(date +%H%M%S)"
while [ $# -gt 0 ]; do case "$1" in
  --fore) FORE="$2"; shift 2;; --par) PAR="$2"; shift 2;; --lagen) LAGEN="$2"; shift 2;; --inmatningar) INM="$2"; shift 2;;
  --scen) SCEN="$2"; shift 2;; --byt) BYT="$2"; shift 2;; --ut) UT="$2"; shift 2;; *) echo "okänt argument $1"; exit 2;; esac; done
cd "$REPO"
mkdir -p "$UT/efter-kopia" "$UT/fore-kopia" "$UT/par"
# EFTER-kopian tas EN gång per utdatamapp: dog en tidigare start medan FÖRE låg inbytt i arbetsträdet är arbetsträdet inte längre EFTER.
for f in $BYT; do
  mkdir -p "$UT/efter-kopia/$(dirname "$f")" "$UT/fore-kopia/$(dirname "$f")"
  [ -s "$UT/efter-kopia/$f" ] || cp "$f" "$UT/efter-kopia/$f"
  [ -s "$UT/fore-kopia/$f" ] || git show "$FORE:$f" > "$UT/fore-kopia/$f" || { echo "kunde inte läsa $f ur $FORE"; exit 2; }
done
aterstall() { for f in $BYT; do cp "$UT/efter-kopia/$f" "$f"; done; }
trap aterstall EXIT
aterstall
SESS="$(date +%Y%m%d-%H%M%S)-$$"
if [ -d "$UT/.halv" ] && [ -n "$(ls -A "$UT/.halv")" ]; then
  echo "$(date -u +%FT%TZ) kastade halva par: $(ls "$UT/.halv" | tr '\n' ' ')" >> "$UT/kastade.log"
fi
rm -rf "$UT/.halv"; mkdir -p "$UT/.halv"
echo "$(date -u +%FT%TZ) start session=$SESS $(uptime -p)" >> "$UT/starter.log"
scripts/golden/server.sh start || exit 1
echo "FÖRE=$FORE ($(git rev-parse --short "$FORE"))  EFTER=arbetsträdet  par=$PAR  utdata=$UT  session=$SESS" | tee -a "$UT/KORNING.txt"
npid() { pgrep -f "next-server" | head -1; }
# kör ett scenario-läge (en inmatning) in i en fil; gör om upp till tre gånger om webbläsaren/nätet kraschar (ett saknat resultat är inget kodfel)
kor() { # $1=läge $2=inmatning $3=utfil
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
      for f in $BYT; do cp "$UT/$v-kopia/$f" "$f"; done
      sleep 2
      curl -s -o /dev/null -m 180 "localhost:3123/planering"; curl -s -o /dev/null -m 180 "localhost:3123/maskin"; sleep 3
      kor "$l" "$i" "$UT/.halv/$id/$v.json"
    done
    # paret räknas bara om dev-servern är SAMMA process hela vägen (annars är FÖRE och EFTER inte körda i samma session)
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
aterstall
STARTER=$(wc -l < "$UT/starter.log"); KASTADE=$(cat "$UT/kastade.log" 2>/dev/null | wc -l)
echo "Starter: $STARTER (omstarter: $(( STARTER - 1 )))  tillfällen med kastade halva par: $KASTADE" | tee -a "$UT/KORNING.txt"
node scripts/golden/jamfor.mjs "$UT" | tee "$UT/JAMFOR.txt"; exit "${PIPESTATUS[0]}"
