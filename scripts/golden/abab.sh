#!/usr/bin/env bash
# ABAB: kör golden-scenarierna omväxlande mot FÖRE-koden (en git-ref) och EFTER-koden (arbetsträdet) i SAMMA dev-server,
# så att tidsbrus, kompileringsordning och cache slår lika åt båda hållen. Jämför sedan med jamfor.mjs.
#
#   scripts/golden/abab.sh [--fore origin/main] [--par 2] [--lagen "planering maskin skordare enhetsk enhetsko"]
#                          [--inmatningar "mus touch"] [--scen start,plus] [--byt "app/planering/page.tsx"] [--ut /tmp/golden-ut/körning]
#
# --byt är filerna som byts mellan FÖRE och EFTER (standard: bara sidan). Filer som bara finns EFTER (nya hooks) ligger kvar och är oanvända i FÖRE.
# Arbetsträdet återställs alltid (trap). KÖR INGET ANNAT TUNGT medan det här pågår (tsc, vitest, bygge): filen byts under benen på dem.
set -u
REPO="$(cd "$(dirname "$0")/../.." && pwd)"
FORE=origin/main; PAR=2; LAGEN="planering maskin skordare enhetsk enhetsko"; INM="mus touch"; SCEN=""; BYT="app/planering/page.tsx"
UT="${GOLDEN_UT:-/tmp/golden-ut}/kornin-$(date +%H%M%S)"
while [ $# -gt 0 ]; do case "$1" in
  --fore) FORE="$2"; shift 2;; --par) PAR="$2"; shift 2;; --lagen) LAGEN="$2"; shift 2;; --inmatningar) INM="$2"; shift 2;;
  --scen) SCEN="$2"; shift 2;; --byt) BYT="$2"; shift 2;; --ut) UT="$2"; shift 2;; *) echo "okänt argument $1"; exit 2;; esac; done
cd "$REPO"
mkdir -p "$UT/efter-kopia" "$UT/fore-kopia"
for f in $BYT; do
  mkdir -p "$UT/efter-kopia/$(dirname "$f")" "$UT/fore-kopia/$(dirname "$f")"
  cp "$f" "$UT/efter-kopia/$f"
  git show "$FORE:$f" > "$UT/fore-kopia/$f" || { echo "kunde inte läsa $f ur $FORE"; exit 2; }
done
aterstall() { for f in $BYT; do cp "$UT/efter-kopia/$f" "$f"; done; }
trap aterstall EXIT
scripts/golden/server.sh start || exit 1
echo "FÖRE=$FORE ($(git rev-parse --short "$FORE"))  EFTER=arbetsträdet  par=$PAR  utdata=$UT" | tee "$UT/KORNING.txt"
for p in $(seq 1 "$PAR"); do
  for v in fore efter; do
    for f in $BYT; do cp "$UT/$v-kopia/$f" "$f"; done
    sleep 2
    curl -s -o /dev/null -m 180 "localhost:3123/planering"; curl -s -o /dev/null -m 180 "localhost:3123/maskin"; sleep 3
    for l in $LAGEN; do for i in $INM; do
      t0=$(date +%s)
      # en körning som kraschar (webbläsaren, nätet) görs om upp till två gånger: ett saknat resultat är inget kodfel
      for forsok in 1 2 3; do
        node scripts/golden/golden.mjs --lage "$l" --inmatning "$i" --ut "$UT/$v$p-$l-$i.json" ${SCEN:+--scen "$SCEN"} 2>&1 | tail -1
        [ -s "$UT/$v$p-$l-$i.json" ] && break
        echo "   (försök $forsok misslyckades, gör om)"
      done
      echo "   ($v par $p, $(( $(date +%s) - t0 )) s)"
    done; done
  done
done
aterstall
node scripts/golden/jamfor.mjs "$UT" | tee "$UT/JAMFOR.txt"; exit "${PIPESTATUS[0]}"
