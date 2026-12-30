# Golden-riggen (ABAB mot riktig webbläsare)

Bevisar att en ändring som ska vara "bara flytt" (uppdelningen av `app/planering/page.tsx`) inte ändrar något som syns eller sparas.
Riggen kör den RIKTIGA appen (`next dev`) i en riktig Chromium mot en **mock-Supabase** med Brokamåla-data, tar ögonblicksbilder av kartans
och sidans tillstånd efter varje steg, och jämför **FÖRE** (en git-ref, normalt `origin/main`) mot **EFTER** (arbetsträdet).

**Inte i CI.** Den tar timmar, kräver Chromium och startar en dev-server. Den körs för hand före varje PR i uppdelningen.
Inga resultat, bilder eller loggar läggs i repot — bara koden och fixturerna den läser. Utdata hamnar i `/tmp/golden-ut/` (eller `$GOLDEN_UT`).

## Vad som ingår

| Fil | Gör |
|---|---|
| `mock-supabase.mjs` | Låtsas vara Supabase (PostgREST, Auth, Storage). Svarar ur `fixtures/`, loggar alla skrivningar (sparar inget). Inga beroenden. |
| `fixtures/` | Rader ur prod (bara SELECT) för Brokamåla 1:5 V-H -26, avidentifierade. Skapas av `bygg-fixturer.mjs` (utom `objekt.json`, handtrimmad). |
| `fixtures-kalla/hyttspar.txt` | Hyttspår nedsamplade ur prod (var 14:e punkt), indata till `bygg-fixturer.mjs`. |
| `rigg.mjs` | Startar Chromium, loggar in, hittar kartan, tar `bild()`, tryckhjälpare som fungerar likadant med mus och finger. |
| `scenarier.mjs` | Scenarierna (start, plus, symboltryck, info, panorera, position, mat = Rita/Mät i körvyn). Scenariot `uppstart` (läge `valjmaskin`) väljer maskin i frågan. Scenariot `mat` öppnar via Rita & mät-arket och tål inte telefon i planeringsvyn (arket når inte alltid mätläget där). `placera` (steg 4K-1) sätter en Varning via + › Alla, trycker på symbolen (kortet), tar bort den och ångrar, tar bort igen och låter Ångra-raden gå ut; **Ta bort och Ångra trycks inne i sidan** (en rigg-anrop tar flera sekunder på en långsam körare, raden lever 5 s). `plusmeny` (steg 4L) öppnar + › Lager (byter bakgrund, tänder och släcker ett överlägg) och Rita & mät › Nytt område och Körordning; `kort` (steg 4K-2) öppnar trakt-kortet (Vidas hänsynsyta, avlägg, RAÄ-punkt) och markeringsmenyn (egen symbol, linje, zon) genom tryck på kartan; `kortlista` öppnar kortet ur Hela trakten (maskinlägena) och Om trakten (planeringsvyn). Ett scenario som inte tar något steg på `GOLDEN_STEG_MAX_MS` (standard 8 min × tidsfaktorn) ger ett namngivet steg `<scenario>/FEL: tidsgräns …` och webbläsaren startas om (egenkontroll: scenariot `hang`). Tunga scenarier delas på flera Actions-körningar med `scen` i `kor.json`. `korvystart` (steg 4N-0b) mäter att körvyn inte kan startas från /planering utan vald maskin: ⓘ-kortets Körvy-knapp, "Starta körning"-pillen och återgången efter auto-omladdning (sessionStorage `planering_autoreload`); mocken kan köras som förare med `MOCK_ROLL=forare` och med planerad trakt via `MOCK_OBJEKT_STATUS=planerad` (sätts när `server.sh start` körs). Minikartan går inte att nå här (inget riktigt Picture-in-Picture i headless Chromium). Nya PR:er lägger sina scenarier här. |
| `golden.mjs` | Kör scenarier i ETT läge med EN inmatning → en JSON-fil. |
| `abab.sh` | Kör FÖRE och EFTER omväxlande i samma dev-server över alla lägen och inmatningar, och jämför. **Återupptagbar** (se nedan). |
| `jamfor.mjs` | Jämför JSON-filerna cell för cell (se nedan). |
| `server.sh` | `start`/`stop`/`status` för mock-Supabase (54399) och `next dev` (3123). |

## Lägena

De **sex** som CLAUDE.md kräver av varje PR i uppdelningen = tre lägen × två inmatningar: `planering`, `maskin` (testläget
`/maskin?som=A130743`, Elefant 26, skotare) och `skordare` (`/maskin?som=PONS20SDJAA270231`, Giant, skördaren som är tilldelad trakten), var och en med **mus** (1280×800) och **touch**
(390×844, riktigt finger via Playwright/CDP). Touch ska alltid vara med.

Därtill två lägen med **riktig `navigator.geolocation`** (riggen ställer positionen med `setGeolocation`), som behövs när en ändring rör GPS-flödet
(testlägena spärrar GPS-fixar): `enhetsk` och `enhetsko` (enhetens maskin satt till Giant resp. A130743 i `localStorage`), också med mus och touch.
Ett sjätte läge, `valjmaskin` (`/planering?valjmaskin=1`, enhet UTAN vald maskin), visar frågan "Vilken maskin är det här?" och körs bara med scenariot `uppstart` (val av maskin → enhetens maskin sparas). `abab.sh` kör de fem första lägena × två inmatningar som standard; välj färre med `--lagen` (valjmaskin måste anges uttryckligen).

## Köra

```bash
npm ci                                   # en gång
scripts/golden/server.sh start           # mock-Supabase + next dev (dev-servern kompilerar sidorna första gången, ~1 min)

# Hela ABAB mot main (FÖRE = origin/main, EFTER = ditt arbetsträd), två par, alla lägen, mus och touch:
scripts/golden/abab.sh --fore origin/main --par 2

# Smalare:
scripts/golden/abab.sh --lagen "planering enhetsk" --inmatningar touch --scen start,symboltryck --par 1

# En enda körning (utan FÖRE/EFTER), t.ex. för att utveckla ett scenario:
node scripts/golden/golden.mjs --lage maskin --inmatning touch --scen start,plus --ut /tmp/g/x.json
```

* **FÖRE körs ur en EGEN git worktree** (`<ut>/fore-worktree`, hela trädet på FÖRE-committen, `node_modules` länkad) med en egen `next dev` på port 3124;
  EFTER är arbetsträdet på port 3123 och **ändras aldrig** — inget byts, inget behöver återställas, och en dödad körning eller en avslutad session lämnar
  ingen ocommittad ändring efter sig (förut byttes `app/planering/page.tsx` i arbetsträdet). `--byt` används inte längre. Worktreen och FÖRE-servern tas bort
  när körningen slutar (`GOLDEN_BEHALL_FORE_TRAD=1` behåller trädet, `GOLDEN_FORE_PORT` byter port). Det går alltså att redigera i arbetsträdet medan en körning
  pågår — men kör fortfarande inget annat tungt (två dev-servrar och en webbläsare använder minne och processor, ca 4 GB per server).
* Tid: ca 1,5–3 minuter per läge × inmatning × variant. Alla 10 kombinationer × 4 körningar (2 par) ≈ 1,5–2 timmar.
* `server.sh stop` när du är klar.

### Återupptagbar körning (om maskinen startas om mitt i)

En full körning tar flera timmar. Dör maskinen eller containern mitt i är det inte rimligt att börja om från noll, så `abab.sh` sparar och hoppar över
**hela par** — ingenting mindre:

* **Ett par** = FÖRE och EFTER för samma läge × inmatning × par-nummer, körda efter varandra mot *samma* två dev-servrar. Det är den minsta enhet som sparas
  (`par/<par>-<läge>-<inmatning>/{fore,efter}.json` + `session.txt`). Mappen skapas med en atomisk `mv` först när båda halvorna är klara och dev-servern är
  samma process hela vägen; annars kastas paret och körs om (högst tre omgångar).
* **Dör körningen mitt i ett par** ligger halvparet kvar i `.halv/`. Det *kastas* vid nästa start (loggas i `kastade.log`) och paret körs om från början.
  Ett halvt par används aldrig.
* **Starta om med exakt samma kommando och samma `--ut`** — färdiga par hoppas över ("klart sedan tidigare"). FÖRE-worktreen återanvänds om den står på rätt commit
  (annars skapas den om); EFTER är alltid arbetsträdet som det är just nu — **ändras EFTER-koden mellan en omstart måste du börja om med ny `--ut`**.
* **Varje start skriver en rad i `starter.log`** med sessions-id. Slutraden i `KORNING.txt` och på skärmen säger hur många omstarter körningen fick och hur
  många gånger halva par kastades — skriv det i PR-kommentaren.
* **`jamfor.mjs` jämför bara FÖRE mot EFTER inom samma par, aldrig över en omstart.** Brus (FÖRE som skiljer sig från FÖRE) bedöms bara mot de FÖRE-körningar som
  körts i samma session som paret. Ett par som ligger ensamt i sin session har alltså ingen brusreferens: där räknas varje skillnad mot paret som SKILLNAD.
  Det gör en omstartad körning strängare, inte slappare — men det betyder också att fler enstaka SKILLNADER måste köras om (större `--par`).
* **Kör aldrig om ett läge i en ny session och blanda in det i en gammal mapp** utan att det syns: sessionerna står i varje läges rad i `JAMFOR.txt`.

## Så läser du resultatet (`JAMFOR.txt`)

Varje steg delas i *celler*: kartans läge, varje lager (filter, layout, paint, zoomgränser), lagerordningen, varje GeoJSON-källa (antal + hash),
sidans knappar och testid:n med läge och storlek (avrundat till 4 px), adress, localStorage-nycklar, brödtexten, och **vad som skrevs till databasen**
(mockens journal). Tider, uuid:n och epoch-värden i skrivningarna maskeras (`<tid>`, `<uuid>`, `<ms>`) — det är sådant som aldrig är lika mellan två körningar.

* **brus** = cellen skiljer mellan FÖRE-körningarna *i samma session* (samma kod två gånger). Så mycket varierar resultatet av sig självt.
* **SKILLNAD** = EFTER skiljer sig från FÖRE *i samma par* och värdet finns inte bland FÖRE i samma session. Det är ändringen. Utgångskod 1.
* Inga SKILLNADER betyder att varje EFTER-värde är lika med FÖRE i sitt par eller finns bland FÖRE-värdena i samma session — inte att brus-cellerna är bevisat lika. Brus-cellerna listas, så att man ser
  vad riggen inte kan avgöra. Ett brus som återkommer i varje PR är en rigg-fråga: normalisera det i `jamfor.mjs` med en kommentar om varför.

## Hur kartan hittas (utan att ändra appen)

Appen exponerar ingen kartinstans. Riggen installerar `window.__gm()` före sidans kod: den går uppåt i React-trädet från `.maplibregl-map` och letar
efter en hook vars värde är en MapLibre-karta. Sidan byter karta när den går från planeringen till körvyn, så funktionen letar upp den som lever *just nu*.
Det kräver `next dev` (produktionsbygget minifierar inte bort fiber-nycklarna, men har inte provats).

## Klockan och nätet

* Klockan startar 2026-12-17 07:30 svensk tid och går som vanligt (`clock.install`), så "idag", hyttspårsdag och ålder blir lika varje körning.
* All trafik utanför localhost avbryts (inget nät behövs). `/api/forarkarta` och `/api/wms-proxy` svarar direkt med en transparent PNG.
* Realtime (websocket) finns inte i mocken; klienten försöker och misslyckas lika varje gång.

## Fixturerna

Hämtade ur prod 2026-12-21 (bara SELECT) eller från de befintliga `lib/__fixtures__/brokamala_*.json`. Inga personuppgifter: markägare, inköpare och användare är
påhittade ("Golden …"). `objekt.json` är trimmad och satt till `pagaende`/`skordas`. Ändras indata: kör `node scripts/golden/bygg-fixturer.mjs` (samma indata → samma utdata).
`GET /__okanda` på mocken listar tabeller och rpc som appen frågat efter utan fixtur (svaret blir då `[]`).

## Lägga till ett scenario

I `scenarier.mjs`: en `async (h, steg) => { … await steg('namn'); }` i `SCENARIER` och en rad i `ORDNING`. Regler:
1. Beror inte på ett annat scenario. Lämnar inget öppet (stäng med appens egna knappar, `stangAllt(h)`).
2. Väntar på ett *villkor* (`R.finns`, `R.lugn`, `startFardig`), inte på "tills det borde vara klart".
3. Hittar det inte sin knapp: låt felet kastas — golden.mjs loggar `FEL` som ett steg, och samma fel FÖRE och EFTER räknas som lika.
4. Mus och touch går samma väg (`R.tryckXY`, `R.tryckSel`, `R.tryckPaKarta`, `R.dra`, `R.hall`).

## Stabilitet och scenariofel (2026-12-22)

* **Före varje bild** väntar `rigg.mjs` `stabil()`: inga ändliga CSS-animationer och samma lägen på sidans element i två avläsningar 400 ms isär (hårt krav), och kartan still med tyst stil (mjukt krav, högst 12 s — körvyn
  håller ibland kartan i lätt rörelse). Blir det inte stabilt märks bilden `ostabil` och räknas som **riggfel**, aldrig som SKILLNAD.
* **Tidsfaktor:** `GOLDEN_TIDSFAKTOR` skalar alla väntetider (standard 1; 4 när `CI` är satt, dvs. i Actions). Lokalt tar en körning av ett läge ~9 min, i Actions ~50 min — ett steg som faller på en tidsgräns där är riggens fel.
* **Ett omförsök per scenario** (`golden.mjs`): faller ett scenario görs det om en gång; stegen från det misslyckade försöket kastas. Faller det igen skrivs `<scenario>/FEL` med läget i sidan (`diag`: finns kartan,
  antal navigeringar, krasch, konsolfel). `omforsok` i körningens JSON visar vilka scenarier som behövde ett andra försök.
* **JAMFOR.txt** delar scenariofel i **riggfel** (föll i BÅDA varianterna i paret, eller bilden blev aldrig stilla — jämförs inte) och **ensidiga** (föll bara i ena varianten — kan vara en riktig skillnad, räknas som underkänt).
  Godkänt = 0 SKILLNAD, 0 ensidiga, 0 riggfel (exit 0), annars exit 1. `abab.sh` skriver en delresultat-`JAMFOR.txt` efter varje klart par, så en avbruten körning (tidsgräns) ändå lämnar ett resultat.
* Redigera aldrig `abab.sh` medan den kör (bash läser skriptet under körning).
* Känd, normaliserad skillnad: lagren `huggare-*` flyttas av appen till toppen och läggs tillbaka först vid nästa styledata; deras plats i lagerordningen jämförs inte.

## Kända brusställen (2026-12-23) — räknas inte som skillnad

Mätt i Actions med FÖRE = EFTER-kod (prov5–prov10, riggen på `cefd0e8e`): alla tio lägen×inmatningar utom två av GPS-körningarna blev godkända (se PR-kommentaren). Kvarvarande, kända och **riggens timing, aldrig appkod**:

* **enhetsk (mus):** hela körningen, skrivningar: `POST kommentar_sett_forare` finns i ena varianten men inte i den andra. Appen skriver "sett" för Vidas direktiv när kortet/överblicken hunnit läsas klart — när det sker beror på hur snabbt data lästs (långsam körare). Samma typ föll tidigare i enhetsko-touch.
* **enhetsk (touch):** steget `info/info-oppen`, DOM: kommentarsektionen i ⓘ-kortet (`kartkort-kommentar-*`) ligger 16 px högre eller lägre — en rad ovanför (larmplatsens avstånd, "fågelväg", visas bara medan positionen är färsk, ≤ 2 min) finns i ena varianten och inte i andra. `friskPosition` minskar men tar inte bort det på en långsam körare.
* enhetsk/enhetsko ger också enstaka **brus** i `start/start` och `info/info-oppen` (skiljer redan mellan två FÖRE-körningar).

**Regel för resten av steg 4:** en SKILLNAD räknas som riktig först om den syns i **båda** paren (och inte är ett av stegen ovan). En SKILLNAD i bara ett par, eller i ett steg som står här, är brus. Kör golden bara i de lägen en flytt rör.

## Begränsningar (ärligt)

* Programvaru-GL (SwiftShader): kartbilder ritas på hundratals ms. Siffror om prestanda (renderingar, långa tasks) är bara jämförbara FÖRE mot EFTER, aldrig mot en riktig dator.
* Ingen riktig GPS, ingen Web Serial, inget Picture-in-Picture-fönster (minikartan kan bara provas på en riktig dator), ingen riktig iPhone.
* Mocken sparar inte skrivningar: ett scenario som skriver och sedan läser tillbaka ser aldrig sin egen skrivning.
* Laddningsrace i appen (markeringar, högar, kommentarer läses asynkront) ger *brus* i första steget; jämförelsen räknar med det via de två FÖRE-körningarna.

## Läsa JAMFOR.txt

- **brus** = cellen skiljer redan mellan FÖRE-körningar i samma session. **SKILLNAD** = EFTER skiljer sig från FÖRE i samma par och värdet finns inte bland FÖRE i samma session (felkod 1). Jämförelsen går aldrig över en omstart.
- Appen har bistabila race (se "Fel hittade vid flytt" i CLAUDE.md). Med två körningar per variant kan båda FÖRE hamna i ett utfall och båda EFTER i det andra. **En enstaka SKILLNAD är en anledning att köra om det läget med större `--par`, inte ett bevis.**
- Normaliseringar i `jamfor.mjs` får bara läggas till med en kommentar om varför samma kod ger två utfall.
- Kör inget annat tungt medan `abab.sh` kör. Ändrar du koden i arbetsträdet mitt i är det EFTER som ändras — vänta tills körningen är klar.

### Actions: tidsgräns, stegloggning och diagnos per körning (`kor.json`)

`steg_max_s` sätter tidsgränsen per steg (absolut, inte multiplicerad med tidsfaktorn), `logg: true` skriver varje delsteg med klockslag och `[läge/inmatning]` i jobbloggen (annars syns bara sista raden per `golden.mjs`-anrop, så det går inte att se vilket steg som drar ut på tiden), `diag: true` slår på `GOLDEN_DIAG` (commits, CPU per process, JS-stack vid tidsgräns). Planering `kort` tog ca 4 min per variant lokalt men hängde i Actions utan att man kunde se var.

`kort` och `kortlista` stänger kort med `stangAlltSnabb` (EN sidanrop, väntan med sidans egna timers) i stället för `stangAllt` (ca 30 anrop). När programvaru-GL ritar en bildruta på 5–12 s väntar varje anrop på en bildruta, och en stängning tog över 200 s: planering-`kort` hann då bara ett steg före tidsgränsen (både FÖRE och EFTER, Actions och lokalt). Med den fick planering mus alla 7 steg på ca 495 s lokalt, både FÖRE och EFTER.


## Tidslinje (2026-12-29, steg 4N-2 del 1)

Riggen sparar i varje stegs `tl` en lugn provtagning (var 50 ms) av när några väljare FÖRST syns (testbanner, hem-knappen, skotarknapparna i testbannern, Lossa-knappen, skotarens nedre rad, målbilden vid första lasset, maskinfrågan), första svarstid per tabell i `/rest/v1` (resource timing) och namngivna markeringar från scenariot `position` (`tryck-N`, `bild-N`). Den läser bara DOM och prestanda-API:t. `jamfor.mjs` läser inte fältet; `node scripts/golden/tidslinje.mjs <katalog> [--rad]` sammanfattar det per läge och variant (FÖRE/EFTER), och Actions skriver ut sammanfattningen i loggen under "Tidslinje". Använd den när en cell avviker i ett par av flera och frågan är om något blir känt eller synligt senare i en variant: tiderna är performance.now() i sidan och jämförs mellan varianter, inte mot väggklockan.

### Testpositionen hålls färsk (testlägena maskin/skordare, scenariot `position`)
Appen skickar själv om testpositionen var 3:e sekund så att "Lossa" inte försvinner (en fix äldre än 10 s räknas inte, `ZON.FERSK_FIX_MS`). På en långsam
Actions-körare (programvaru-GL, tidsfaktor 4) kan den timern släpa så att fixen blir äldre än 10 s strax före ögonblicksbilden — i FÖRE och EFTER lika ofta,
men det ser ut som en skillnad (Lossa-knappen, steg 4N-2 del 1: bevisat brus). **Riggen skickar därför om samma position utifrån** (`rigg.mjs`
`hallTestPosition`/`friskaTestPosition`: ett syntetiskt klick på kartans behållare, som "Flytta mig hit" fångar, var 2,5:e s och direkt före varje
ögonblicksbild) — lika för FÖRE och EFTER. **Scenariot väntar inte på Lossa:** det skulle dölja ett riktigt fel där knappen aldrig kommer.
Omsändningen gäller bara medan "Flytta mig hit" är på (`aria-pressed`), annars skulle klicket nå kartans vanliga lyssnare.

### Lossa-missarna i `position/flytt-1/-3/-5`: orsaken är scenariots geometri, inte fixens ålder (2026-12-29)
Utredd på Actions med diagnos per ögonblicksbild (`diag` i varje steg: omsändningar som gick fram, tid sedan senaste, maskinens position, avstånd till de tre närmaste avläggen, om Lossa fanns i DOM; skrivs ut av `tidslinje.mjs --rad` och Actions-loggen). Maskin, `start,position`, 4 par vardera (FÖRE main, EFTER samma kod), en körning utan omsändning (`kor.json`: `"utan_omsand": true` → `GOLDEN_UTAN_OMSAND=1`) och en med:

| Körning | flytt-1 | flytt-3 | flytt-5 |
|---|---|---|---|
| mus, utan omsändning | 101 m från avlägg 01-1: ingen Lossa (8/8) | **51 m**: ingen Lossa (8/8) | 20 m: Lossa (8/8) |
| touch, utan omsändning | 101 m: ingen Lossa (8/8) | **49 m**: Lossa 6/8 | **49 m** (samma plats som flytt-3): Lossa 8/8 |
| touch, med omsändning | 100 m: ingen Lossa (8/8) | **53 m**: Lossa 8/8 | **53 m** (samma plats som flytt-3): ingen Lossa 8/8 |

* **Lossa visas bara inom 50 m från ett avlägg** (in vid 50, ut först vid 60 m: `lib/skotarLass/zon.ts`). `flytt-1` ligger 100 m bort — ingen Lossa där är rätt, inte en miss.
* **`flytt-3` ligger på zonens kant** (49–53 m beroende på hur klicket på kartan räknas om till en koordinat: kamera och vy skiljer några meter mellan körningar och mellan mus/touch). Är man 49 m inne visas Lossa, är man 51–53 m ute gör det inte det. Det är därför samma kod ger olika utfall mellan körningar.
* **Touch: positionen flyttas aldrig vid `flytt-5`** — maskinen står på exakt samma plats som vid `flytt-3` (samma koordinat i diagnosen i alla 16 körningar). Punkten `GPS_VAG[5]` ligger utanför den 390 px breda vyn, så klicket flyttar inget. `flytt-5` i touch mäter alltså `flytt-3`-läget igen, på zonkanten.
* **Omsändningen är inte orsaken och löser inte missarna** (senaste omsändningen var 1–2 068 ms gammal vid bilderna med omsändning, oftast under 100 ms; den gör ingen skillnad för kanten). Den behövs ändå för att fixen inte ska bli äldre än 10 s på en långsam körare.
* **Åtgärd (gjord 2026-12-30, Martin godkände):** `position`-punkterna i testlägena är nu `FLYTT_PUNKTER` i `scenarier.mjs`: `flytt-1` = `GPS_VAG[1]` (100 m från 01-1, utanför zonen med flit), `flytt-3` 25 m från 01-1 och `flytt-5` 25 m från 01-4 (65 m från 01-1) — alla tre ryms i den 390 px breda vyn, och scenariot kontrollerar det (`tryck-<n>-UTANFOR-VYN`, skrivs ut av `tidslinje.mjs`). GPS-lägena använder fortfarande hela `GPS_VAG`.
* **Bevisat på Actions (`start,position`, maskin, 4 par, FÖRE main = EFTER samma kod):** Lossa syns vid `flytt-3` och `flytt-5` i 32 av 32 ögonblicksbilder (var och en av de två stegen: mus 8/8 och touch 8/8, FÖRE och EFTER lika), aldrig vid `flytt-1` (0/16), och inget klick låg utanför vyn. Missarna är därmed löst som scenariogeometri, och de är **inte längre känt brus**. En kvarvarande spridning: tiden från tryck till Lossa-knappen är oftast under 130 ms men var 2,0–2,1 s i 7 av 16 bilder vid `flytt-3` och 30 s i en körning (mus, EFTER par 2) — knappen kom ändå i bilden, och spridningen finns lika i FÖRE (2,1 s i tre par); den följer fixens ålder/omsändningens timing, inte zonen. SKILLNAD 0, riggfel 0 i båda körningarna.

