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
- tack-skordare-mus.json (M, 6312 rader körda i page.tsx)
- tack-valjmaskin-mus.json (X, 5123 rader körda i page.tsx)

Rader i `app/planering/page.tsx` som kartlades: 12147. Körda i någon planeringskörning: 5981, i någon maskinkörning: 6621, i båda: 5855, aldrig körda: 5400.

Tröskel: minst 2 rader som bara körs i ena gruppen och högst 5 % (minst 1) i den andra; `båda` = minst 4 gemensamma rader eller bevis i båda.

## Metod och begränsningar

- **Mätning, ingen appkod.** V8:s precisa blocktäckning (CDP `Profiler.startPreciseCoverage`) samlas av golden-riggen (`scripts/golden/tackning.mjs`, bara med `GOLDEN_TACKNING=<fil>`) medan scenarierna körs i `next dev`; raderna mappas tillbaka till originalkällan via modulernas sourcemaps. Inget committas i appen.
- **Grupper:** planering = `/planering` utan maskin (mus, touch, förare), maskin = `/maskin?som=` (skotare och skördare) och enhetsläge med riktig geolocation (skördare, skotare). Läget "Vilken maskin?" räknas som bevis för båda.
- **En enhet** = en toppnivåsats i `PlannerPage` (samma indelning som `klassa.mjs`). Hamnar i PlaneringsVy/MaskinVy bara om körningen visar att just den gruppen kör den OCH den statiska klassningen håller med. Allt annat stannar i kärnan.
- **Spridning:** en enhet utan eget bevis följer sina läsare (läses den bara av enheter som bevisats tillhöra en sida) — markerat `(spridd)`. Enheter som läses av 40 namn eller fler (`bunt`) sprider inte.
- **Det golden inte kör räknas som gemensamt:** riktig GPS-hårdvara och serieport, Picture-in-Picture, kort som bara visas ibland (larm för ledningar i närheten, besök, instruktioner), allt som kräver data som mocken saknar, och vägar som inte provats. Bristen på bevis flyttar aldrig något — den lämnar kvar det i kärnan.
- **Svagheter:** täckningen är rader som körts minst en gång, inte "är beroende av". Ett scenario som inte når en rad ger KARNA-ej-bevisat, inte fel. Täckningen nollas när sidan navigerar (de sista sekunderna före en omladdning kan saknas). Touch är bara körd i planeringslägena. Datan är mockens (Brokamåla).
- **Observation:** i maskinlägena (testläge `?som=`) renderas hela planerarens gränssnitt också — ⓘ-kortets alla rader, Rita & mät, trakt-kortets Justera gräns — eftersom testläget är admin. Det är därför så lite skiljer sig i körningen. Det som skiljer sidorna är i praktiken GPS-, körvy-, lass- och larmkoden (MASKIN) respektive planerarens hörn-/rita-/Klar-med-trakten-kod (PLANERING).

## Sammanfattning

| utfall | enheter | rader |
|---|---:|---:|
| PLANERING | 16 | 249 |
| MASKIN | 72 | 899 |
| KARNA-bada | 682 | 4762 |
| KARNA-ej-bevisat | 446 | 4017 |
| OKLART-planering | 63 | 490 |
| OKLART-maskin | 228 | 2043 |

## Går till PlaneringsVy

Bevisat av körning (bara planeringslägen kör dem) OCH av den statiska klassningen (`klassa.mjs`: PLAN).

| rader i sidan | typ | namn | rader P / M / båda | klassa.mjs | kopplad över gränsen |
|---|---|---|---|---|---|
| 11093–11204 | jsx | jsx | 0 / 0 / 1 | PLAN |  |
| 4270–4289 | beraknat | aktiveraKompass | 12 / 0 / 1 | PLAN | 2 |
| 9563–9582 | jsx | jsx | 0 / 0 / 1 | PLAN |  |
| 9584–9603 | jsx | jsx | 0 / 0 / 1 | PLAN |  |
| 9691–9704 | jsx | jsx | 8 / 0 / 1 | PLAN |  |
| 4487–4498 | effekt | useEffect | 5 / 0 / 3 | PLAN |  |
| 3996–4005 | beraknat | hornTaBort | 0 / 0 / 1 | PLAN |  (spridd) |
| 11081–11090 | jsx | jsx | 0 / 0 / 1 | PLAN |  |
| 10805–10812 | jsx | jsx | 0 / 0 / 1 | PLAN |  |
| 2774–2780 | effekt | useEffect | 4 / 0 / 3 | PLAN |  |
| 13055–13061 | jsx | jsx | 0 / 0 / 3 | PLAN |  |
| 2677–2681 | beraknat | klarAterstallKamera | 0 / 0 / 1 | PLAN |  (spridd) |
| 2666–2666 | ref | klarVyRef | 0 / 0 / 1 | PLAN | 3 |
| 2674–2674 | ref | klarEfterRef | 0 / 0 / 1 | PLAN | 1 |
| 5075–5075 | state | redAterEfterRit, setRedAterEfterRit | 0 / 0 / 1 | PLAN | 1 (spridd) |
| 6801–6801 | beraknat | gpsSparNamn | 0 / 0 / 1 | PLAN |  (spridd) |

## Går till MaskinVy

Bevisat av körning (bara maskinlägen kör dem) OCH av den statiska klassningen (MASKIN).

| rader i sidan | typ | namn | rader P / M / båda | klassa.mjs | kopplad över gränsen |
|---|---|---|---|---|---|
| 2332–2481 | effekt | useEffect | 0 / 13 / 113 | MASKIN |  |
| 5875–5986 | effekt | useGpsEffekt | 0 / 5 / 104 | MASKIN |  |
| 4086–4176 | effekt | useEffect | 0 / 18 / 56 | MASKIN |  |
| 11935–12018 | jsx | jsx | 0 / 0 / 0 | MASKIN |  |
| 11653–11731 | jsx | jsx | 0 / 24 / 38 | MASKIN |  |
| 2093–2164 | effekt | useEffect | 0 / 35 / 25 | MASKIN |  |
| 5194–5246 | effekt | useGpsEffekt | 0 / 16 / 6 | MASKIN |  |
| 2001–2029 | callback | maskindatorJa | 0 / 0 / 2 | MASKIN | 1 |
| 9315–9342 | jsx | jsx | 0 / 0 / 1 | MASKIN |  |
| 10852–10872 | jsx | jsx | 0 / 0 / 1 | MASKIN |  |
| 2170–2189 | callback | acquireGpsWithFallback | 0 / 9 / 11 | MASKIN | 2 |
| 10656–10672 | jsx | jsx | 0 / 0 / 1 | MASKIN |  |
| 9785–9798 | jsx | jsx | 0 / 0 / 1 | MASKIN |  |
| 5251–5262 | effekt | useGpsEffekt | 0 / 0 / 3 | MASKIN |  |
| 5484–5494 | beraknat | circlePolygon | 0 / 10 / 1 | MASKIN | 1 |
| 7973–7983 | beraknat | taBortPrick | 0 / 0 / 1 | MASKIN |  (spridd) |
| 2071–2080 | callback | valjGpsPort | 0 / 0 / 2 | MASKIN |  |
| 2557–2566 | callback | startaVisaSomMaskin | 0 / 8 / 2 | MASKIN |  |
| 2062–2069 | callback | installeraApp | 0 / 0 / 2 | MASKIN |  (spridd) |
| 2572–2576 | effekt | useEffect | 0 / 2 / 3 | MASKIN |  |
| 7949–7953 | beraknat | samlaTelefonPosition | 0 / 0 / 1 | MASKIN | 2 |
| 2082–2085 | callback | bytGpsBaud | 0 / 0 / 2 | MASKIN |  |
| 2194–2197 | callback | aktiveraPlats | 0 / 0 / 2 | MASKIN | 1 (spridd) |
| 504–504 | ref | korLageRef | 0 / 0 / 1 | MASKIN | 1 (spridd) |
| 1808–1808 | state | gpsFixAt, setGpsFixAt | 0 / 0 / 1 | MASKIN | 1 (spridd) |
| 1811–1811 | state | platsAktiverad, setPlatsAktiverad | 0 / 0 / 1 | MASKIN | 1 (spridd) |
| 1820–1820 | state | gpsSaknasNu, setGpsSaknasNuRaw | 0 / 0 / 1 | MASKIN | 1 (spridd) |
| 1821–1821 | ref | gpsSaknasNuRef | 0 / 0 / 1 | MASKIN |  (spridd) |
| 1822–1822 | callback | setGpsSaknasNu | 0 / 0 / 1 | MASKIN |  (spridd) |
| 1823–1823 | ref | gpsLangVidFixRef | 0 / 0 / 1 | MASKIN | 1 (spridd) |
| 1826–1826 | state | valjerPort, setValjerPort | 0 / 0 / 1 | MASKIN |  (spridd) |
| 1827–1827 | state | portFel, setPortFel | 0 / 0 / 1 | MASKIN |  (spridd) |
| 1829–1829 | state | gpsBaudVal, setGpsBaudValState | 0 / 0 / 1 | MASKIN | 1 (spridd) |
| 1830–1830 | state | gpsBaudHittad, setGpsBaudHittad | 0 / 0 / 1 | MASKIN | 1 (spridd) |
| 1831–1831 | state | provarBaud, setProvarBaud | 0 / 0 / 1 | MASKIN |  (spridd) |
| 1837–1837 | state | webSerialStott, setWebSerialStott | 0 / 0 / 1 | MASKIN | 3 (spridd) |
| 1838–1838 | effekt | useEffect | 0 / 0 / 1 | MASKIN |  |
| 1948–1948 | ref | maskindatorStartGjordRef | 0 / 0 / 1 | MASKIN |  (spridd) |
| 1949–1949 | ref | maskindatorFragatRef | 0 / 0 / 1 | MASKIN | 1 (spridd) |
| 1951–1951 | state | maskindatorGeoKlar, setMaskindatorGeoKlar | 0 / 0 / 1 | MASKIN |  (spridd) |
| 1952–1952 | ref | avstamningsMinneRef | 0 / 0 / 1 | MASKIN |  |
| 1953–1953 | ref | avstamningPagarRef | 0 / 0 / 1 | MASKIN |  (spridd) |
| 1954–1954 | ref | kandidatStoppRef | 0 / 0 / 1 | MASKIN | 1 (spridd) |
| 1955–1955 | ref | maskindatorKmInneRef | 0 / 0 / 1 | MASKIN |  (spridd) |
| 2086–2086 | callback | kopplaBortGpsPort | 0 / 0 / 1 | MASKIN |  |
| 2656–2656 | hook | useGpsVakter | 0 / 0 / 1 | MASKIN |  |
| 2886–2886 | ref | korvyPrevCameraRef | 0 / 0 / 1 | MASKIN |  (spridd) |
| 2898–2898 | beraknat | sparaKorvyGrundzoom | 0 / 0 / 1 | MASKIN |  (spridd) |
| 2901–2901 | ref | kursLageRef | 0 / 0 / 1 | MASKIN |  |
| 2907–2907 | ref | korvyNextItemsRef | 0 / 0 / 1 | MASKIN |  (spridd) |
| 2974–2974 | hook | useKorvySparBas | 0 / 0 / 1 | MASKIN |  |
| 2977–2977 | hook | useHyttsparAckumulering | 0 / 0 / 1 | MASKIN |  |
| 3118–3118 | hook | avverkat, framsteg, framstegIndataRef, raknaAvverkat | 0 / 0 / 1 | MASKIN | 7 |
| 5187–5187 | hook | useKorordningKarta | 0 / 0 / 1 | MASKIN |  |
| 5353–5353 | state | viktigtNycklarText, setViktigtNycklarText | 0 / 0 / 1 | MASKIN | 2 (spridd) |
| 5356–5356 | hook | useMarkorSynk | 0 / 0 / 1 | MASKIN |  |
| 5524–5524 | beraknat | kartBearing | 0 / 0 / 1 | MASKIN | 1 |
| 5536–5536 | hook | hand, kompassTryck, centreraSynlig, centreraTryck, zoomValOp | 0 / 0 / 1 | MASKIN | 5 |
| 5670–5670 | memo | viktigtNu | 0 / 0 / 1 | MASKIN | 2 |
| 6067–6067 | hook | useKorvyLarmKarta | 0 / 0 / 1 | MASKIN |  |
| 7843–7843 | hook | vaderHytt | 0 / 0 / 1 | MASKIN | 2 |
| 7880–7880 | hook | gpsLang | 0 / 0 / 1 | MASKIN | 2 |
| 8110–8110 | memo | miljoAntal | 0 / 0 / 1 | MASKIN | 2 (spridd) |
| 8112–8112 | beraknat | andelAvverkat | 0 / 0 / 1 | MASKIN |  (spridd) |
| 8113–8113 | beraknat | hogstubbarVy | 0 / 0 / 1 | MASKIN | 1 (spridd) |
| 8114–8114 | beraknat | evighetstradVy | 0 / 0 / 1 | MASKIN | 1 (spridd) |
| 8120–8120 | hook | omradeNu | 0 / 0 / 1 | MASKIN | 2 |
| 8121–8121 | beraknat | pillHogstubbar | 0 / 0 / 1 | MASKIN | 2 |
| 8125–8125 | beraknat | pillEvighetstrad | 0 / 0 / 1 | MASKIN | 2 |
| 9400–9400 | jsx | jsx | 0 / 0 / 1 | MASKIN |  |
| 9410–9410 | jsx | jsx | 0 / 0 / 1 | MASKIN |  |
| 10880–10880 | jsx | jsx | 0 / 0 / 1 | MASKIN |  |

## Oklart — stannar i kärnan

Körningen och den statiska klassningen säger olika, eller bara en av dem pekar åt ett håll. Hellre för mycket i kärnan än något som tappas.

### Körningen säger planering, statiken säger inte PLAN

| rader i sidan | typ | namn | rader P / M / båda | klassa.mjs | kopplad över gränsen |
|---|---|---|---|---|---|
| 10542–10649 | jsx | jsx | 0 / 0 / 1 | BAS |  |
| 8863–8960 | jsx | jsx | 7 / 0 / 68 | MASKIN |  |
| 2286–2320 | effekt | useEffect | 4 / 0 / 4 | BLANDAD |  |
| 10822–10849 | jsx | jsx | 0 / 0 / 1 | BAS |  |
| 9358–9384 | jsx | jsx | 4 / 0 / 18 | MASKIN |  |
| 9277–9301 | jsx | jsx | 0 / 0 / 1 | MASKIN |  |
| 9605–9621 | jsx | jsx | 0 / 0 / 1 | BAS |  |
| 2605–2620 | beraknat | centreraPaObjekt | 2 / 0 / 14 | BAS-neutral |  |
| 7160–7173 | beraknat | toggleGpsPause | 0 / 0 / 1 | BAS-neutral |  (spridd) |
| 8094–8107 | effekt | useEffect | 9 / 0 / 5 | BAS |  |
| 4522–4533 | callback | korOmVagdata | 9 / 0 / 2 | BAS-neutral |  |
| 1399–1409 | callback | vaxlaVidaDel | 0 / 0 / 2 | BAS-neutral |  |
| 8072–8079 | effekt | useEffect | 4 / 0 / 4 | BAS |  |
| 2033–2039 | callback | maskindatorAnnat | 0 / 0 / 2 | BAS-neutral |  (spridd) |
| 6107–6113 | annat | annat | 2 / 0 / 1 | BAS |  |
| 8790–8795 | jsx | jsx | 0 / 0 / 1 | MASKIN |  |
| 7825–7828 | memo | massaGallringsMaskiner | 0 / 0 / 3 | MASKIN |  (spridd) |
| 398–400 | beraknat | simuleradForare | 0 / 0 / 3 | BAS |  (spridd) |
| 4910–4912 | beraknat | getIconBorder | 0 / 0 / 3 | MASKIN |  |
| 7839–7840 | beraknat | riskKortData | 0 / 0 / 2 | PLAN-med-maskinläsare |  |
| 8055–8056 | beraknat | kartLageIgang | 0 / 0 / 2 | BAS |  (spridd) |
| 8059–8060 | beraknat | vagForslagListSynlig | 0 / 0 / 1 | BAS-neutral |  |
| 397–397 | state | simuleradForareId, setSimuleradForareId | 0 / 0 / 1 | BAS |  (spridd) |
| 405–405 | beraknat | visarSomForare | 0 / 0 / 1 | MASKIN |  (spridd) |
| 508–508 | state | vagSpokeAktiv, setVagSpokeAktiv | 0 / 0 / 1 | BAS-neutral |  (spridd) |
| 1257–1257 | state | framhavdMarkering, setFramhavdMarkering | 0 / 0 / 1 | BAS-neutral |  |
| 1259–1259 | state | framhavdTyp, setFramhavdTyp | 0 / 0 / 1 | BAS-neutral |  |
| 1261–1261 | ref | omNavRef | 0 / 0 / 1 | BAS-neutral |  |
| 1262–1262 | ref | framhavdLageRef | 0 / 0 / 1 | BAS-neutral |  (spridd) |
| 1267–1267 | ref | slappFramhavningRef | 0 / 0 / 1 | BAS-neutral |  |
| 1268–1268 | state | vidaDirektiv, setVidaDirektiv | 0 / 0 / 1 | MASKIN |  (spridd) |
| 1270–1270 | state | vidaStruket, setVidaStruket | 0 / 0 / 1 | MASKIN |  |
| 1273–1273 | memo | vidaGiltig | 0 / 0 / 1 | MASKIN |  |
| 1757–1757 | state | measurePath, setMeasurePath | 0 / 0 / 1 | BAS-neutral |  (spridd) |
| 1758–1758 | state | isMeasuring, setIsMeasuring | 0 / 0 / 1 | BAS-neutral |  (spridd) |
| 1875–1875 | ref | svepFranListaRef | 0 / 0 / 1 | BAS |  (spridd) |
| 1913–1913 | hook | useBakgrundsNedladdning | 0 / 0 / 1 | BAS |  |
| 2597–2597 | beraknat | objektKartCenter | 0 / 0 / 1 | BAS |  |
| 2661–2661 | hook | klarHook | 0 / 0 / 1 | PLAN-med-maskinläsare |  |
| 2752–2752 | memo | riskLista | 0 / 0 / 1 | PLAN-med-maskinläsare |  |
| 2753–2753 | beraknat | riskGodkand | 0 / 0 / 1 | PLAN-med-maskinläsare |  |
| 2757–2757 | beraknat | forarRiskNu | 0 / 0 / 1 | PLAN-med-maskinläsare |  |
| 2771–2771 | beraknat | klarSkickad | 0 / 0 / 1 | BAS |  (spridd) |
| 2772–2772 | beraknat | klarChip | 0 / 0 / 1 | PLAN-med-maskinläsare |  (spridd) |
| 2893–2893 | hook | korspTj | 0 / 0 / 1 | MASKIN-med-planerarläsare |  (spridd) |
| 5112–5112 | beraknat | vagSpoke | 0 / 0 / 1 | BAS-neutral |  |
| 5113–5113 | memo | vagSpokeFarg | 0 / 0 / 1 | BAS-neutral |  |
| 5522–5522 | beraknat | korspTjEff | 0 / 0 / 1 | MASKIN |  (spridd) |
| 5538–5538 | hook | useKorvyIkonerOchWhitelist | 0 / 0 / 1 | MASKIN |  |
| 5563–5563 | hook | useKorvySkyddDefer | 0 / 0 / 1 | MASKIN |  |
| 6036–6036 | hook | usePlanSparLager | 0 / 0 / 1 | MASKIN |  |
| 6065–6065 | hook | useKorvyLagerSynlighet | 0 / 0 / 1 | MASKIN |  |
| 6074–6074 | hook | useKorvyEtiketter | 0 / 0 / 1 | MASKIN |  |
| 7829–7829 | beraknat | massaAktiv | 0 / 0 / 1 | MASKIN |  (spridd) |
| 7830–7830 | hook | massaLangd | 0 / 0 / 1 | MASKIN |  (spridd) |
| 7831–7831 | state | massaArkOppet, setMassaArkOppet | 0 / 0 / 1 | MASKIN |  (spridd) |
| 7832–7832 | beraknat | massaJag | 0 / 0 / 1 | MASKIN |  (spridd) |
| 7833–7833 | beraknat | massaPill | 0 / 0 / 1 | MASKIN |  (spridd) |
| 7835–7835 | beraknat | massaLasfel | 0 / 0 / 1 | MASKIN |  (spridd) |
| 7896–7896 | beraknat | nyttRadH | 0 / 0 / 1 | MASKIN |  |
| 8014–8014 | beraknat | framhavListSynlig | 0 / 0 / 1 | BAS-neutral |  (spridd) |
| 8093–8093 | memo | symbolTraktM | 0 / 0 / 1 | BAS-neutral |  |
| 8127–8127 | beraknat | planMiljoText | 0 / 0 / 1 | MASKIN |  (spridd) |

### Körningen säger maskin, statiken säger inte MASKIN

| rader i sidan | typ | namn | rader P / M / båda | klassa.mjs | kopplad över gränsen |
|---|---|---|---|---|---|
| 6803–6997 | beraknat | startGpsTracking | 0 / 111 / 1 | BLANDAD |  |
| 8484–8611 | beraknat | maskinLager | 0 / 34 / 36 | MASKIN-med-planerarläsare |  |
| 11445–11562 | jsx | jsx | 0 / 77 / 0 | PLAN |  |
| 6451–6566 | beraknat | checkBoundaryTma | 0 / 29 / 1 | PLAN |  |
| 7175–7285 | beraknat | toggleTracking | 0 / 0 / 1 | BLANDAD |  |
| 6999–7070 | beraknat | stopGpsTracking | 0 / 0 / 1 | PLAN |  |
| 8214–8284 | beraknat | utforMerge | 0 / 0 / 1 | BAS-neutral |  |
| 4552–4599 | effekt | useEffect | 0 / 25 / 17 | PLAN |  |
| 8657–8704 | annat | annat | 0 / 4 / 24 | BLANDAD |  |
| 4030–4076 | beraknat | avslutaHornEdit | 0 / 0 / 1 | PLAN |  |
| 4631–4677 | effekt | useEffect | 0 / 13 / 20 | PLAN |  |
| 7073–7118 | beraknat | saveAndShowPopup | 0 / 23 / 1 | PLAN |  |
| 1531–1572 | callback | saveInfoToDb | 0 / 17 / 25 | BAS-neutral |  |
| 4864–4902 | beraknat | renderIcon | 0 / 3 / 26 | BAS |  |
| 784–821 | beraknat | justeraGrans | 0 / 0 / 1 | PLAN |  |
| 6408–6445 | beraknat | fetchSmhiWeather | 0 / 30 / 1 | PLAN |  |
| 922–954 | effekt | useEffect | 0 / 4 / 27 | BAS |  |
| 3875–3907 | effekt | useEffect | 0 / 20 / 13 | BAS |  |
| 4706–4738 | effekt | useEffect | 0 / 4 / 26 | PLAN |  |
| 751–780 | beraknat | oppnaGranskort | 0 / 23 / 1 | BAS |  |
| 5285–5313 | callback | startaJobbFranKort | 0 / 0 / 2 | BLANDAD |  |
| 699–724 | callback | sparaAnteckning | 0 / 0 / 2 | BAS-neutral |  |
| 3950–3975 | beraknat | ritaHornEdit | 0 / 0 / 1 | PLAN |  |
| 4792–4817 | effekt | useEffect | 0 / 4 / 22 | PLAN |  |
| 4603–4627 | beraknat | korTraktAnalysPolygon | 0 / 16 / 1 | PLAN |  |
| 5719–5743 | effekt | useEffect | 0 / 5 / 20 | BLANDAD |  |
| 9706–9729 | jsx | jsx | 0 / 10 / 1 | PLAN |  |
| 8192–8210 | beraknat | hittaMergeKandidat | 0 / 0 / 1 | BAS-neutral |  |
| 4684–4700 | effekt | useEffect | 0 / 11 / 6 | PLAN |  |
| 6233–6248 | beraknat | getRoadCategory | 0 / 0 / 1 | BAS |  (spridd) |
| 6569–6584 | beraknat | pointToSegmentDistance | 0 / 0 / 1 | PLAN |  (spridd) |
| 6587–6601 | beraknat | gpsToMap | 0 / 11 / 1 | BAS |  |
| 3527–3540 | annat | annat | 0 / 0 / 1 | BAS |  |
| 7465–7478 | beraknat | cancelDrawing | 0 / 13 / 1 | PLAN |  |
| 8641–8654 | beraknat | valjObjektIMaskin | 0 / 0 / 1 | MASKIN-med-planerarläsare |  |
| 7146–7158 | beraknat | continueWithColor | 0 / 12 / 1 | PLAN |  |
| 2237–2248 | effekt | useEffect | 0 / 9 / 3 | PLAN |  |
| 625–635 | callback | sparaYtaMedia | 0 / 0 / 2 | BAS-neutral |  |
| 5744–5754 | callback | borjaKora | 0 / 9 / 2 | BAS-neutral |  |
| 13701–13711 | jsx | jsx | 0 / 8 / 1 | BAS |  |
| 613–622 | callback | raderaMediaFil | 0 / 0 / 2 | BAS |  (spridd) |
| 5572–5581 | callback | flyttaTestPosition | 0 / 8 / 2 | BAS |  |
| 868–876 | callback | updateMarkerDataInDb | 0 / 0 / 2 | BAS-neutral |  (spridd) |
| 6397–6405 | beraknat | isTmaSkyddsklassad | 0 / 0 / 1 | PLAN |  (spridd) |
| 8628–8636 | beraknat | valjObjektUrLista | 0 / 0 / 1 | BAS |  (spridd) |
| 11432–11440 | jsx | jsx | 0 / 4 / 4 | PLAN |  |
| 5440–5447 | beraknat | bearingTo | 0 / 7 / 1 | BAS |  |
| 8618–8625 | beraknat | ingetObjektKortEl | 0 / 0 / 2 | BAS |  (spridd) |
| 639–645 | callback | sparaYtaMediaText | 0 / 0 / 2 | BAS-neutral |  |
| 5756–5762 | beraknat | lasAlltOversikt | 0 / 6 / 1 | BAS-neutral |  |
| 6762–6768 | effekt | useGpsEffekt | 0 / 2 / 5 | PLAN |  |
| 648–653 | callback | raderaYtaMedia | 0 / 0 / 2 | BAS-neutral |  |
| 2203–2208 | effekt | useGpsEffekt | 0 / 3 / 3 | BAS |  |
| 5596–5601 | effekt | useEffect | 0 / 2 / 4 | BAS |  |
| 2538–2542 | callback | valjMaskinIgen | 0 / 0 / 2 | MASKIN-med-planerarläsare |  |
| 3941–3945 | beraknat | clearDrawingPreview | 0 / 4 / 1 | PLAN |  |
| 5279–5283 | memo | ingetObjektHorTill | 0 / 0 / 3 | PLAN-med-maskinläsare |  (spridd) |
| 5530–5534 | beraknat | liveKartBearing | 0 / 4 / 1 | MASKIN-med-planerarläsare |  |
| 5585–5589 | effekt | useEffect | 0 / 2 / 3 | BAS |  |
| 7122–7126 | effekt | useEffect | 0 / 2 / 3 | PLAN |  |
| 7459–7463 | beraknat | undoLastSegment | 0 / 0 / 1 | BAS-neutral |  (spridd) |
| 7520–7524 | beraknat | visaKvitto | 0 / 4 / 1 | BAS |  |
| 8021–8025 | beraknat | oppnaBasvagSteg | 0 / 0 / 1 | BAS-neutral |  (spridd) |
| 8026–8030 | beraknat | startaBasvagRita | 0 / 0 / 1 | BAS-neutral |  (spridd) |
| 2531–2534 | callback | tillAppen | 0 / 0 / 2 | MASKIN-med-planerarläsare |  (spridd) |
| 5375–5378 | memo | tradForslag | 0 / 0 / 3 | BAS-neutral |  (spridd) |
| 8186–8189 | beraknat | basvagEndarLL | 0 / 0 / 1 | BAS-neutral |  (spridd) |
| 1887–1889 | beraknat | startHinderNu | 0 / 0 / 3 | BAS |  (spridd) |
| 2525–2527 | callback | avslutaTestlage | 0 / 0 / 2 | BAS |  (spridd) |
| 5695–5697 | effekt | useEffect | 0 / 0 / 3 | BAS |  |
| 7919–7921 | beraknat | lastNycklar | 0 / 0 / 3 | BAS-neutral |  |
| 8036–8038 | beraknat | ritNamn | 0 / 0 / 3 | BAS-neutral |  (spridd) |
| 10877–10879 | jsx | jsx | 0 / 0 / 2 | BLANDAD |  |
| 915–915 | state | autosparFel, setAutosparFel | 0 / 0 / 1 | BAS-neutral |  |
| 916–916 | state | autosparOm, setAutosparOm | 0 / 0 / 1 | BAS-neutral |  |
| 917–917 | beraknat | markeraAutosparFel | 0 / 0 / 1 | BAS-neutral |  |
| 1010–1010 | state | fartMatarePa, setFartMatarePa | 0 / 0 / 1 | BAS |  (spridd) |
| 1224–1224 | state | stickvagWarningShown, setStickvagWarningShown | 0 / 0 / 1 | BAS |  (spridd) |
| 1242–1242 | state | savedVagColor, setSavedVagColor | 0 / 0 / 1 | PLAN |  (spridd) |
| 1274–1274 | state | traktData, setTraktData | 0 / 0 / 1 | PLAN |  (spridd) |
| 1275–1275 | state | prognosSettings, setPrognosSettings | 0 / 0 / 1 | BAS-neutral |  (spridd) |
| 1287–1287 | state | checklistItems, setChecklistItems | 0 / 0 / 1 | BAS-neutral |  (spridd) |
| 1297–1297 | state | infoSkordareMaskinId, setInfoSkordareMaskinId | 0 / 0 / 1 | BAS |  (spridd) |
| 1298–1298 | state | infoSkordareUtforare, setInfoSkordareUtforare | 0 / 0 / 1 | BAS |  (spridd) |
| 1299–1299 | state | infoSkordareUtforareNamn, setInfoSkordareUtforareNamn | 0 / 0 / 1 | BAS |  (spridd) |
| 1303–1303 | state | infoSkordareBandPar, setInfoSkordareBandPar | 0 / 0 / 1 | BAS-neutral |  (spridd) |
| 1305–1305 | state | infoSkordareManFallText, setInfoSkordareManFallText | 0 / 0 / 1 | BAS-neutral |  (spridd) |
| 1306–1306 | state | infoSkotareMaskinId, setInfoSkotareMaskinId | 0 / 0 / 1 | BAS |  (spridd) |
| 1307–1307 | state | infoSkotareUtforare, setInfoSkotareUtforare | 0 / 0 / 1 | BAS |  (spridd) |
| 1308–1308 | state | infoSkotareUtforareNamn, setInfoSkotareUtforareNamn | 0 / 0 / 1 | BAS |  (spridd) |
| 1310–1310 | state | infoSkotareBandPar, setInfoSkotareBandPar | 0 / 0 / 1 | BAS-neutral |  (spridd) |
| 1312–1312 | state | infoSkotareRisDirekt, setInfoSkotareRisDirekt | 0 / 0 / 1 | BAS-neutral |  (spridd) |
| 1318–1318 | state | infoSkotareKonfig, setInfoSkotareKonfig | 0 / 0 / 1 | BAS-neutral |  (spridd) |
| 1319–1319 | state | infoTrailerIn, setInfoTrailerIn | 0 / 0 / 1 | BAS-neutral |  (spridd) |
| 1320–1320 | state | infoTransportKommentar, setInfoTransportKommentar | 0 / 0 / 1 | BAS-neutral |  (spridd) |
| 1322–1322 | state | infoMarkagareVedText, setInfoMarkagareVedText | 0 / 0 / 1 | PLAN |  (spridd) |
| 1323–1323 | state | infoAnteckningar, setInfoAnteckningar | 0 / 0 / 1 | BAS-neutral |  (spridd) |
| 1357–1357 | state | anteckningSparar, setAnteckningSparar | 0 / 0 / 1 | BAS-neutral |  (spridd) |
| 1370–1370 | state | infoSkotareExtraVagn, setInfoSkotareExtraVagn | 0 / 0 / 1 | BAS-neutral |  (spridd) |
| 1373–1373 | state | generelltTillstand, setGenerelltTillstand | 0 / 0 / 1 | BAS |  (spridd) |
| 1385–1385 | ref | infoBasRef | 0 / 0 / 1 | BAS-neutral |  (spridd) |
| 1528–1528 | ref | infoSparaPagarRef | 0 / 0 / 1 | BAS-neutral |  (spridd) |
| 1529–1529 | ref | infoSparaOmRef | 0 / 0 / 1 | BAS-neutral |  (spridd) |
| 1530–1530 | ref | saveInfoRef | 0 / 0 / 1 | BAS-neutral |  (spridd) |
| 1636–1636 | state | headerExpanded, setHeaderExpanded | 0 / 0 / 1 | BAS |  (spridd) |
| 1652–1652 | state | basvagSteg, setBasvagSteg | 0 / 0 / 1 | BAS-neutral |  (spridd) |
| 1653–1653 | state | basvagVal, setBasvagVal | 0 / 0 / 1 | BAS-neutral |  (spridd) |
| 1662–1662 | ref | redigeraGransRef | 0 / 0 / 1 | PLAN |  (spridd) |
| 1669–1669 | ref | hornNrRef | 0 / 0 / 1 | PLAN |  (spridd) |
| 1670–1670 | ref | hornAngraRef | 0 / 0 / 1 | PLAN |  (spridd) |
| 1671–1671 | state | hornAngraAntal, setHornAngraAntal | 0 / 0 / 1 | PLAN |  (spridd) |
| 1684–1684 | ref | senasteTryckRef | 0 / 0 / 1 | PLAN |  |
| 1708–1708 | ref | omradeRitningHandleRef | 0 / 0 / 1 | BAS-neutral |  |
| 1744–1744 | state | gallringExpanded, setGallringExpanded | 0 / 0 / 1 | BAS-neutral |  (spridd) |
| 1792–1792 | ref | gpsPausedRef | 0 / 0 / 1 | BAS |  (spridd) |
| 1814–1814 | state | gpsFixFarsk, setGpsFixFarskRaw | 0 / 0 / 1 | BAS |  (spridd) |
| 1816–1816 | ref | gpsFixFarskRef | 0 / 0 / 1 | BAS |  (spridd) |
| 1817–1817 | callback | setGpsFixFarsk | 0 / 0 / 1 | BAS |  (spridd) |
| 1825–1825 | state | serialGpsAktiv, setSerialGpsAktiv | 0 / 0 / 1 | MASKIN-med-planerarläsare |  |
| 1834–1834 | ref | gpsFordrojdRef | 0 / 0 / 1 | BAS |  (spridd) |
| 1835–1835 | callback | setGpsFordrojdMs | 0 / 0 / 1 | BAS |  (spridd) |
| 1862–1862 | hook | maskinSomParam, maskinSomBeslut | 0 / 0 / 1 | BAS |  |
| 1886–1886 | beraknat | idagISOStr | 0 / 0 / 1 | BAS |  (spridd) |
| 1893–1893 | state | startSekvensStart, setStartSekvensStart | 0 / 0 / 1 | BAS |  (spridd) |
| 1894–1894 | state | startSekvensNu, setStartSekvensNu | 0 / 0 / 1 | BAS |  (spridd) |
| 1895–1895 | state | startPosMs, setStartPosMs | 0 / 0 / 1 | BAS |  (spridd) |
| 1896–1896 | state | startKartaRedo, setStartKartaRedo | 0 / 0 / 1 | BAS |  (spridd) |
| 1897–1897 | state | startIngenKarta, setStartIngenKarta | 0 / 0 / 1 | BAS |  (spridd) |
| 1898–1898 | state | startFlygStart, setStartFlygStart | 0 / 0 / 1 | BAS |  (spridd) |
| 1899–1899 | state | startDold, setStartDold | 0 / 0 / 1 | BAS |  (spridd) |
| 1914–1914 | ref | startFixFarskSattRef | 0 / 0 / 1 | BAS |  (spridd) |
| 1915–1915 | ref | startOversiktSattRef | 0 / 0 / 1 | BAS |  (spridd) |
| 1916–1916 | ref | startFlygGjordRef | 0 / 0 / 1 | BAS |  (spridd) |
| 1920–1920 | ref | flygVantarSedanRef | 0 / 0 / 1 | BAS |  (spridd) |
| 1921–1921 | ref | startRadSenasteRef | 0 / 0 / 1 | BAS |  (spridd) |
| 1923–1923 | ref | startPosRef | 0 / 0 / 1 | BAS |  (spridd) |
| 1925–1925 | ref | startKameraAssertGjordRef | 0 / 0 / 1 | BAS |  (spridd) |
| 1950–1950 | ref | maskindatorObjektRef | 0 / 0 / 1 | BAS |  (spridd) |
| 1960–1960 | state | maskindatorBesked, setMaskindatorBesked | 0 / 0 / 1 | BAS |  (spridd) |
| 1961–1961 | ref | maskindatorBeskedMsRef | 0 / 0 / 1 | BAS |  (spridd) |
| 1963–1963 | callback | visaLangtBesked | 0 / 0 / 1 | BAS |  (spridd) |
| 1970–1970 | state | ingetObjektSparar, setIngetObjektSparar | 0 / 0 / 1 | BAS |  (spridd) |
| 1971–1971 | state | ingetObjektFel, setIngetObjektFel | 0 / 0 / 1 | BAS |  (spridd) |
| 1972–1972 | ref | ingetObjektFragatRef | 0 / 0 / 1 | BAS-neutral |  (spridd) |
| 1975–1975 | hook | korvyActive, setKorvyActive, korvyForceRoll, setKorvyForceRo | 0 / 0 / 1 | MASKIN-med-planerarläsare |  |
| 2201–2201 | ref | gpsStatusOkRef | 0 / 0 / 1 | BAS-neutral |  (spridd) |
| 2211–2211 | state | trackingPath, setTrackingPath | 0 / 0 / 1 | BAS |  (spridd) |
| 2216–2216 | state | gpsStartPos, setGpsStartPos | 0 / 0 / 1 | BAS |  (spridd) |
| 2217–2217 | ref | watchIdRef | 0 / 0 / 1 | MASKIN-med-planerarläsare |  |
| 2218–2218 | ref | gpsMapPositionRef | 0 / 0 / 1 | BAS |  (spridd) |
| 2219–2219 | ref | gpsPathRef | 0 / 0 / 1 | BAS |  (spridd) |
| 2221–2221 | ref | senasteGpsRef | 0 / 0 / 1 | BAS |  (spridd) |
| 2223–2223 | beraknat | farskGps | 0 / 0 / 1 | BAS |  (spridd) |
| 2224–2224 | ref | gpsHistoryRef | 0 / 0 / 1 | BAS |  (spridd) |
| 2225–2225 | ref | lastAcceptedGpsRef | 0 / 0 / 1 | BAS |  (spridd) |
| 2226–2226 | ref | lastConfirmedPosRef | 0 / 0 / 1 | BAS |  (spridd) |
| 2229–2229 | ref | activeGpsTrackIdRef | 0 / 0 / 1 | BAS |  (spridd) |
| 2233–2233 | ref | trackingPathRef | 0 / 0 / 1 | BAS |  (spridd) |
| 2234–2234 | ref | lastGpsTrackSaveCountRef | 0 / 0 / 1 | PLAN |  (spridd) |
| 2535–2535 | callback | forsokIgenRegister | 0 / 0 / 1 | BAS |  (spridd) |
| 2570–2570 | ref | maskinSomAktiveratRef | 0 / 0 / 1 | BAS-neutral |  (spridd) |
| 2571–2571 | beraknat | maskinSomTillatId | 0 / 0 / 1 | BAS-neutral |  (spridd) |
| 2586–2586 | beraknat | dotPadFrac | 0 / 0 / 1 | BAS |  (spridd) |
| 2668–2668 | state | klarAterBasvag, setKlarAterBasvag | 0 / 0 / 1 | BAS-neutral |  (spridd) |
| 2718–2718 | memo | klarLarmNycklar | 0 / 0 / 1 | MASKIN-med-planerarläsare |  |
| 2756–2756 | hook | riskLast | 0 / 0 / 1 | PLAN-med-maskinläsare |  |
| 2871–2871 | beraknat | objektListaVal | 0 / 0 / 1 | BAS |  |
| 2887–2887 | ref | korvyZoomRef | 0 / 0 / 1 | MASKIN-med-planerarläsare |  |
| 2890–2890 | hook | stor | 0 / 0 / 1 | MASKIN-med-planerarläsare |  (spridd) |
| 2894–2894 | hook | kartlageVal | 0 / 0 / 1 | MASKIN-med-planerarläsare |  (spridd) |
| 2895–2895 | beraknat | foraresKarta | 0 / 0 / 1 | BAS |  (spridd) |
| 2896–2896 | hook | miniZ | 0 / 0 / 1 | MASKIN-med-planerarläsare |  (spridd) |
| 2897–2897 | memo | korvyGrundzoomRef | 0 / 0 / 1 | BAS |  (spridd) |
| 2934–2934 | ref | hyttsparRowIdRef | 0 / 0 / 1 | BAS |  (spridd) |
| 2937–2937 | ref | hyttsparDirtyRef | 0 / 0 / 1 | BAS |  (spridd) |
| 2938–2938 | ref | hyttsparSaveTimerRef | 0 / 0 / 1 | BAS |  (spridd) |
| 2940–2940 | ref | hyttsparDatumRef | 0 / 0 / 1 | BAS |  (spridd) |
| 2942–2942 | ref | hyttsparCtxRef | 0 / 0 / 1 | MASKIN-med-planerarläsare |  |
| 2943–2943 | ref | hyttsparInitKlarRef | 0 / 0 / 1 | BAS |  (spridd) |
| 2944–2944 | ref | hyttsparSkaparRef | 0 / 0 / 1 | BAS |  (spridd) |
| 2945–2945 | ref | hyttsparSyncedRef | 0 / 0 / 1 | BAS |  (spridd) |
| 2947–2947 | beraknat | hyttsparRefs | 0 / 0 / 1 | MASKIN-med-planerarläsare |  |
| 2951–2951 | ref | andrasFeaturesRef | 0 / 0 / 1 | BAS |  (spridd) |
| 2956–2956 | ref | hyttRollRef | 0 / 0 / 1 | BAS |  (spridd) |
| 2959–2959 | hook | ritaKorvySpar, uppdateraHyttsparLager | 0 / 0 / 1 | MASKIN-med-planerarläsare |  |
| 2971–2971 | hook | sparaHyttspar, rullaTillNyDag, skapaHyttsparRadVidForstaPunk | 0 / 0 / 1 | MASKIN-med-planerarläsare |  |
| 3067–3067 | hook | andrasRoll, hamtaAndrasSpar | 0 / 0 / 1 | MASKIN-med-planerarläsare |  |
| 3080–3080 | ref | korvyKvittoTimerRef | 0 / 0 / 1 | BAS |  (spridd) |
| 3116–3116 | memo | traktRingar | 0 / 0 / 1 | BAS |  |
| 4421–4421 | state | tmaWeather, setTmaWeather | 0 / 0 / 1 | PLAN |  (spridd) |
| 4460–4460 | state | tractAnalysis, setTractAnalysis | 0 / 0 / 1 | PLAN |  (spridd) |
| 4461–4461 | ref | tractAnalysisCheckedRef | 0 / 0 / 1 | PLAN |  (spridd) |
| 4470–4470 | ref | objektVagdataRef | 0 / 0 / 1 | PLAN |  (spridd) |
| 4629–4629 | beraknat | runTractAnalysis | 0 / 0 / 1 | PLAN |  (spridd) |
| 4925–4925 | beraknat | markerTypes | 0 / 0 / 1 | MASKIN-med-planerarläsare |  |
| 4966–4966 | beraknat | GALLRING_SAKNAT | 0 / 0 / 1 | BAS-neutral |  (spridd) |
| 4967–4967 | beraknat | gallringFarg | 0 / 0 / 1 | BAS-neutral |  (spridd) |
| 4974–4974 | beraknat | GALLRING_KANT | 0 / 0 / 1 | BAS-neutral |  (spridd) |
| 4975–4975 | beraknat | gallringKantFarg | 0 / 0 / 1 | BAS-neutral |  (spridd) |
| 5114–5114 | memo | vagSpokeSymboler | 0 / 0 / 1 | BAS-neutral |  (spridd) |
| 5129–5129 | hook | useLinjeSynk | 0 / 0 / 1 | BLANDAD |  |
| 5131–5131 | hook | useBasvagNumrering | 0 / 0 / 1 | BAS |  |
| 5164–5164 | hook | useZonGransSynk | 0 / 0 / 1 | PLAN |  |
| 5189–5189 | hook | startFasNu, startKameraLasNu, startOverlayAktiv, startMaskin | 0 / 0 / 1 | MASKIN-med-planerarläsare |  |
| 5350–5350 | state | kommentarNycklarText, setKommentarNycklarText | 0 / 0 / 1 | BAS-neutral |  (spridd) |
| 5369–5369 | hook | usePilSynk | 0 / 0 / 1 | PLAN |  |
| 5373–5373 | state | tradForslagNej, setTradForslagNej | 0 / 0 / 1 | BAS-neutral |  (spridd) |
| 5379–5379 | ref | korUppPilarRef | 0 / 0 / 1 | BAS-neutral |  (spridd) |
| 5381–5381 | hook | useTradKorUppSynk | 0 / 0 / 1 | BLANDAD |  |
| 5513–5513 | beraknat | kartRoterar | 0 / 0 / 1 | BAS |  (spridd) |
| 5520–5520 | beraknat | kartlageEff | 0 / 0 / 1 | MASKIN-med-planerarläsare |  (spridd) |
| 5523–5523 | ref | kartBearingRef | 0 / 0 / 1 | BAS |  (spridd) |
| 5527–5527 | ref | deviceHeadingRef | 0 / 0 / 1 | BAS |  (spridd) |
| 5529–5529 | beraknat | liveKorvyHeading | 0 / 0 / 1 | MASKIN-med-planerarläsare |  (spridd) |
| 5570–5570 | state | testHarPos, setTestHarPos | 0 / 0 / 1 | BAS |  (spridd) |
| 5571–5571 | ref | testPosRef | 0 / 0 / 1 | BAS |  (spridd) |
| 5685–5685 | memo | oversiktUnderlagNu | 0 / 0 / 1 | BAS-neutral |  |
| 5686–5686 | beraknat | oversiktLast | 0 / 0 / 1 | BAS-neutral |  |
| 5691–5691 | state | oversiktSett, setOversiktSett | 0 / 0 / 1 | BAS-neutral |  (spridd) |
| 5692–5692 | ref | oversiktKolladRef | 0 / 0 / 1 | BAS-neutral |  (spridd) |
| 5694–5694 | ref | oversiktLastSigRef | 0 / 0 / 1 | BAS-neutral |  (spridd) |
| 7456–7456 | state | drawCursor, setDrawCursor | 0 / 0 / 1 | PLAN |  (spridd) |
| 7576–7576 | beraknat | skotarMaskinId | 0 / 0 / 1 | MASKIN-med-planerarläsare |  |
| 7797–7797 | hook | skotarVader | 0 / 0 / 1 | BAS |  (spridd) |
| 7928–7928 | state | testStallVidAvlagg, setTestStallVidAvlagg | 0 / 0 / 1 | BAS |  (spridd) |
| 8019–8019 | beraknat | ritaLinjeTyper | 0 / 0 / 1 | BAS-neutral |  (spridd) |
| 8039–8039 | beraknat | nRit | 0 / 0 / 1 | PLAN |  (spridd) |
| 8040–8040 | beraknat | ritFramsteg | 0 / 0 / 1 | PLAN |  (spridd) |

## Stannar i kärnan

- **Körs i båda grupperna** (682 enheter, 4762 rader).
- **Ingen körning bevisar något** (446 enheter, 4017 rader): allt som golden inte kör — riktig GPS, Picture-in-Picture, kort som bara visas ibland, ritlägen som inte provats — räknas som gemensamt.

Hela listan finns i tabellfilen (`--tsv`).

| typ | PLANERING | MASKIN | KARNA-bada | KARNA-ej-bevisat | OKLART-planering | OKLART-maskin |
|---|---:|---:|---:|---:|---:|---:|
| anrop | 0 | 0 | 0 | 1 | 0 | 0 |
| state | 1 | 11 | 223 | 33 | 9 | 54 |
| effekt | 2 | 8 | 83 | 64 | 3 | 15 |
| hook | 0 | 11 | 46 | 3 | 9 | 16 |
| ref | 2 | 12 | 119 | 23 | 4 | 54 |
| beraknat | 4 | 10 | 135 | 51 | 22 | 58 |
| callback | 0 | 9 | 10 | 12 | 3 | 17 |
| annat | 0 | 0 | 5 | 23 | 1 | 2 |
| memo | 0 | 2 | 24 | 2 | 5 | 7 |
| jsx | 7 | 9 | 37 | 234 | 7 | 5 |

## Körning × statisk klass

Raderna är körningsbevis (P/M/K/N = planering/maskin/båda/inget), kolumnerna klassa.mjs (P/M/K/blandad).

| bevis | P | M | K | blandad |
|---|---:|---:|---:|---:|
| P | 16 | 24 | 31 | 8 |
| M | 43 | 72 | 152 | 33 |
| K | 143 | 125 | 370 | 44 |
| N | 52 | 55 | 329 | 10 |

## Importer som bara en sida behöver (bundlekandidater)

Bara PlaneringsVy-enheter använder (3):

- `../../components/planering/KlarMedTrakten`
- `../../components/planering/LinjeRedList`
- `@/lib/brandriskVy`

Bara MaskinVy-enheter använder (16):

- `../../components/maskin/HuggareIKorvyn`
- `../../components/planering/skotar/VaderMorgon`
- `../../lib/grind`
- `../../lib/hooks/useKorordningKarta`
- `../../lib/hooks/useKorvyKamera`
- `../../lib/hooks/useKorvyLarmKarta`
- `../../lib/hooks/useVaderHytt`
- `../../lib/korvyKlar`
- `../../lib/linjeTryck`
- `../../lib/maskinPositionDb`
- `../../lib/objektAvstamning`
- `../../lib/objektKandidater`
- `../../lib/telefonGps`
- `@/lib/gpsTakt`
- `@/lib/hooks/useAvverkadAreal`
- `@/lib/hooks/useGpsSaknasLang`

