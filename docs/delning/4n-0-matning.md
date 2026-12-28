# Steg 4N-0 — mätning före delningen i PlaneringsVy och MaskinVy

Bara mätning och beslut. Ingen appkod är ändrad. Underlaget för 4N-1…4N-3.
Allt här är mätt mot `origin/main` 1bf290c7 (efter 4M, #1421).

## Beslut (Martin 2026-12-28)

**Två lägen, inte tre.**

| Adress / läge | Vad som monteras | Vem |
|---|---|---|
| `/planering` | **PlaneringsVy** — kartan med planerarens alla verktyg. Ingen körvy. | Alla på telefon och dator utan vald maskin: planerare, och förare på telefon (förare får PlaneringsVy med samma verktyg som planeraren) |
| `/maskin` | **MaskinVy** — körvyn (larm, lass, minikarta, startsekvens, maskinlåda) | Bara enhet med vald maskin (`enhet_maskin_id`) och admin i testläge `/maskin?som=<maskin_id>` |

- Enhet med vald maskin som öppnar `/planering` skickas till `/maskin` (som idag, `lib/maskinAdress.ts`).
- `/maskin` utan vald maskin och utan `?som=` skickas till `/planering` (som idag).
- `?som=` omdirigeras aldrig.
- **Körvyn finns bara i MaskinVy.** Möjligheten att starta körvyn från `/planering` utan vald maskin tas bort — det är en beteendeändring och görs i en egen liten PR (4N-0b) efter att den här är rapporterad.
- Första uppsättningen av en maskindator (serial-GPS utan vald maskin → "Vilken maskin är det här?") är idag en omställning på plats i `/planering` och blir en navigering till `/maskin` efter delningen. Det är en av riskerna i 4N-2/4N-3 och ska ha eget golden-scenario ("uppstart").

## 1. Startar något körvyn från `/planering` utan vald maskin idag?

**Kod:** ja, två vägar finns.

1. **ⓘ-kortets "Körvy"-knapp** (`components/planering/PlaneringObjektInfo.tsx`, `onKnapp` id `korvy` → `setKorvyForceRoll(null); setKorvyActive(true)`). Knapparna kommer från `kortKnappar` (`lib/objektKort.ts`): roll `planerare` → inga knappar, annars "Körvy" så länge körvyn inte redan är igång. `kortRoll` är `forare` när `isForare || (maskinlage && !isAdminRiktig)`. En medarbetare med roll förare på `/planering` utan vald maskin kan alltså starta körvyn härifrån.
2. **`pendingRestore` efter autouppdatering** (page ~3202): återställer `korvyActive` ur sessionStorage. Kan bara ha satts om körvyn startats tidigare i samma webbläsare.

Övriga `oppnaKorvyPa`-anrop (maskindatorstart, maskindatorkort, "inget objekt", `valjObjektIMaskin`) kräver `enhetMaskinId`/maskinlage och är därför redan maskin-vägar. "Starta körning" (`handleStartKorningForObjekt`) sätter bara `objekt.status = 'pagaende'`, startar inte körvyn.

**Produktion (bara SELECT, 30 dagar före 2026-12-28):**

- `fart_logg` på `/planering` med `maskin_id` null: 9 419 rader från 3 enheter. **Noll** rader med körvys-signaturer (`rpc:hyttspar_append`, `larm:*`, `gps:*`, `minikarta:*`, `rpc:skotar_lass_spara`).
- Alla sådana rader på `/planering` hade en maskin och upphör 2026-12-08, dagen före `/maskin`-delningen. På `/maskin` finns de därefter (`/maskin` utan maskin = admin i testläge, larm- och minikartrader till 12-23).
- `hyttspar` med `maskin_id` null: 1 rad de senaste 60 dagarna (2026-11-04, skotare, 4 punkter); övriga 26 sep–7 okt. Inga sedan dess.
- Roller i `medarbetare`: admin 2, förare 5 (alla aktiva), maskin 1 (inaktiv).

**Slutsats:** ingen använder vägen i drift. Förbehåll: `fart_logg` är inte komplett telemetri; frånvaron av larm- och GPS-rader är stark men inte absolut. Att ta bort vägen ändrar därför inget som förarna gör i dag, men det är ändå ett beteendebyte och görs separat (4N-0b: ta bort Körvy-knappen utanför maskinläge, begränsa `pendingRestore` till maskinläge/`maskinSom`).

## 2. Statisk klassning av `PlannerPage`

`scripts/delning/klassa.mjs` går igenom varje toppnivåsats i `PlannerPage` (state, ref, effekt, callback, memo, hook, beräknat, JSX-block ≤ 120 rader) och klassar den efter vilka moduler den importerar (`monster.mjs`: moduler som bara maskinen resp. bara planeraren använder) och efter vilka enheter som läser den. Heuristik — en lista att arbeta efter, inte ett facit.

| Klass | Enheter | Kodrader | Betydelse |
|---|---:|---:|---|
| BAS | 628 | 3 084 | Delas av båda: kartan, lagren, markeringarna, GPS-källan |
| BAS-neutral | 291 | 1 236 | Egen klass tills läsarna avgör — följer sina läsare |
| MASKIN | 281 | 3 048 | Bara körvyn/maskinen |
| PLAN | 263 | 3 638 | Bara planeraren |
| MASKIN-med-planerarläsare | 40 | 253 | Maskinkod som också läses av planeringskod — måste lyftas till bas eller kopplas |
| PLAN-med-maskinläsare | 23 | 72 | Tvärtom |
| BLANDAD | 30 | 1 363 | Gör både och — måste delas upp för hand |

(Summa 12 694 av ~14 400 rader i `PlannerPage`; resten är tomrad/kommentar/import.)

JSX-delen (rader från ~8 980): BAS 1 587, MASKIN 1 273, PLAN 1 806, BLANDAD 778. Logik: BAS 1 497, BAS-neutral 1 236, MASKIN 1 775, PLAN 1 832, BLANDAD 585.

Antal per slag (BAS / BAS-neutral / MASKIN / PLAN / MASKIN-m.planerarläsare / PLAN-m.maskinläsare / BLANDAD): state 153/96/39/58/2/1/0 · ref 75/73/35/32/4/0/0 · effekt 76/0/47/53/0/0/6 · callback 11/22/12/4/3/0/3 · memo 7/12/9/6/3/5/0 · hook 17/5/40/6/12/5/1 · beräknat 68/83/51/56/16/12/2 · jsx 205/0/38/42/0/0/16.

**Läsning av tabellen:** drygt en fjärdedel av koden är ren bas, och MASKIN och PLAN är ungefär lika stora (3 000–3 600 rader var) — delningen är alltså verklig, inte en omflyttning av en liten svans. De 63 enheterna "med läsare" och de 30 BLANDADE är det som avgör ordningen i 4N-1…3: de måste antingen lyftas ut i basen eller delas innan något kan flyttas.

Kör själv: `node scripts/delning/klassa.mjs --lista` (lista per klass) eller `--json fil.json`.

BLANDADE att avgöra (rad i origin/main 1bf290c7): `handleMapReady` (1081–1094), effekter 1463–1530, 1824–1829, 2384–2418, 2924–2945, 5972–5996, 7933, `handleAvslutaObjekt`, `startaJobbFranKort`, `startGpsTracking` (7056–7250), `toggleTracking` (7428–7538), `useLinjeSynk` (5382) och 16 JSX-block (t.ex. 9267–9468, 13235–13346).

## 3. Bundle-baslinje (`next build`, exit 0)

| | `/maskin` | `/planering` |
|---|---:|---:|
| Route egen storlek | 916 B | 286 B |
| First Load JS | 882 kB | 882 kB |
| Chunkar | 44 | 44 |
| Rå JS i chunkarna | ≈ 3 068 kB | ≈ 3 067 kB |

Delat: 88,6 kB. Båda rutterna drar in samma 44 chunkar — den stora (`4178-…js`, 1,41 MB rå) är gemensam.

Planeringsmoduler som finns i `/maskin`-chunkarna: **19 av 31 mätbara** (5 går inte att mäta): gpsSparYta, YtaSparLista, ObjektValjare, brandrisk-panel, brandriskVy, AvvikelseFlode, panel-error-boundary, volym-panel, g15Forslag, klarTrakt, riskbedomning, useRiskLast, justeradGrans (+Synk), useLinjeRedigering, LinjeRedList, KorordningPanel, startaJobb, SnitselPanel. Maskinmoduler i `/planering`-chunkarna: 24 av 57 mätbara (29 ej mätbara).

**Mål efter 4N-3:** `/maskin` ska inte längre innehålla de 19 planeringsmodulerna, och `/maskin` ska väsentligt understiga 882 kB. Det är första PR:en där bundlen kan krympa — 4N-1 och 4N-2 flyttar bara kod inom samma sida. Mät om med `node scripts/delning/bundle.mjs` efter `next build`.

Mätmetod: `bundle.mjs` läser `.next/app-build-manifest.json`, summerar chunkarna per rutt och söker ≥ 16 tecken långa unika källsträngar per modul i chunktexten (SWC skriver å/ä/ö som `\uXXXX`, det avkodas först). Mätosäkerhet: en modul utan unik sträng räknas som "ej mätbar", inte som frånvarande.

## 4. Anropsbaslinje (mock-Supabase, 20 s efter stillastående karta, mus)

Beviset mot dubbelladdning: samma antal läsningar per tabell FÖRE och EFTER varje 4N-PR, och maskinen får inte läsa mindre än planeraren av det de delar.

| Läge | Läsningar | Tabeller/rpc |
|---|---:|---:|
| planering | 62 | 38 |
| maskin (`?som=A130743`) | 135 | 55 |
| skordare (`?som=PONS20SDJAA270231`) | 121 | 46 |

Alla tabeller planeringen läser läser maskinen också. Maskinen läser dessutom `detalj_stam`, `dim_objekt`, `dim_tradslag`, `egenkontroll_vida_svar`, `fakt_lass`, `fakt_lass_sortiment`, `fakt_sortiment`, `kommentar_sett_forare`, `objekt_besok`, `objekt_traktgrans`, `skotar_lass`, `skotar_lass_sortiment`, `skotar_trakt_avslut`, `skotare_objekt_manuell`, `vy_sortiment_klass`, `vy_uppf_lass_per_objekt`, `vy_uppf_prod_per_objekt`.

Flest upprepningar: maskin — `objekt` 15, `fakt_tid` 12, `dim_maskin` 9, `hyttspar` 9, `medarbetare` 6; planering — `objekt` 7, `fakt_tid` 6, `dim_maskin` 4, `medarbetare` 4, `objekt_geometri` 3. De är redan dubbelläsningar i dag — de ska inte *växa* i 4N, och en 4N-PR som minskar dem ska säga det.

**Körningsbrus (tre körningar):** planering 62 / 62 / 62 läsningar (mus, mus, touch) — identiskt. maskin 135 / 134 / 131 och skordare 121 / 120: skillnaden är en läsning av `planering_markeringar` (3 mot 2), i touch dessutom `fakt_tid` 12 mot 10 och `rpc/maskin_senaste_position` 2 mot 1. Enhetsläget (`enhetsk`, GPS) 131 läsningar / 47 tabeller. **Bruset är alltså ±1–3 läsningar i maskinlägena och noll i planeringen** — en skillnad i 4N-PR:arna räknas först när den är större än så eller gäller en tabell som inte brusar. Planering mus mot touch är identisk.

Kör: `scripts/golden/server.sh start`, sedan `node scripts/delning/journal.mjs --lagen planering,maskin,skordare --inmatning mus --ut fil.json`; jämför två körningar med `--jamfor a.json b.json` (felkod 1 vid skillnad).

## 5. Reviderad plan

| PR | Innehåll | Bevis |
|---|---|---|
| 4N-0 (den här) | Mätning och beslut | — |
| 4N-0b | Ta bort möjligheten att starta körvyn från `/planering` utan vald maskin (ⓘ Körvy-knappen utanför maskinläge, `pendingRestore` begränsad). Beteendeändring, egen PR. | Enhetstest, golden planering mus+touch |
| 4N-1 | `useKartBas`: samlar bas-hooks som 4F lämnade lösa; flytta BAS-state ihop; 2–3 PR:ar per område | Hook-ordning identisk, golden alla sex lägen, journalen |
| 4N-2 | `MaskinVy` (`components/maskin/MaskinVy.tsx`) — MASKIN-klassen | Golden maskin/skordare + enhetsk/enhetsko, nytt scenario "uppstart" |
| 4N-3 | `PlaneringsVy` + routing (`page.tsx` ≤ 600 rader som skal; `/maskin` slutar importera planeringsmoduler) | Bundle före/efter, paritetsprov bas, journalen |
| 4N-4 | Städning och bundlemätning efter | — |

Riskerna och hur de upptäcks före släpp: effekt- och hook-ordning (anropslista mot origin/main, token för token); startsekvensens timing (STARTBARA ≥ 10 starter per variant); att maskinläget idag kan slå om under körning och efter delningen blir en navigering (redirect-loopar i `SidaVakt`, "uppstart"-scenariot); något tappas eller laddas dubbelt (journalen); sådant headless inte når — minikartans Picture-in-Picture, Eltima/serial-GPS, hytt-notiser, Windows-touch — som Martin provar i H8-previewn; vakter som blir grönt av att inte hitta något (en gemensam hjälpare som läser alla nya filer och kräver minst en träff); efter släpp: `fart_logg` (`minikarta:minut`, `gps:*`, `larm:*`).

## Frågor som Martin behöver avgöra innan 4N-0b

1. **"Samma verktyg som planeraren" för förare på telefon:** betyder det också planerarens ⓘ-kort (`kortRoll` planerare: Klar med trakten, redigering) eller bara kartverktygen? Idag får roll förare ett smalare kort.
2. **Förarlistan och "Starta körning"** (`visaForarlista`, `handleStartKorningForObjekt`) i `/planering`: ska de finnas kvar för förare på telefon?
3. **Första uppsättningen av en maskindator** blir en navigering till `/maskin` i stället för en omställning på plats — OK?

## Köra om

```
git checkout origin/main
node scripts/delning/klassa.mjs --json /tmp/klass.json
<dummyvärden för Supabase-variablerna> npx next build && node scripts/delning/bundle.mjs
scripts/golden/server.sh start
node scripts/delning/journal.mjs --lagen planering,maskin,skordare --inmatning mus --ut /tmp/journal.json
scripts/golden/server.sh stop
```
