#!/usr/bin/env bash
# 4N-3a: kör golden-scenarierna i varje läge med V8-täckning på (GOLDEN_TACKNING) och lägger resultatet i $MATT_UT/tack-<läge>-<inmatning>.json.
# Analysen (lage-analys.mjs) läser de filerna. Ingen appkod ändras: täckningen läses ur webbläsaren (se scripts/golden/tackning.mjs).
#
#   scripts/delning/matt-lage.sh [alla|<rad>…]       t.ex.  matt-lage.sh planering:mus maskin:mus
#
# Förutsätter servrarna (scripts/golden/server.sh start). Lägena med förarroll (planering som förare på telefon) kräver att mocken startas med MOCK_ROLL=forare:
# skriptet startar om servrarna för just de körningarna (och sätter tillbaka dem efteråt).
set -u
cd "$(dirname "$0")/../.."
UT="${MATT_UT:-/tmp/lage-matt}"; mkdir -p "$UT"
KARNA="start,plus,symboltryck,info,panorera,position,mat,placera,plusmeny,kort,kortlista,info4m,korvystart,larm,planera"
LATT="start,plus,symboltryck,info,panorera,position,placera,plusmeny,larm"
GPS="start,plus,symboltryck,info,position,plusmeny,placera,larm,kort,planera"
kor() { # läge inmatning scenarier [env…]
  local lage="$1" inm="$2" scen="$3"
  local fil="$UT/tack-$lage-$inm.json"
  echo "$(date +%H:%M:%S) ── $lage/$inm  [$scen]"
  GOLDEN_TACKNING="$fil" node scripts/golden/golden.mjs --lage "$lage" --inmatning "$inm" --scen "$scen" --ut "$UT/golden-$lage-$inm-$(date +%s).json" 2>&1 | tail -3
}
GPSPLAN="start,plus,symboltryck,info,panorera,position,plusmeny,placera,larm,kort,korvystart,gpsverktyg"
# planeringgps = /planering utan vald maskin MED riktig geolocation (förare på telefon, planerare ute på trakten). Ger täckning för GPS-driven kod i planeringsvyn.
LISTA=("planering:mus:$KARNA" "maskin:mus:$KARNA" "skordare:mus:$KARNA" "enhetsk:mus:$GPS" "enhetsko:mus:$GPS" "valjmaskin:mus:uppstart"
       "planeringgps:touch:$GPSPLAN" "planeringgps:mus:$GPSPLAN,planera" "FORAREGPS" "planering:touch:$LATT" "maskin:touch:$LATT" "skordare:touch:$LATT" "FORARE")
if [ "${1:-alla}" != "alla" ]; then
  VALDA=(); for a in "$@"; do for r in "${LISTA[@]}"; do [ "${r%%:*}:$(echo "$r" | cut -d: -f2)" = "$a" ] || [ "$r" = "$a" ] && VALDA+=("$r"); done; done
  LISTA=("${VALDA[@]}")
fi
for r in "${LISTA[@]}"; do
  if [ "$r" = "FORARE" ]; then
    # planering som FÖRARE (telefon): förarlistan, karttools och förarens ⓘ-kort — mocken med förarroll
    scripts/golden/server.sh stop >/dev/null; MOCK_ROLL=forare scripts/golden/server.sh start >/dev/null
    for inm in touch mus; do rm -f "$UT/tack-planering-forare-$inm.json"; GOLDEN_TACKNING="$UT/tack-planering-forare-$inm.json" node scripts/golden/golden.mjs --lage planering --inmatning "$inm" --scen start,plus,symboltryck,info,korvystart,kort,larm --ut "$UT/golden-forare-$inm.json" 2>&1 | tail -2; done
    scripts/golden/server.sh stop >/dev/null; scripts/golden/server.sh start >/dev/null
    continue
  fi
  if [ "$r" = "FORAREGPS" ]; then
    # planering som FÖRARE (telefon) med riktig geolocation: förarlistan, karttools och förarens ⓘ-kort + GPS-verktygen
    scripts/golden/server.sh stop >/dev/null; MOCK_ROLL=forare scripts/golden/server.sh start >/dev/null
    for inm in touch mus; do rm -f "$UT/tack-planeringgps-forare-$inm.json"; GOLDEN_TACKNING="$UT/tack-planeringgps-forare-$inm.json" node scripts/golden/golden.mjs --lage planeringgps --inmatning "$inm" --scen "$GPSPLAN" --ut "$UT/golden-gpsforare-$inm.json" 2>&1 | tail -2; done
    scripts/golden/server.sh stop >/dev/null; scripts/golden/server.sh start >/dev/null
    continue
  fi
  lage="${r%%:*}"; rest="${r#*:}"; inm="${rest%%:*}"; scen="${rest#*:}"
  rm -f "$UT/tack-$lage-$inm.json"
  kor "$lage" "$inm" "$scen"
done
echo "$(date +%H:%M:%S) klart"
