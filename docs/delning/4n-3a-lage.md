# 4N-3a — vad är planering, vad är maskin, vad är gemensamt (page.tsx)

Genererad av `node scripts/delning/lage-analys.mjs --tack <katalog> --md …` ur körningarna:

- tack-enhetsk-mus.json (M, 6078 rader körda i page.tsx)
- tack-enhetsko-mus.json (M, 6363 rader körda i page.tsx)
- tack-maskin-mus.json (M, 6360 rader körda i page.tsx)
- tack-planering-forare-mus.json (P, 5182 rader körda i page.tsx)
- tack-planering-forare-touch.json (P, 4975 rader körda i page.tsx)
- tack-planering-mus.json (P, 5238 rader körda i page.tsx)
- tack-planering-planera-mus.json (P, 5599 rader körda i page.tsx)
- tack-planering-touch.json (P, 5138 rader körda i page.tsx)
- tack-planeringgps-forare-mus.json (P, 5733 rader körda i page.tsx)
- tack-planeringgps-forare-touch.json (P, 5684 rader körda i page.tsx)
- tack-planeringgps-mus.json (P, 6513 rader körda i page.tsx)
- tack-planeringgps-touch.json (P, 5801 rader körda i page.tsx)
- tack-skordare-mus.json (M, 6312 rader körda i page.tsx)
- tack-valjmaskin-mus.json (X, 5123 rader körda i page.tsx)

Rader i `app/planering/page.tsx` som kartlades: 12147. Körda i någon planeringskörning: 6798, i någon maskinkörning: 6621, i båda: 6425, aldrig körda: 5153.

Tröskel: minst 2 rader som bara körs i ena gruppen och högst 5 % (minst 1) i den andra; `båda` = minst 4 gemensamma rader eller bevis i båda.

## Metod och begränsningar

- **Mätning, ingen appkod.** V8:s precisa blocktäckning (CDP `Profiler.startPreciseCoverage`) samlas av golden-riggen (`scripts/golden/tackning.mjs`, bara med `GOLDEN_TACKNING=<fil>`) medan scenarierna körs i `next dev`; raderna mappas tillbaka till originalkällan via modulernas sourcemaps. Inget committas i appen.
- **Grupper:** planering = `/planering` utan maskin (mus, touch, förare) — både UTAN geolocation och MED riktig geolocation (läget `planeringgps`: förare på telefon och planerare ute på trakten, scenariot `gpsverktyg`: GPS längs vägen, Centrera, Spåra med GPS, Placera vid maskinen, larmplatsens GPS-position). Maskin = `/maskin?som=` (skotare och skördare) och enhetsläge med riktig geolocation (skördare, skotare). Läget "Vilken maskin?" räknas som bevis för båda. **Första versionen mätte planering utan geolocation, så allt GPS-drivet såg maskin-only ut; den ersätts av den här.**
- **En enhet** = en toppnivåsats i `PlannerPage` (samma indelning som `klassa.mjs`). Hamnar i PlaneringsVy/MaskinVy bara om körningen visar att just den gruppen kör den OCH den statiska klassningen håller med. Allt annat stannar i kärnan.
- **MaskinVy kräver en grind i koden (regel 2026-12-31):** en enhet går bara till MaskinVy om dess EGEN text grindar den på maskinläget i villkorsform (`if (… maskinlage …)`, `korvyActive &&`, `!testlage`, `aktiv: … instruktionerAktiv` m.fl.) — att körningen inte körde den i planering räcker inte, och att ett namn bara nämns (t.ex. som argument) är ingen grind. Hookanrop vars grind ligger inne i hook-filen räknas som oklara tills 4N-3c läser filen. Spridda enheter utan eget bevis stannar.
- **PlaneringsVy kräver en planeringsgrind i koden (regel 2026-12-31, samma som för MaskinVy):** en enhet går bara till PlaneringsVy om dess egen text har en villkorsform med `klarGaller`, `objektListaVal`, `anvandObjektLista*`, `visaForarlista` eller en negerad maskingrind (`!maskinlage`, `!korvyActive` …); `isAdminRiktig` räknas bara tillsammans med en negerad maskingrind. För JSX-block gäller villkoret som öppnar blocket (första raden) — ett `if (klarGaller)` djupt inne i en callback grindar bara ett kvitto. Utan grind stannar enheten i kärnan (oklart-planering).
- **GPS-kod som Martin låst i kärnan (2026-12-31):** Centrera/kompass (`hand`, `kompassTryck`, `centreraSynlig`, `centreraTryck`, `kartBearing`, `aktiveraKompass`), `circlePolygon`, `acquireGpsWithFallback`, `samlaTelefonPosition`, `useKorordningKarta`, avverkat/framsteg/`raknaAvverkat`, `viktigtNycklarText`/`viktigtNu`, `miljoAntal`/`hogstubbarVy`/`evighetstradVy`/`pill*` — och varje enhet vars text använder något av dem — stannar i kärnan (utfall KARNA-beslut) oavsett vad körningen säger.
- **Spridning:** en enhet utan eget bevis följer sina läsare (läses den bara av enheter som bevisats tillhöra en sida) — markerat `(spridd)`. Enheter som läses av 40 namn eller fler (`bunt`) sprider inte.
- **Det golden inte kör räknas som gemensamt:** riktig GPS-hårdvara och serieport, Picture-in-Picture, kort som bara visas ibland (larm för ledningar i närheten, besök, instruktioner), allt som kräver data som mocken saknar, och vägar som inte provats. Bristen på bevis flyttar aldrig något — den lämnar kvar det i kärnan.
- **Svagheter:** täckningen är rader som körts minst en gång, inte "är beroende av". Ett scenario som inte når en rad ger KARNA-ej-bevisat, inte fel. Täckningen nollas när sidan navigerar (de sista sekunderna före en omladdning kan saknas). Touch är bara körd i planeringslägena (med och utan geolocation). Datan är mockens (Brokamåla).
- **Observation:** i maskinlägena (testläge `?som=`) renderas hela planerarens gränssnitt också — ⓘ-kortets alla rader, Rita & mät, trakt-kortets Justera gräns — eftersom testläget är admin. Det är därför så lite skiljer sig i körningen. Det som skiljer sidorna är i praktiken GPS-, körvy-, lass- och larmkoden (MASKIN) respektive planerarens hörn-/rita-/Klar-med-trakten-kod (PLANERING).

## Sammanfattning

| utfall | enheter | rader |
|---|---:|---:|
| PLANERING | 1 | 7 |
| MASKIN | 9 | 345 |
| KARNA-bada | 767 | 5784 |
| KARNA-ej-bevisat | 467 | 3967 |
| KARNA-beslut | 19 | 173 |
| OKLART-planering | 100 | 1129 |
| OKLART-maskin | 144 | 1055 |

## Går till PlaneringsVy

Bevisat av körning (bara planeringslägen kör dem) OCH av den statiska klassningen (`klassa.mjs`: PLAN).

| rader i sidan | typ | namn | rader P / M / båda | klassa.mjs | grind i koden | kopplad över gränsen |
|---|---|---|---|---|---|---|
| 2774–2780 | effekt | useEffect | 4 / 0 / 3 | PLAN | klarGaller, !klarGaller |  |

## Går till MaskinVy

Bevisat av körning (bara maskinlägen kör dem) OCH av den statiska klassningen (MASKIN).

| rader i sidan | typ | namn | rader P / M / båda | klassa.mjs | grind i koden | kopplad över gränsen |
|---|---|---|---|---|---|---|
| 2332–2481 | effekt | useEffect | 0 / 13 / 113 | MASKIN | enhetMaskinId, maskinlage |  |
| 11935–12018 | jsx | jsx | 0 / 0 / 0 | MASKIN | webSerialStott |  |
| 5194–5246 | effekt | useGpsEffekt | 0 / 16 / 6 | MASKIN | enhetMaskinId, testlageAktivRef |  |
| 2001–2029 | callback | maskindatorJa | 0 / 0 / 2 | MASKIN | enhetMaskinId, testlageAktivRef | 1 |
| 9785–9798 | jsx | jsx | 0 / 0 / 1 | MASKIN | korvyActive |  |
| 5251–5262 | effekt | useGpsEffekt | 0 / 0 / 3 | MASKIN | enhetMaskinId, maskinlage |  |
| 7843–7843 | hook | vaderHytt | 0 / 0 / 1 | MASKIN | instruktionerAktiv, skotarKorvy, testlage | 2 |
| 7880–7880 | hook | gpsLang | 0 / 0 / 1 | MASKIN | instruktionerAktiv, testlage | 2 |
| 9400–9400 | jsx | jsx | 0 / 0 / 1 | MASKIN | skotarKorvy |  |

## Oklart — stannar i kärnan

Körningen och den statiska klassningen säger olika, eller bara en av dem pekar åt ett håll. Hellre för mycket i kärnan än något som tappas.

### Körningen säger planering, statiken säger inte PLAN

| rader i sidan | typ | namn | rader P / M / båda | klassa.mjs | grind i koden | kopplad över gränsen |
|---|---|---|---|---|---|---|
| 6803–6997 | beraknat | startGpsTracking | 53 / 0 / 112 | BLANDAD |  |  |
| 11093–11204 | jsx | jsx | 79 / 0 / 1 | PLAN |  |  ingen planeringsgrind i enhetens egen text |
| 10542–10649 | jsx | jsx | 0 / 0 / 1 | BAS |  |  |
| 6999–7070 | beraknat | stopGpsTracking | 0 / 0 / 1 | PLAN |  |  (spridd) ingen planeringsgrind i enhetens egen text |
| 9885–9936 | jsx | jsx | 38 / 0 / 1 | BLANDAD |  |  |
| 7073–7118 | beraknat | saveAndShowPopup | 8 / 0 / 24 | PLAN |  |  ingen planeringsgrind i enhetens egen text |
| 14165–14209 | jsx | jsx | 12 / 0 / 28 | BAS |  |  |
| 2286–2320 | effekt | useEffect | 4 / 0 / 4 | BLANDAD | enhetMaskinId, maskinlage |  |
| 10393–10423 | jsx | jsx | 0 / 0 / 3 | BLANDAD |  |  |
| 10822–10849 | jsx | jsx | 0 / 0 / 1 | BAS |  |  |
| 9358–9384 | jsx | jsx | 4 / 0 / 18 | MASKIN | korvyActive |  |
| 9277–9301 | jsx | jsx | 0 / 0 / 1 | MASKIN | korvyActive |  |
| 9563–9582 | jsx | jsx | 0 / 0 / 1 | PLAN |  |  ingen planeringsgrind i enhetens egen text |
| 9584–9603 | jsx | jsx | 0 / 0 / 1 | PLAN |  |  ingen planeringsgrind i enhetens egen text |
| 9605–9621 | jsx | jsx | 0 / 0 / 1 | BAS |  |  |
| 10656–10672 | jsx | jsx | 14 / 0 / 1 | MASKIN |  |  |
| 2605–2620 | beraknat | centreraPaObjekt | 2 / 0 / 14 | BAS-neutral |  |  |
| 7160–7173 | beraknat | toggleGpsPause | 0 / 0 / 1 | BAS-neutral |  |  (spridd) |
| 8094–8107 | effekt | useEffect | 9 / 0 / 5 | BAS |  |  |
| 9691–9704 | jsx | jsx | 8 / 0 / 1 | PLAN |  |  ingen planeringsgrind i enhetens egen text |
| 10324–10336 | jsx | jsx | 10 / 0 / 1 | PLAN |  |  ingen planeringsgrind i enhetens egen text |
| 4487–4498 | effekt | useEffect | 5 / 0 / 3 | PLAN |  |  ingen planeringsgrind i enhetens egen text |
| 4522–4533 | callback | korOmVagdata | 9 / 0 / 2 | BAS-neutral |  |  |
| 1399–1409 | callback | vaxlaVidaDel | 0 / 0 / 2 | BAS-neutral |  |  |
| 3996–4005 | beraknat | hornTaBort | 0 / 0 / 1 | PLAN |  |  (spridd) ingen planeringsgrind i enhetens egen text |
| 11081–11090 | jsx | jsx | 0 / 0 / 1 | PLAN |  |  ingen planeringsgrind i enhetens egen text |
| 8072–8079 | effekt | useEffect | 4 / 0 / 4 | BAS |  |  |
| 10805–10812 | jsx | jsx | 0 / 0 / 1 | PLAN |  |  ingen planeringsgrind i enhetens egen text |
| 2033–2039 | callback | maskindatorAnnat | 0 / 0 / 2 | BAS-neutral |  |  (spridd) |
| 6107–6113 | annat | annat | 2 / 0 / 1 | BAS |  |  |
| 13055–13061 | jsx | jsx | 0 / 0 / 3 | PLAN |  |  ingen planeringsgrind i enhetens egen text |
| 8790–8795 | jsx | jsx | 0 / 0 / 1 | MASKIN | korvyActive |  |
| 2677–2681 | beraknat | klarAterstallKamera | 0 / 0 / 1 | PLAN |  |  (spridd) ingen planeringsgrind i enhetens egen text |
| 8021–8025 | beraknat | oppnaBasvagSteg | 4 / 0 / 1 | BAS-neutral |  |  |
| 8026–8030 | beraknat | startaBasvagRita | 0 / 0 / 1 | BAS-neutral |  |  |
| 8031–8035 | beraknat | startaBasvagSpara | 4 / 0 / 1 | BAS-neutral |  |  |
| 10319–10323 | jsx | jsx | 4 / 0 / 1 | PLAN |  |  ingen planeringsgrind i enhetens egen text |
| 11420–11424 | jsx | jsx | 3 / 0 / 1 | BLANDAD |  |  |
| 11425–11429 | jsx | jsx | 3 / 0 / 1 | PLAN |  |  ingen planeringsgrind i enhetens egen text |
| 7825–7828 | memo | massaGallringsMaskiner | 0 / 0 / 3 | MASKIN |  |  (spridd) |
| 398–400 | beraknat | simuleradForare | 0 / 0 / 3 | BAS |  |  (spridd) |
| 4910–4912 | beraknat | getIconBorder | 0 / 0 / 3 | MASKIN |  |  |
| 8036–8038 | beraknat | ritNamn | 0 / 0 / 3 | BAS-neutral |  |  |
| 9520–9522 | jsx | jsx | 0 / 0 / 2 | BAS |  |  |
| 7839–7840 | beraknat | riskKortData | 0 / 0 / 2 | PLAN-med-maskinläsare | instruktionerAktiv, korvyActive |  |
| 8055–8056 | beraknat | kartLageIgang | 0 / 0 / 2 | BAS |  |  (spridd) |
| 8059–8060 | beraknat | vagForslagListSynlig | 0 / 0 / 1 | BAS-neutral |  |  |
| 397–397 | state | simuleradForareId, setSimuleradForareId | 0 / 0 / 1 | BAS |  |  (spridd) |
| 405–405 | beraknat | visarSomForare | 0 / 0 / 1 | MASKIN |  |  (spridd) |
| 508–508 | state | vagSpokeAktiv, setVagSpokeAktiv | 0 / 0 / 1 | BAS-neutral |  |  (spridd) |
| 1224–1224 | state | stickvagWarningShown, setStickvagWarningShown | 0 / 0 / 1 | BAS |  |  (spridd) |
| 1242–1242 | state | savedVagColor, setSavedVagColor | 0 / 0 / 1 | PLAN |  |  (spridd) ingen planeringsgrind i enhetens egen text |
| 1257–1257 | state | framhavdMarkering, setFramhavdMarkering | 0 / 0 / 1 | BAS-neutral |  |  |
| 1259–1259 | state | framhavdTyp, setFramhavdTyp | 0 / 0 / 1 | BAS-neutral |  |  |
| 1261–1261 | ref | omNavRef | 0 / 0 / 1 | BAS-neutral |  |  |
| 1262–1262 | ref | framhavdLageRef | 0 / 0 / 1 | BAS-neutral |  |  (spridd) |
| 1267–1267 | ref | slappFramhavningRef | 0 / 0 / 1 | BAS-neutral |  |  |
| 1268–1268 | state | vidaDirektiv, setVidaDirektiv | 0 / 0 / 1 | MASKIN |  |  (spridd) |
| 1270–1270 | state | vidaStruket, setVidaStruket | 0 / 0 / 1 | MASKIN |  |  |
| 1273–1273 | memo | vidaGiltig | 0 / 0 / 1 | MASKIN |  |  |
| 1650–1650 | state | drawFarg, setDrawFarg | 0 / 0 / 1 | PLAN |  |  ingen planeringsgrind i enhetens egen text |
| 1653–1653 | state | basvagVal, setBasvagVal | 0 / 0 / 1 | BAS-neutral |  |  |
| 1757–1757 | state | measurePath, setMeasurePath | 0 / 0 / 1 | BAS-neutral |  |  (spridd) |
| 1758–1758 | state | isMeasuring, setIsMeasuring | 0 / 0 / 1 | BAS-neutral |  |  (spridd) |
| 1875–1875 | ref | svepFranListaRef | 0 / 0 / 1 | BAS |  |  (spridd) |
| 1913–1913 | hook | useBakgrundsNedladdning | 0 / 0 / 1 | BAS | testlage, maskinlage |  |
| 2214–2214 | ref | gpsFargRef | 0 / 0 / 1 | BAS |  |  |
| 2223–2223 | beraknat | farskGps | 0 / 0 / 1 | BAS |  |  (spridd) |
| 2225–2225 | ref | lastAcceptedGpsRef | 0 / 0 / 1 | BAS |  |  (spridd) |
| 2597–2597 | beraknat | objektKartCenter | 0 / 0 / 1 | BAS |  |  |
| 2661–2661 | hook | klarHook | 0 / 0 / 1 | PLAN-med-maskinläsare | testlage |  |
| 2666–2666 | ref | klarVyRef | 0 / 0 / 1 | PLAN |  |  ingen planeringsgrind i enhetens egen text |
| 2674–2674 | ref | klarEfterRef | 0 / 0 / 1 | PLAN |  |  ingen planeringsgrind i enhetens egen text |
| 2752–2752 | memo | riskLista | 0 / 0 / 1 | PLAN-med-maskinläsare |  |  |
| 2753–2753 | beraknat | riskGodkand | 0 / 0 / 1 | PLAN-med-maskinläsare |  |  |
| 2757–2757 | beraknat | forarRiskNu | 0 / 0 / 1 | PLAN-med-maskinläsare |  |  |
| 2771–2771 | beraknat | klarSkickad | 0 / 0 / 1 | BAS |  |  (spridd) |
| 2772–2772 | beraknat | klarChip | 0 / 0 / 1 | PLAN-med-maskinläsare |  |  (spridd) |
| 2893–2893 | hook | korspTj | 0 / 0 / 1 | MASKIN-med-planerarläsare |  |  (spridd) |
| 5075–5075 | state | redAterEfterRit, setRedAterEfterRit | 0 / 0 / 1 | PLAN |  |  (spridd) ingen planeringsgrind i enhetens egen text |
| 5112–5112 | beraknat | vagSpoke | 0 / 0 / 1 | BAS-neutral |  |  |
| 5113–5113 | memo | vagSpokeFarg | 0 / 0 / 1 | BAS-neutral |  |  |
| 5522–5522 | beraknat | korspTjEff | 0 / 0 / 1 | MASKIN | korvyActive |  (spridd) |
| 5538–5538 | hook | useKorvyIkonerOchWhitelist | 0 / 0 / 1 | MASKIN |  |  |
| 5563–5563 | hook | useKorvySkyddDefer | 0 / 0 / 1 | MASKIN |  |  |
| 6036–6036 | hook | usePlanSparLager | 0 / 0 / 1 | MASKIN |  |  |
| 6065–6065 | hook | useKorvyLagerSynlighet | 0 / 0 / 1 | MASKIN |  |  |
| 6074–6074 | hook | useKorvyEtiketter | 0 / 0 / 1 | MASKIN |  |  |
| 6800–6800 | beraknat | gpsSparFarg | 0 / 0 / 1 | PLAN |  |  (spridd) ingen planeringsgrind i enhetens egen text |
| 6801–6801 | beraknat | gpsSparNamn | 0 / 0 / 1 | PLAN |  |  (spridd) ingen planeringsgrind i enhetens egen text |
| 7455–7455 | beraknat | drawOffset | 0 / 0 / 1 | BAS-neutral |  |  (spridd) |
| 7829–7829 | beraknat | massaAktiv | 0 / 0 / 1 | MASKIN | instruktionerAktiv, skotarKorvy |  (spridd) |
| 7830–7830 | hook | massaLangd | 0 / 0 / 1 | MASKIN |  |  (spridd) |
| 7831–7831 | state | massaArkOppet, setMassaArkOppet | 0 / 0 / 1 | MASKIN |  |  (spridd) |
| 7832–7832 | beraknat | massaJag | 0 / 0 / 1 | MASKIN |  |  (spridd) |
| 7833–7833 | beraknat | massaPill | 0 / 0 / 1 | MASKIN |  |  (spridd) |
| 7835–7835 | beraknat | massaLasfel | 0 / 0 / 1 | MASKIN |  |  (spridd) |
| 7896–7896 | beraknat | nyttRadH | 0 / 0 / 1 | MASKIN | korvyActive |  |
| 8014–8014 | beraknat | framhavListSynlig | 0 / 0 / 1 | BAS-neutral |  |  (spridd) |
| 8093–8093 | memo | symbolTraktM | 0 / 0 / 1 | BAS-neutral |  |  |

### Körningen säger maskin, statiken säger inte MASKIN

| rader i sidan | typ | namn | rader P / M / båda | klassa.mjs | grind i koden | kopplad över gränsen |
|---|---|---|---|---|---|---|
| 8484–8611 | beraknat | maskinLager | 0 / 34 / 36 | MASKIN-med-planerarläsare | testlage, skotarKorvy, skotarLassAktiv, maskinSomParam, maskinlage, enhetMaskinId |  |
| 7175–7285 | beraknat | toggleTracking | 0 / 0 / 1 | BLANDAD |  |  |
| 4086–4176 | effekt | useEffect | 0 / 7 / 67 | MASKIN |  |  inte grindad av maskinläget i koden |
| 8214–8284 | beraknat | utforMerge | 0 / 0 / 1 | BAS-neutral |  |  |
| 8657–8704 | annat | annat | 0 / 4 / 24 | BLANDAD | korvyActive, maskinlage, maskinSomParam |  |
| 4864–4902 | beraknat | renderIcon | 0 / 3 / 26 | BAS |  |  |
| 922–954 | effekt | useEffect | 0 / 4 / 27 | BAS |  |  |
| 4706–4738 | effekt | useEffect | 0 / 4 / 26 | PLAN |  |  |
| 5285–5313 | callback | startaJobbFranKort | 0 / 0 / 2 | BLANDAD | enhetMaskinId |  |
| 9315–9342 | jsx | jsx | 0 / 0 / 1 | MASKIN |  |  inte grindad av maskinläget i koden |
| 699–724 | callback | sparaAnteckning | 0 / 0 / 2 | BAS-neutral |  |  |
| 4792–4817 | effekt | useEffect | 0 / 4 / 22 | PLAN |  |  |
| 5719–5743 | effekt | useEffect | 0 / 5 / 20 | BLANDAD |  |  |
| 10852–10872 | jsx | jsx | 0 / 0 / 1 | MASKIN |  |  inte grindad av maskinläget i koden |
| 8192–8210 | beraknat | hittaMergeKandidat | 0 / 0 / 1 | BAS-neutral |  |  |
| 3527–3540 | annat | annat | 0 / 0 / 1 | BAS |  |  |
| 8641–8654 | beraknat | valjObjektIMaskin | 0 / 0 / 1 | MASKIN-med-planerarläsare | enhetRoll, testlage |  |
| 625–635 | callback | sparaYtaMedia | 0 / 0 / 2 | BAS-neutral |  |  |
| 5744–5754 | callback | borjaKora | 0 / 9 / 2 | BAS-neutral | korvyActive |  |
| 7973–7983 | beraknat | taBortPrick | 0 / 0 / 1 | MASKIN |  |  (spridd) inte grindad av maskinläget i koden |
| 13701–13711 | jsx | jsx | 0 / 8 / 1 | BAS |  |  |
| 613–622 | callback | raderaMediaFil | 0 / 0 / 2 | BAS |  |  (spridd) |
| 2071–2080 | callback | valjGpsPort | 0 / 0 / 2 | MASKIN |  |  inte grindad av maskinläget i koden |
| 2557–2566 | callback | startaVisaSomMaskin | 0 / 8 / 2 | MASKIN |  |  inte grindad av maskinläget i koden |
| 5572–5581 | callback | flyttaTestPosition | 0 / 8 / 2 | BAS |  |  |
| 868–876 | callback | updateMarkerDataInDb | 0 / 0 / 2 | BAS-neutral |  |  (spridd) |
| 11432–11440 | jsx | jsx | 0 / 4 / 4 | PLAN |  |  |
| 2062–2069 | callback | installeraApp | 0 / 0 / 2 | MASKIN |  |  (spridd) inte grindad av maskinläget i koden |
| 5440–5447 | beraknat | bearingTo | 0 / 7 / 1 | BAS |  |  |
| 8618–8625 | beraknat | ingetObjektKortEl | 0 / 0 / 2 | BAS |  |  (spridd) |
| 639–645 | callback | sparaYtaMediaText | 0 / 0 / 2 | BAS-neutral |  |  |
| 5756–5762 | beraknat | lasAlltOversikt | 0 / 6 / 1 | BAS-neutral | testlage, enhetMaskinId |  |
| 648–653 | callback | raderaYtaMedia | 0 / 0 / 2 | BAS-neutral |  |  |
| 5596–5601 | effekt | useEffect | 0 / 2 / 4 | BAS | testlage |  |
| 2538–2542 | callback | valjMaskinIgen | 0 / 0 / 2 | MASKIN-med-planerarläsare |  |  |
| 2572–2576 | effekt | useEffect | 0 / 2 / 3 | MASKIN |  |  inte grindad av maskinläget i koden |
| 5279–5283 | memo | ingetObjektHorTill | 0 / 0 / 3 | PLAN-med-maskinläsare |  |  (spridd) |
| 5530–5534 | beraknat | liveKartBearing | 0 / 4 / 1 | MASKIN-med-planerarläsare |  |  |
| 5585–5589 | effekt | useEffect | 0 / 2 / 3 | BAS | testlage |  |
| 2082–2085 | callback | bytGpsBaud | 0 / 0 / 2 | MASKIN |  |  inte grindad av maskinläget i koden |
| 2531–2534 | callback | tillAppen | 0 / 0 / 2 | MASKIN-med-planerarläsare |  |  (spridd) |
| 8186–8189 | beraknat | basvagEndarLL | 0 / 0 / 1 | BAS-neutral |  |  (spridd) |
| 1887–1889 | beraknat | startHinderNu | 0 / 0 / 3 | BAS | maskinlage, enhetMaskinId |  (spridd) |
| 2525–2527 | callback | avslutaTestlage | 0 / 0 / 2 | BAS |  |  (spridd) |
| 5695–5697 | effekt | useEffect | 0 / 0 / 3 | BAS |  |  |
| 7919–7921 | beraknat | lastNycklar | 0 / 0 / 3 | BAS-neutral | instruktionerAktiv |  |
| 504–504 | ref | korLageRef | 0 / 0 / 1 | MASKIN |  |  (spridd) inte grindad av maskinläget i koden |
| 915–915 | state | autosparFel, setAutosparFel | 0 / 0 / 1 | BAS-neutral |  |  (spridd) |
| 916–916 | state | autosparOm, setAutosparOm | 0 / 0 / 1 | BAS-neutral |  |  (spridd) |
| 917–917 | beraknat | markeraAutosparFel | 0 / 0 / 1 | BAS-neutral |  |  (spridd) |
| 1010–1010 | state | fartMatarePa, setFartMatarePa | 0 / 0 / 1 | BAS |  |  (spridd) |
| 1357–1357 | state | anteckningSparar, setAnteckningSparar | 0 / 0 / 1 | BAS-neutral |  |  (spridd) |
| 1636–1636 | state | headerExpanded, setHeaderExpanded | 0 / 0 / 1 | BAS |  |  (spridd) |
| 1808–1808 | state | gpsFixAt, setGpsFixAt | 0 / 0 / 1 | MASKIN |  |  (spridd) inte grindad av maskinläget i koden |
| 1820–1820 | state | gpsSaknasNu, setGpsSaknasNuRaw | 0 / 0 / 1 | MASKIN |  |  (spridd) inte grindad av maskinläget i koden |
| 1825–1825 | state | serialGpsAktiv, setSerialGpsAktiv | 0 / 0 / 1 | MASKIN-med-planerarläsare |  |  |
| 1826–1826 | state | valjerPort, setValjerPort | 0 / 0 / 1 | MASKIN |  |  (spridd) inte grindad av maskinläget i koden |
| 1827–1827 | state | portFel, setPortFel | 0 / 0 / 1 | MASKIN |  |  (spridd) inte grindad av maskinläget i koden |
| 1829–1829 | state | gpsBaudVal, setGpsBaudValState | 0 / 0 / 1 | MASKIN |  |  (spridd) inte grindad av maskinläget i koden |
| 1830–1830 | state | gpsBaudHittad, setGpsBaudHittad | 0 / 0 / 1 | MASKIN |  |  (spridd) inte grindad av maskinläget i koden |
| 1831–1831 | state | provarBaud, setProvarBaud | 0 / 0 / 1 | MASKIN |  |  (spridd) inte grindad av maskinläget i koden |
| 1837–1837 | state | webSerialStott, setWebSerialStott | 0 / 0 / 1 | MASKIN |  |  (spridd) inte grindad av maskinläget i koden |
| 1838–1838 | effekt | useEffect | 0 / 0 / 1 | MASKIN |  |  inte grindad av maskinläget i koden |
| 1862–1862 | hook | maskinSomParam, maskinSomBeslut | 0 / 0 / 1 | BAS |  |  |
| 1886–1886 | beraknat | idagISOStr | 0 / 0 / 1 | BAS |  |  (spridd) |
| 1893–1893 | state | startSekvensStart, setStartSekvensStart | 0 / 0 / 1 | BAS |  |  (spridd) |
| 1894–1894 | state | startSekvensNu, setStartSekvensNu | 0 / 0 / 1 | BAS |  |  (spridd) |
| 1895–1895 | state | startPosMs, setStartPosMs | 0 / 0 / 1 | BAS |  |  (spridd) |
| 1896–1896 | state | startKartaRedo, setStartKartaRedo | 0 / 0 / 1 | BAS |  |  (spridd) |
| 1897–1897 | state | startIngenKarta, setStartIngenKarta | 0 / 0 / 1 | BAS |  |  (spridd) |
| 1898–1898 | state | startFlygStart, setStartFlygStart | 0 / 0 / 1 | BAS |  |  (spridd) |
| 1899–1899 | state | startDold, setStartDold | 0 / 0 / 1 | BAS |  |  (spridd) |
| 1914–1914 | ref | startFixFarskSattRef | 0 / 0 / 1 | BAS |  |  (spridd) |
| 1915–1915 | ref | startOversiktSattRef | 0 / 0 / 1 | BAS |  |  (spridd) |
| 1916–1916 | ref | startFlygGjordRef | 0 / 0 / 1 | BAS |  |  (spridd) |
| 1920–1920 | ref | flygVantarSedanRef | 0 / 0 / 1 | BAS |  |  (spridd) |
| 1921–1921 | ref | startRadSenasteRef | 0 / 0 / 1 | BAS |  |  (spridd) |
| 1923–1923 | ref | startPosRef | 0 / 0 / 1 | BAS |  |  (spridd) |
| 1925–1925 | ref | startKameraAssertGjordRef | 0 / 0 / 1 | BAS |  |  (spridd) |
| 1948–1948 | ref | maskindatorStartGjordRef | 0 / 0 / 1 | MASKIN |  |  (spridd) inte grindad av maskinläget i koden |
| 1949–1949 | ref | maskindatorFragatRef | 0 / 0 / 1 | MASKIN |  |  (spridd) inte grindad av maskinläget i koden |
| 1950–1950 | ref | maskindatorObjektRef | 0 / 0 / 1 | BAS |  |  (spridd) |
| 1951–1951 | state | maskindatorGeoKlar, setMaskindatorGeoKlar | 0 / 0 / 1 | MASKIN |  |  (spridd) inte grindad av maskinläget i koden |
| 1952–1952 | ref | avstamningsMinneRef | 0 / 0 / 1 | MASKIN |  |  inte grindad av maskinläget i koden |
| 1953–1953 | ref | avstamningPagarRef | 0 / 0 / 1 | MASKIN |  |  (spridd) inte grindad av maskinläget i koden |
| 1954–1954 | ref | kandidatStoppRef | 0 / 0 / 1 | MASKIN |  |  (spridd) inte grindad av maskinläget i koden |
| 1955–1955 | ref | maskindatorKmInneRef | 0 / 0 / 1 | MASKIN |  |  (spridd) inte grindad av maskinläget i koden |
| 1960–1960 | state | maskindatorBesked, setMaskindatorBesked | 0 / 0 / 1 | BAS |  |  (spridd) |
| 1961–1961 | ref | maskindatorBeskedMsRef | 0 / 0 / 1 | BAS |  |  (spridd) |
| 1963–1963 | callback | visaLangtBesked | 0 / 0 / 1 | BAS |  |  (spridd) |
| 1970–1970 | state | ingetObjektSparar, setIngetObjektSparar | 0 / 0 / 1 | BAS |  |  (spridd) |
| 1971–1971 | state | ingetObjektFel, setIngetObjektFel | 0 / 0 / 1 | BAS |  |  (spridd) |
| 1972–1972 | ref | ingetObjektFragatRef | 0 / 0 / 1 | BAS-neutral |  |  (spridd) |
| 1975–1975 | hook | korvyActive, setKorvyActive, korvyForceRoll, setKorvyForceRo | 0 / 0 / 1 | MASKIN-med-planerarläsare |  |  |
| 2086–2086 | callback | kopplaBortGpsPort | 0 / 0 / 1 | MASKIN |  |  inte grindad av maskinläget i koden |
| 2217–2217 | ref | watchIdRef | 0 / 0 / 1 | MASKIN-med-planerarläsare |  |  |
| 2535–2535 | callback | forsokIgenRegister | 0 / 0 / 1 | BAS |  |  (spridd) |
| 2570–2570 | ref | maskinSomAktiveratRef | 0 / 0 / 1 | BAS-neutral |  |  (spridd) |
| 2571–2571 | beraknat | maskinSomTillatId | 0 / 0 / 1 | BAS-neutral |  |  (spridd) |
| 2586–2586 | beraknat | dotPadFrac | 0 / 0 / 1 | BAS |  |  (spridd) |
| 2656–2656 | hook | useGpsVakter | 0 / 0 / 1 | MASKIN |  |  hook: grinden (om någon) ligger i hook-filen, inte i sidan — kontrolleras i 4N-3c |
| 2756–2756 | hook | riskLast | 0 / 0 / 1 | PLAN-med-maskinläsare | testlage |  |
| 2887–2887 | ref | korvyZoomRef | 0 / 0 / 1 | MASKIN-med-planerarläsare |  |  |
| 2890–2890 | hook | stor | 0 / 0 / 1 | MASKIN-med-planerarläsare | enhetMaskinId, maskinSomParam |  (spridd) |
| 2894–2894 | hook | kartlageVal | 0 / 0 / 1 | MASKIN-med-planerarläsare |  |  (spridd) |
| 2896–2896 | hook | miniZ | 0 / 0 / 1 | MASKIN-med-planerarläsare | enhetMaskinId, maskinSomParam |  (spridd) |
| 2897–2897 | memo | korvyGrundzoomRef | 0 / 0 / 1 | BAS |  |  (spridd) |
| 2901–2901 | ref | kursLageRef | 0 / 0 / 1 | MASKIN |  |  inte grindad av maskinläget i koden |
| 2934–2934 | ref | hyttsparRowIdRef | 0 / 0 / 1 | BAS |  |  (spridd) |
| 2937–2937 | ref | hyttsparDirtyRef | 0 / 0 / 1 | BAS |  |  (spridd) |
| 2938–2938 | ref | hyttsparSaveTimerRef | 0 / 0 / 1 | BAS |  |  (spridd) |
| 2940–2940 | ref | hyttsparDatumRef | 0 / 0 / 1 | BAS |  |  (spridd) |
| 2942–2942 | ref | hyttsparCtxRef | 0 / 0 / 1 | MASKIN-med-planerarläsare |  |  |
| 2943–2943 | ref | hyttsparInitKlarRef | 0 / 0 / 1 | BAS |  |  (spridd) |
| 2944–2944 | ref | hyttsparSkaparRef | 0 / 0 / 1 | BAS |  |  (spridd) |
| 2945–2945 | ref | hyttsparSyncedRef | 0 / 0 / 1 | BAS |  |  (spridd) |
| 2947–2947 | beraknat | hyttsparRefs | 0 / 0 / 1 | MASKIN-med-planerarläsare |  |  |
| 2951–2951 | ref | andrasFeaturesRef | 0 / 0 / 1 | BAS |  |  (spridd) |
| 2956–2956 | ref | hyttRollRef | 0 / 0 / 1 | BAS |  |  (spridd) |
| 2959–2959 | hook | ritaKorvySpar, uppdateraHyttsparLager | 0 / 0 / 1 | MASKIN-med-planerarläsare |  |  |
| 2971–2971 | hook | sparaHyttspar, rullaTillNyDag, skapaHyttsparRadVidForstaPunk | 0 / 0 / 1 | MASKIN-med-planerarläsare |  |  |
| 2974–2974 | hook | useKorvySparBas | 0 / 0 / 1 | MASKIN |  |  hook: grinden (om någon) ligger i hook-filen, inte i sidan — kontrolleras i 4N-3c |
| 2977–2977 | hook | useHyttsparAckumulering | 0 / 0 / 1 | MASKIN |  |  hook: grinden (om någon) ligger i hook-filen, inte i sidan — kontrolleras i 4N-3c |
| 3067–3067 | hook | andrasRoll, hamtaAndrasSpar | 0 / 0 / 1 | MASKIN-med-planerarläsare |  |  |
| 3116–3116 | memo | traktRingar | 0 / 0 / 1 | BAS |  |  |
| 5189–5189 | hook | startFasNu, startKameraLasNu, startOverlayAktiv, startMaskin | 0 / 0 / 1 | MASKIN-med-planerarläsare |  |  |
| 5513–5513 | beraknat | kartRoterar | 0 / 0 / 1 | BAS |  |  (spridd) |
| 5520–5520 | beraknat | kartlageEff | 0 / 0 / 1 | MASKIN-med-planerarläsare | korvyActive |  (spridd) |
| 5523–5523 | ref | kartBearingRef | 0 / 0 / 1 | BAS |  |  (spridd) |
| 5527–5527 | ref | deviceHeadingRef | 0 / 0 / 1 | BAS |  |  (spridd) |
| 5529–5529 | beraknat | liveKorvyHeading | 0 / 0 / 1 | MASKIN-med-planerarläsare | serialGpsAktiv, testlage, maskinlage |  (spridd) |
| 5570–5570 | state | testHarPos, setTestHarPos | 0 / 0 / 1 | BAS |  |  (spridd) |
| 5571–5571 | ref | testPosRef | 0 / 0 / 1 | BAS |  |  (spridd) |
| 5685–5685 | memo | oversiktUnderlagNu | 0 / 0 / 1 | BAS-neutral |  |  |
| 5686–5686 | beraknat | oversiktLast | 0 / 0 / 1 | BAS-neutral |  |  |
| 5691–5691 | state | oversiktSett, setOversiktSett | 0 / 0 / 1 | BAS-neutral |  |  (spridd) |
| 5692–5692 | ref | oversiktKolladRef | 0 / 0 / 1 | BAS-neutral |  |  (spridd) |
| 5694–5694 | ref | oversiktLastSigRef | 0 / 0 / 1 | BAS-neutral |  |  (spridd) |
| 7576–7576 | beraknat | skotarMaskinId | 0 / 0 / 1 | MASKIN-med-planerarläsare | skotarKorvy |  |
| 7797–7797 | hook | skotarVader | 0 / 0 / 1 | BAS | testlage |  (spridd) |
| 7928–7928 | state | testStallVidAvlagg, setTestStallVidAvlagg | 0 / 0 / 1 | BAS |  |  (spridd) |
| 8112–8112 | beraknat | andelAvverkat | 0 / 0 / 1 | MASKIN |  |  (spridd) inte grindad av maskinläget i koden |
| 8120–8120 | hook | omradeNu | 0 / 0 / 1 | MASKIN |  |  hook: grinden (om någon) ligger i hook-filen, inte i sidan — kontrolleras i 4N-3c |
| 9410–9410 | jsx | jsx | 0 / 0 / 1 | MASKIN |  |  inte grindad av maskinläget i koden |

### GPS-kod som Martin låst i kärnan (beslut 2026-12-31)

| rader i sidan | typ | namn | rader P / M / båda | klassa.mjs | grind i koden | kopplad över gränsen |
|---|---|---|---|---|---|---|
| 8863–8960 | jsx | jsx | 7 / 0 / 68 | MASKIN | korvyActive |  GPS-kod: stannar i kärnan (beslut 2026-12-31) |
| 2170–2189 | callback | acquireGpsWithFallback | 0 / 9 / 11 | MASKIN | testlageAktivRef |  GPS-kod: stannar i kärnan (beslut 2026-12-31) |
| 4270–4289 | beraknat | aktiveraKompass | 12 / 0 / 1 | PLAN |  |  GPS-kod: stannar i kärnan (beslut 2026-12-31) |
| 5484–5494 | beraknat | circlePolygon | 0 / 10 / 1 | MASKIN |  |  GPS-kod: stannar i kärnan (beslut 2026-12-31) |
| 7949–7953 | beraknat | samlaTelefonPosition | 4 / 0 / 1 | MASKIN |  |  GPS-kod: stannar i kärnan (beslut 2026-12-31) |
| 2194–2197 | callback | aktiveraPlats | 0 / 0 / 2 | MASKIN |  |  (spridd) GPS-kod: stannar i kärnan (beslut 2026-12-31) |
| 10877–10879 | jsx | jsx | 0 / 0 / 2 | BLANDAD |  |  GPS-kod: stannar i kärnan (beslut 2026-12-31) |
| 3118–3118 | hook | avverkat, framsteg, framstegIndataRef, raknaAvverkat | 0 / 0 / 1 | MASKIN |  |  GPS-kod: stannar i kärnan (beslut 2026-12-31) |
| 5187–5187 | hook | useKorordningKarta | 0 / 0 / 1 | MASKIN |  |  GPS-kod: stannar i kärnan (beslut 2026-12-31) |
| 5524–5524 | beraknat | kartBearing | 0 / 0 / 1 | MASKIN |  |  GPS-kod: stannar i kärnan (beslut 2026-12-31) |
| 5670–5670 | memo | viktigtNu | 0 / 0 / 1 | MASKIN |  |  GPS-kod: stannar i kärnan (beslut 2026-12-31) |
| 6067–6067 | hook | useKorvyLarmKarta | 0 / 0 / 1 | MASKIN |  |  GPS-kod: stannar i kärnan (beslut 2026-12-31) |
| 8110–8110 | memo | miljoAntal | 0 / 0 / 1 | MASKIN |  |  (spridd) GPS-kod: stannar i kärnan (beslut 2026-12-31) |
| 8113–8113 | beraknat | hogstubbarVy | 0 / 0 / 1 | MASKIN |  |  (spridd) GPS-kod: stannar i kärnan (beslut 2026-12-31) |
| 8114–8114 | beraknat | evighetstradVy | 0 / 0 / 1 | MASKIN |  |  (spridd) GPS-kod: stannar i kärnan (beslut 2026-12-31) |
| 8121–8121 | beraknat | pillHogstubbar | 0 / 0 / 1 | MASKIN |  |  GPS-kod: stannar i kärnan (beslut 2026-12-31) |
| 8125–8125 | beraknat | pillEvighetstrad | 0 / 0 / 1 | MASKIN |  |  GPS-kod: stannar i kärnan (beslut 2026-12-31) |
| 8127–8127 | beraknat | planMiljoText | 0 / 0 / 1 | MASKIN |  |  (spridd) GPS-kod: stannar i kärnan (beslut 2026-12-31) |
| 10880–10880 | jsx | jsx | 0 / 0 / 1 | MASKIN | korvyActive |  GPS-kod: stannar i kärnan (beslut 2026-12-31) |

## Stannar i kärnan

- **Körs i båda grupperna** (767 enheter, 5784 rader).
- **Ingen körning bevisar något** (467 enheter, 3967 rader): allt som golden inte kör — riktig GPS, Picture-in-Picture, kort som bara visas ibland, ritlägen som inte provats — räknas som gemensamt.

Hela listan tas fram med `lage-analys.mjs --tsv <fil>` (ligger inte i repot).

| typ | PLANERING | MASKIN | KARNA-bada | KARNA-ej-bevisat | KARNA-beslut | OKLART-planering | OKLART-maskin |
|---|---:|---:|---:|---:|---:|---:|---:|
| anrop | 0 | 0 | 0 | 1 | 0 | 0 | 0 |
| state | 0 | 0 | 243 | 46 | 0 | 14 | 28 |
| effekt | 1 | 3 | 93 | 64 | 0 | 4 | 10 |
| hook | 0 | 2 | 47 | 9 | 3 | 9 | 15 |
| ref | 0 | 0 | 142 | 28 | 0 | 8 | 36 |
| beraknat | 0 | 0 | 159 | 53 | 9 | 34 | 25 |
| callback | 0 | 1 | 14 | 12 | 2 | 3 | 19 |
| annat | 0 | 0 | 5 | 23 | 0 | 1 | 2 |
| memo | 0 | 0 | 25 | 4 | 2 | 5 | 4 |
| jsx | 0 | 3 | 39 | 227 | 3 | 22 | 5 |

## Körning × statisk klass

Raderna är körningsbevis (P/M/K/N = planering/maskin/båda/inget), kolumnerna klassa.mjs (P/M/K/blandad).

| bevis | P | M | K | blandad |
|---|---:|---:|---:|---:|
| P | 24 | 26 | 43 | 12 |
| M | 3 | 57 | 80 | 28 |
| K | 175 | 137 | 409 | 46 |
| N | 52 | 56 | 350 | 9 |

## Importer som bara en sida behöver (bundlekandidater)

Bara PlaneringsVy-enheter använder (0):

- (inga)

Bara MaskinVy-enheter använder (6):

- `../../components/planering/skotar/VaderMorgon`
- `../../lib/hooks/useVaderHytt`
- `../../lib/korvyKlar`
- `../../lib/maskinPositionDb`
- `../../lib/objektKandidater`
- `@/lib/hooks/useGpsSaknasLang`

