# Audit av Planeringsvyn — 2026-12-01

Bara mätning och en rangordnad lista. Ingen kod är ändrad. `main` vid `af79a946`.

**Så läser du dokumentet.** Del A är den rangordnade listan (en post per punkt: vad, var, varför, tid, tagg). Del B är mätunderlaget bakom siffrorna, med frågorna så att de går att köra om. Del C är förslaget till `page.tsx`-uppdelning. Del D är de 3–5 PR:erna i ordning.

Taggar: **KRITISKT** = trasigt. **VÄRT DET** = irriterar eller ger fel. **NICE-TO-HAVE** = kosmetik. Tid: 15 min / 1 h / halvdag / dag+.

**Ärlighetsregel.** Varje post säger vad som är *mätt* och vad som är *tolkning*. Det jag inte kunde mäta står sist i Del B.

---

## Del A — Rangordnad lista

### 1. KRITISKT — Två klockor skriver till kartan flera gånger i sekunden (halvdag)

- **Vad.** Körordningens pilar anropar `src.setData(korPunkter(...))` var **200:e ms** så länge en nu-väg finns. Larmets puls anropar `setPaintProperty` på flera lager var **100:e ms** så länge ett larm är aktivt.
- **Var.** `app/planering/page.tsx` ~8885 (`setInterval(() => rita(...), 200)`) och ~10983 (`setInterval(tick, 100)`).
- **Varför.** På H8 med minifönstret synligt (huvudfönstret dolt, alltså det läge Dasa/Opti ligger framför) ligger långa uppgifter på **median 48/min, snitt 69, max 312** (191 minutrader, 14 dagar). Toppvärdena klumpar sig vid 300, och 300/min är exakt en lång uppgift per 200 ms-tick. På Giant är bilden en annan (se post 4). Samma H8-maskin med minifönstret dolt har median 2/min, så kostnaden hör ihop med att kartan ritas live.
- **Säkerhetsgrad.** Mönstret är mätt. Att det är *just* 200 ms-klockan är en stark tolkning, inte bevisad. Bevis tar 15 min: stäng av intervallet på H8 och läs `minikarta:minut`.
- **Förslag.** Rita pilarna med MapLibres egen animation (paint-egenskap) i stället för ny GeoJSON. Alternativt rita bara om vid statusändring och som mest 1 Hz. Puls: en paint-animation (`line-dasharray`/`circle-radius` via `setPaintProperty` på ETT lager, eller CSS-markör) i stället för 10 Hz × flera lager.

### 2. KRITISKT — Alla linjer byggs och skickas till kartan vid varje GPS-fix, för att räkna ut ett ja/nej (halvdag)

- **Vad.** Effekten för `lines-source` har `currentPosition` i sina beroenden. I körvyn bygger den om *alla* linjer och backväg-streck och anropar `setData` två gånger per fix. Det enda den behöver positionen till är `nearby` (inom 200 m), som styr ett enda lager: `lines-korvy-mainroad-glow` (filter på rad ~1931). Dessutom loggar den `console.log('[MapLibre] lines-source synced…')` vid *varje* fix.
- **Var.** `page.tsx` 8640–8692.
- **Varför.** ~1 fix/s × alla markeringar × `svgToLatLon` × `haversineM` per punkt, på huvudtråden. Giant: 0,48 lång uppgift per fix, korrelation 0,62 mellan långa uppgifter och fixar, ~129 ms per uppgift.
- **Förslag.** Dela effekten: geometrin byggs bara när `markers`/`visibleLines` ändras. `nearby` flyttas till ett eget litet lager eller `feature-state`, och räknas bara när maskinen rört sig >25 m.
- **Samma mönster på andra ställen.** Av de 11 effekter som har `currentPosition` i beroendena (rader 3675, 4788, 8692, 8857, 9536, 10327, 10944, 11007, 12966, 13031) gör minst 10327 (13 kartanrop) och 10944 kartarbete per fix. De bör granskas i samma PR.

### 3. VÄRT DET — Mätluckor: första kartbild, vad som orsakar långa uppgifter, och en mätartefakt (1 h)

Utan detta går PR 1 inte att verifiera.

- **Tid till första kartbild finns inte i `fart_logg`.** Startsekvensen har markörer (`markeraStart('kartaLaddad')` m.fl.) men de loggas inte. Det som finns är `sida`=/planering (median 0,8 s på maskin, 0,7 s övrigt) som mäter att sidan är klar, inte att kartan är ritad.
- **`sida`=/planering p90 = 91 s och max 600 000 ms på maskin** är en mätartefakt (median är 0,8 s). Den gör genomsnitt oanvändbara. Kapa eller byt definition.
- **Långa uppgifter kan inte härledas till källa.** `PerformanceObserver('longtask')` ger bara antal och tid. Lägg `performance.mark/measure` runt per-fix-arbetet (React-commit, `lines-source`, `korPunkter`, puls) så att nästa mätning säger *vilken* klocka som kostar.
- **Obs.** Mätaren (`minikarta:minut`) mäter hela huvudtråden i sidan, inte bara minikartan. Siffrorna i post 1 och 4 är alltså "allt som händer när minifönstret är öppet".

### 4. VÄRT DET — Hela sidan renderas om vid varje GPS-fix (dag+, ingår i PR 5)

- **Vad.** Positionen är `useState` på toppnivå i en komponent med 176 `useState`, 274 `useEffect`, 73 `useRef`. Varje fix (`setCurrentPosition`, `setGpsPosition`, `setGpsAccuracy`) renderar om hela funktionen och dess ~7 450 rader JSX.
- **Var.** `page.tsx` 3605/3648 m.fl.
- **Varför.** Det är grundorsaken till att varje ny fix-beroende funktion blir en kostnad. På Giant följer långa uppgifter fix-takten (korrelation 0,62, 0,48 per fix). På H8 följer de inte fixarna (korrelation −0,14) utan klockorna i post 1. De två maskinerna har alltså olika dominerande orsak.
- **Förslag.** Position som extern store (`useSyncExternalStore` eller ref + prenumeration). Bara de få komponenter som ritar eller beräknar på position prenumererar. Se Del C.

### 5. VÄRT DET — `/api/besok/hytt`: 66 anrop per maskin och dag, fem frågor i rad per anrop (1 h)

- **Vad.** Hyttens besöksläsning var 4:e s, sänktes 2026-11-22 till var 60:e s. Före sänkningen 8 815 anrop (p95 25,6 s), efter 2 523 (median 593 ms, p95 1,2 s). Totalt 11 346 över 14 dagar, vilket är siffran du nämnde.
- **Var.** `lib/hooks/useBesokHytt.ts` (intervall), `lib/besok/hyttserver.ts` (`maskinRoll` → `maskinKopplad`: `objekt`, `maskin_ko`, `hyttspar` → `objekt_besok` → `objekt_besok_kvittens`, upp till fem sekventiella frågor).
- **Varför.** Nya besök kommer redan som server-push, så polling är bara skyddsnät. 66 × ~0,6 s × 5 maskiner ≈ 200 s väntetid och upp till 1 650 databasfrågor per dygn.
- **Förslag.** Poll var 5:e minut när sidan är synlig. Slå ihop "är maskinen kopplad" till en SQL-funktion (en runda). Cacha rollen i minnet (ändras aldrig under en session).

### 6. VÄRT DET — `db:fakt_tid` läses 68 gånger per maskin och dag från `/planering`, avsändare okänd (1 h att hitta, 15 min att åtgärda)

- **Vad.** Mest frekventa PostgREST-anropet från `/planering` (2 383 av 9 dagar, ~1,0 s styck, p95 1,8 s). 2 381 av dem har `vy = /planering`.
- **Var.** Jag hittade ingen direkt läsare i `app/planering`, `components/planering` eller `lib/hooks`. Den ligger i en delad modul (kandidater: `lib/maskinTimmar.ts`, `lib/g15.ts`-konsumenter, `lib/kapacitet.ts`).
- **Varför.** `fakt_tid` har 1 638 rader. Tabellen är liten (848 kB) men har 149 251 seq-scans. Det är anropsfrekvensen, inte tabellen, som kostar.
- **Förslag.** Logga anropsplats i `fart_logg.detalj` (hör ihop med post 3), cacha 5 min.

### 7. VÄRT DET — 15 % av lagerbytena "blir aldrig klara" i mätningen (1 h)

- **Vad.** 18 av 120 `karta`-mätningar ligger på 30 000 ms-taket (`rutorna: null`). De drabbar alla maskiner (R64428, A130743, PONS…) och flera bakgrunder (Flygfoto, Topokarta, Mörk), även med `rutor: 0`. Medianen är 658 ms utan tak.
- **Var.** `lib/fart/fartMatare.ts` `kartanKlar`, `components/planering/FartMatare.tsx`.
- **Varför.** Antingen hittar kartan aldrig "lugn" (animationer från post 1 håller den aktiv) eller så är mätaren fel. Hänger ihop med post 1: det som ritar om kartan i 5–10 Hz hindrar också mätningen från att se kartan som klar.
- **Förslag.** Undersök efter PR 1. Om taket försvinner var det klockorna.

### 8. VÄRT DET — Kompass-raden i Lager gör ingenting på dator och maskindator (15 min)

- **Vad.** Raden visas alltid. På enheter utan `DeviceOrientationEvent` blir resultatet "Ingen kompass på enheten". Dessutom finns en andra "Kompass"-rad i Inställningsarket.
- **Var.** `page.tsx` 13318–13323 (Lager) och ~19036 (Inställningar). Logik 7776–7816.
- **Varför.** En rad som inte kan göra något tar plats och lär föraren att Lager är opålitligt. Maskindatorn (serial-GPS) har aldrig kompass.
- **Förslag.** Göm båda raderna när `korvyKompass === 'saknas'` eller `serialGpsAktiv`.

### 9. VÄRT DET — Död kod som inte renderas och inte importeras (1 h, ~1 900 rader)

Hittat med importkoll, kontrollerat med grep. Ingen beteendeförändring.

| Fil / block | Rader | Belägg |
|---|---:|---|
| `page.tsx` CHECKLISTA-blocket (`checklistOpen`) | 248 | `setChecklistOpen` anropas aldrig; tillståndet sätts aldrig till true |
| `app/planering/KartaVy.tsx` | 366 | importeras av ingen |
| `app/ForestBackground.tsx` | 337 | importeras av ingen |
| `app/SplashScreen.tsx` | 156 | importeras av ingen |
| `components/arbetsrapport/LassIdag.tsx` | 295 | CLAUDE.md: kortet togs bort 2026-09-26; bara en kommentar nämner det |
| `lib/nastaObjekt.ts` | 184 | nämns bara i en kommentar |
| `components/ui/{button,card,badge,input,textarea}.tsx` | 165 | shadcn-rester, ingen importerar dem (`RadGrupp` används) |
| `components/ListRow.tsx` | 137 | importeras av ingen |
| `components/BottomNav.tsx` | 116 | bara test (CLAUDE.md: "renderas inte av någon vy") |

### 10. VÄRT DET — `/minikarta-test` och steg 1-motorn används inte i drift (1 h, ~1 300 rader)

- **Vad.** Testsidan och dess canvas-motor byggdes för att svara "ligger PiP-fönstret kvar över Dasa/Opti?". Steg 2 ritar den riktiga MapLibre-kartan i fönstret och använder inget av steg 1.
- **Var.** `app/minikarta-test/` (18), `components/minikarta/MinikartaTest.tsx` (192) + test, `lib/minikarta/{motor,rita,rutor,projektion,forenkla,simulering,matning}.ts` (678) + `motor.hytt.test.ts`, `minikarta.test.ts`. Sammanlagt 1 313 rader.
- **Behåll.** `logg.ts` (används av `pipKarta.ts` och `useMinikarta.ts`), `rorelse.ts` och `pipFonster.ts` (används av `pipKarta.ts`), `fonster.ts`, `plats.ts`, `pa.ts`, `miniStil.ts`, `varning.ts`.
- **Villkor.** Ta först bort när Martin sagt att testet av PiP-beteendet på H8 är klart (loggen `minikarta:*` är fortfarande den enda källan till vad Chrome gör). Ta bort `CLAUDE.md`-stycket samtidigt.

### 11. VÄRT DET — Samma räknare på flera ställen (1 h)

- **Vad.** Högstubbar och Evighetsträd (krav + antal) visas i: objektpillen (`KorvyObjektPill`), minifönstrets rad (`MiniRad`), Om trakten (typrader "Högstubbar · 3 av 11 markerade"), Hela trakten (cert-raden) och Produktion ("N nu").
- **Varför.** Samma tal på fem ställen betyder fem ställen att hålla lika. Det tidigare felet (räknaren och listan som räknade olika) kommer från just det.
- **Förslag.** Pillen (alltid synlig) + Hela trakten (förklaringen). Ta bort från Om trakten-typraderna och Produktion, eller gör dem till länkar till pillen.

### 12. VÄRT DET — Vidas direktiv visas på upp till fem ställen (halvdag)

- **Vad.** Faror-raden, "Till föraren", Hela trakten ("Det här ska du veta"), instruktionskortet (nr 1) och Om trakten ("FRÅN VIDA").
- **Varför.** Din grundregel (2026-10-25): "Info står på kartan/i kortet, inte i paneler". En text, en plats, plus instruktionskortet vid inkörning, som är rätt eftersom det kräver Sett.
- **Förslag.** Hela trakten är den enda läsplatsen; Faror-raden och "Till föraren" länkar dit.

### 13. VÄRT DET — Brandrisk på tre ställen (1 h)

- **Vad.** Två knappar som öppnar samma panel ligger i samma hörn: badgen `brandrisk-lagerruta` (rad ~18085, `top: 60`, när lagret är på) och `brandrisk-kartknapp` (rad ~20308, `top: 80`, vid nivå 3+ eller eldningsförbud). Dessutom `BrandriskRad` i kortet. Båda knapparna renderas (kontrollerat i koden), så på en dag med nivå 3 och lagret på står två brandriskknappar under varandra.
- **Förslag.** Behåll en knapp på kartan (badgen, som bär ordet och nivån) och raden i kortet. Ta bort den andra. Panelen själv (`brandrisk-panel.tsx`) är redan helt på tokens (0 literaler, 69 tokenanvändningar). Noteringen "brandriskpanelen avviker" från 12/11 är därmed föråldrad.

### 14. VÄRT DET — Volympanelen, körbarhetspanelen och PDF-läsaren är inte på tokens (halvdag)

| Fil | Rader | Hex | rgba | fontSize | Tokens |
|---|---:|---:|---:|---:|---:|
| `app/planering/volym-panel.tsx` | 242 | 20 | 17 | 32 | 0 |
| `app/planering/korbarhet-panel.tsx` | 289 | 16 | 15 | 15 | 0 |
| `app/planering/PdfLasare.tsx` | 391 | 7 | 9 | 6 | 2 |
| `app/planering/panel-error-boundary.tsx` | — | — | 5 | 3 | — |

- **Varför.** De är de mest synliga avvikarna: egna storlekar (`fontSize` 32 st), egen färg, ingen `Ark`. Mönstret finns: `brandrisk-panel.tsx` är den färdiga förebilden.
- **Kommentar.** `PdfLasare` används också av Redigering, Helikopter och Förarens månad, så ändringen syns i fyra vyer.

### 15. VÄRT DET — Fasta paneler som placeras med egna `top`-värden (1 h)

- **Vad.** 11 `position: 'fixed'` med `top` som inte går genom `underTopbar()`. Exempel: `calc(env(safe-area-inset-top) + 70px)`, `top: '50%'`.
- **Varför.** Designreglerna (`skogsystem-design`, "Layoutmått är inte avstånd") och historiken (27 paneler på `top: 56` i fem månader) säger att safe-area bara syns på iPhone. `design-lint` flaggar dem, men ingen har rättat.

### 16. VÄRT DET — Gamla `ObjektValjare` (879 rader) är sannolikt onåbar (halvdag)

- **Vad.** Renderas bara när inget objekt är valt *och* `anvandObjektListaUtanObjekt` är falskt (körvy utanför maskinläge, eller `/maskin` före maskinläget). Det fallet saknar en känd väg.
- **Var.** `app/planering/ObjektValjare.tsx` (+ test), `page.tsx` 14196 och kommentarer vid 3756, 3790, 3962, 4025.
- **Varför.** 73 hex, 44 `fontSize`, 0 tokens. Står i designlinten som störst utanför `page.tsx`.
- **Osäkerhet.** Jag kunde inte bevisa att fallet inte inträffar (testläge, `/maskin` utan serial). Verifiera i en riktig körning innan borttagning. Om ObjektValjare är kvar av ett skäl bör den flyttas på tokens.

### 17. VÄRT DET — Bakgrundshämtningar som körs om utan att något ändrats (halvdag)

Per maskin och dag (9 dagar, `/planering` + `/maskin`): `/api/besok/hytt` 66, `db:fakt_tid` 68, `rpc:hyttspar_append` 25, `db:objekt` 17, `db:skotar_lass` 16, `db:hyttspar` 14, `db:dim_maskin` 13, `/api/version` 12, `rpc:maskin_senaste_position` 11, `db:maskin_flytt` 11, `db:maskin_position` 11, `db:planering_markeringar` 6. Totalt ≈ 330 per maskin och dag, 0,8–1,2 s vardera på 4G (nät `4g 1–10 Mbit`).

- **Förslag.** En delad `användOnlineLäsning(nyckel, ttl)` med stale-while-revalidate för de tre som rör sällan ändrade tabeller (`dim_maskin`, `objekt`, `maskin_flytt`+`maskin_position`). Börja med post 5 och 6.
- **Obs.** `hyttspar_append` är skrivning (spårloggning) och ska vara kvar; 25/dag är rimligt.

### 18. VÄRT DET — Dela `page.tsx` (dag+, i steg; se Del C)

### 19. NICE-TO-HAVE — Inline-sheets i `page.tsx` är den största designskulden (dag+, följer post 18)

`design-lint --alla` ger **384 literaler** i `page.tsx` (12/11-mätningen: 457; samma räknesätt vet jag inte). De sitter koncentrerade: raderna 17 000–21 689 innehåller **559 av 634** JSX-träffar på `rgba(255,255,255…)`/`fontSize`/`borderRadius` (grov grep som utesluter kartpaint). Fördelning: vit alfa 145, färg 90, rörelsetid 33, radie 27, textstorlek 23, avstånd 22, vikt 12, fixed+top 11, egen `@keyframes` 10, naket layoutmått 7, typsnitt 3. De flesta färger och `rgba` i hög-/lagerkoden (rad 1–10 000) är kartpaint, inte UI, och ska inte flyttas till tokens.

- **Inkonsekvens mot resten av appen.** Inställningspanelen (PANEL-SHEET, ~1 150 rader), Stickvägsvyn (340), TMA/väg-panelen (400) och Redigera-dialogen (180) bygger egna sheets med egen glaskaraktär. Resten av appen använder `Ark` (76 filer).

### 20. NICE-TO-HAVE — Egna `@keyframes`, transitionstider och radier (1 h)

10 egna `@keyframes` (spin, sheetSlideUp, pulse, fadeIn, warningFlash, simPulse, markerPulse, warningGlow, skotningPulse, skotningRing), 33 egna transitionstider, 27 egna radier. `designCss` har redan `RORELSE` och `.puls`.

### 21. NICE-TO-HAVE — Två sheet-system: `components/Sheet.tsx` och `components/design/Ark` (dag+)

`Sheet.tsx` (radie 14, 14 användare: Helikopter, Utbildning m.fl.) mot `Ark` (radie 16, 76 filer). Gamla har "Klar" uppe till höger i blått, vilket designreglerna förbjuder (blått = navigera/avbryt).

### 22. NICE-TO-HAVE — Två lagermenyer (halvdag)

`components/KartLagerMeny.tsx` (egenkontrollen, 35 literaler, `0.2s`) mot Lager-fliken i `PlusArk`. Två ställen att hålla lika när ett lager läggs till.

### 23. NICE-TO-HAVE — Väder på tre vägar (1 h)

ⓘ-sektionen (3 dagar, skotare), `VaderMorgon` (morgonkortet) och `VaderKortHytt` (skördarens omslag). De svarar på tre olika frågor, så de är medvetet olika. Verifiera att de inte hämtar SMHI var för sig (`opendata-download-metfcst.smhi.se`: 83 anrop/9 dagar, ~1,9 s).

### 24. NICE-TO-HAVE — `loadHogar`-frågan på `detalj_stam` (1 h)

5 060 anrop × 112 ms = 565 s totalt (Produktionshögarna vid öppnande av trakt). Cacha per `objekt_id` + `last_file_at` som `lib/geometriCache`.

### 25. NICE-TO-HAVE — Databasen: inga saknade index, två spår att stänga (15 min)

Se Del B3. Kort: båda siffrorna stämmer (2 183 och 173 356) men är kumulativa sedan 2026-10-06. Seq-scans på `detalj_stam_diameter` har inte skett sedan 22/11, och `detalj_stam` stod still mellan två mätningar med åtta minuters mellanrum. Verifiera att importdatorn kör nya `andringsvakt.py`/`diameter_filer`.

### 26. NICE-TO-HAVE — `/api/version`: snitt 6–8 s, p95 1,6–2 s (15 min)

Utliggare på 10–60 s drar snittet. Det är kontrollen efter ny version (12 per maskin och dag). Hindrar inget, men förtjänar en tidsgräns.

### 27. NICE-TO-HAVE — Duplicerade avsnitt och död logik i `page.tsx` (1 h)

"Maskindator-start (sektion A)" finns på två ställen (3440 och 3796). "Maskin-väljare (Fakta-fliken)" (3021) finns kvar fast Fakta-fliken är borta (kontrollera om `maskinerForRoll` används). 305 `as any`, 80 avstängda `exhaustive-deps`, 39 `console.log` (varav en per GPS-fix, post 2).

### 28. NICE-TO-HAVE — Bara-test-kod i `lib/` (fråga Martin)

`lib/kalibrering/forslag.ts` (180, medvetet kvar enligt CLAUDE.md), `lib/admin/vilobrottForeEfter.ts` (215), `lib/affarsuppfoljning/ar.ts` (142). Används bara av tester. Inget görs utan besked.

### 29. NICE-TO-HAVE — Kartans fasta texter är redan få, men fler än "ytnamn + avlägg" (nej, inget att göra nu)

Nio `text-field`-lager: ytnamn (`zone-label`, `trakt-hansyn-label`, `trakt-ovrigt-label`, `trakt-nb-label`, `trakt-raa-label`, `yta-nr-label`), avläggsnummer (`trakt-punkt-label`), hörnnummer vid redigering (`hornedit-nr`) och farans namn (`markers-korvy-label`). Det följer beslutet 2026-10-25/28. "Klar-dämpning" och "text bara inom 100 m" (PR C) har redan minskat röran. Ingen åtgärd, men "GPS saknas", GPS-noggrannhetstexten (16905) och "AKTIVERA PLATS" är tre GPS-texter som kan bli en.

---

## Del B — Mätunderlag

### B1. Fart (fart_logg, produktion, 14 dagar om inget annat anges)

**Långa uppgifter i minifönstret** (`minikarta:minut`, en rad/minut, bara från 2026-12-01 på två maskiner, 325 rader idag):

| Maskin | Läge | Rader | Lång uppgift/min (median / snitt / max) | Tid i långa uppgifter/min | GPS-fixar/min |
|---|---|---:|---|---:|---:|
| Giant (PONS20SDJAA270231) | PiP synligt | 104 | 16 / 19 / 49 | 2,3 s | 39 |
| H8 (R64428) | PiP synligt, huvud dolt | 191 | 48 / 69 / 312 | 4,1 s | 58 |
| H8 | PiP synligt, huvud synligt | 6 | 53 / 67 / 173 | 5,4 s | 58 |
| H8 | PiP dolt, huvud dolt | 12 | 2 / 5,5 / 44 | 0,3 s | 59 |

- Din beskrivning (Giant 15–46, H8 1–24) stämmer för Giant och för H8 med dolt fönster. H8 med synligt fönster är högre. 325 av 346 `minikarta:minut`-rader är från idag; underlaget är alltså i praktiken en dag på två maskiner.
- Korrelation mellan långa uppgifter och fix-takt: Giant 0,62, H8 −0,14. Giant följer fixarna, H8 följer klockorna (post 1).

**Sidladdning och karta**

- `sida /planering`: 149 mätningar, median 0,73 s (övrigt) / 0,85 s (maskin). p90 på maskin 91 s och max 600 000 ms är artefakt.
- `karta` (lagerbyte): 120 mätningar, median 768 ms (658 ms utan tak), 18 st på 30 s-taket. Sidan ritar om på ~185 ms, längsta bildruta ~200 ms i snitt.
- `gps:tyst-omstart`: 400 rader mellan 2026-11-18 och 2026-11-21, ingen sedan dess. Åtgärdat (PR 2026-11-21).

**Hämtningar per maskin och dag** (`/planering` och `/maskin`, 9 dagar): se post 17. Besök-polling före/efter 2026-11-22: 8 815 → 2 523 anrop, p95 25,6 s → 1,2 s.

### B2. Vad som händer vid GPS-fix (kod)

Varje giltig fix anropar `setCurrentPosition`, `setGpsPosition`, `setGpsAccuracy` (rad 3605–3615; React batchar till en render). Sedan:

- **Hela `PlannerPage` renderas om** (20 800 rader funktionskropp, 7 450 rader JSX).
- 11 effekter har `currentPosition` i beroendena. Tyngst: `lines-source` (post 2), GPS-pricken (13 kartanrop), fällningscirkel/fastighetsgräns (10944), körvyns kamera (9536).
- Klockor som går medan de är aktiva: körpilar 200 ms, larmpuls 100 ms, startsekvens 250 ms (bara under start), `setFarskhetTick` 30 s, `raknaAvverkat` 30 s, hyttspårssparning 20 s.

### B3. Databas (`pg_stat_user_tables`, `pg_stat_statements`, nollställd 2026-10-06)

| Tabell | Storlek | `seq_scan` | Senaste seq-scan | Slutsats |
|---|---:|---:|---|---|
| `detalj_stam_diameter` | 112 MB | 173 356 | 2026-11-22 17:21 | Historiskt. Index `idx_stam_diameter_filnamn` finns. Uppslaget `filnamn = $1` (286 651 anrop × 27 ms = 7 819 s) är importen, inte appen |
| `detalj_stam` | 611 MB | 2 183 | 2026-12-01 13:25 | Oförändrat 13:47 → 13:55. Engångsanalyser (en `count(*)` över hela tabellen tog 43 s). Index finns för appens läsningar (`objekt_id`, `tidpunkt`, läge) |
| `detalj_gps_spar` | — | 29 | 2026-11-30 | 171 M rader lästa; engångskörningar |
| `fakt_tid`, `skotar_lass`, `objekt` | <2 MB | 149 251 / 356 815 / 379 173 | idag | Små tabeller där seq-scan är rätt. Kostnaden är anropsfrekvensen (post 6, 17) |

**Förslag på index: inga nya.** Du bad om saknade index; svaret är att det som kostar är anropsfrekvens och importens uppslag, inte index som saknas. Att `detalj_stam`-räknaren står still talar mot en pågående appläsning.

### B4. Design

- `node scripts/design-lint.mjs --alla`: 1 704 literaler totalt. Störst: `page.tsx` 384, `helikopter-v2` 140, `Arbetsrapport.tsx` 138 (skarp, ska inte driva), `karta/page.tsx` 78, `AvtalClient` 53.
- `app/planering/*`: `ObjektValjare` 22, `volym-panel` 19, `PdfLasare` 18, `KartaVy` 15 (död), `korbarhet-panel` 14, `panel-error-boundary` 5, `MarkeringFoto` 2. Brandrisk: 0 (klar).
- `components/planering/*` är nästan rena (1–3 vardera: `StegKnapp`, `VadBetyderKartan`, `CentreraKnapp`, `FartMatare`, `InstruktionKort`, `LarmKort`, `RiskKortHytt`, `VaderKortHytt`, `VaderMorgon`, `PlusArk`).

### B5. Det jag inte kunde mäta

- Ingen profil per funktion på riktig hytthårdvara (H8/Giant). Tolkningen att 200 ms-klockan förklarar H8 är stark men inte bevisad.
- Tid till första kartbild finns inte loggad (post 3).
- Vilken kod som läser `db:fakt_tid` från `/planering` (post 6).
- Om `ObjektValjare` verkligen är onåbar (post 16) och om brandriskknappen vid rad 20308 renderas (post 13).
- Alla `minikarta:minut`-värden kommer från en dag och två maskiner.

---

## Del C — Ska `page.tsx` delas?

**Ja, men i steg, och inte som första åtgärd.**

### Läget

- 21 689 rader, 1,36 MB. En komponent (`PlannerPage`, rad 879–21 689). 176 `useState`, 274 `useEffect`, 73 `useRef`, 59 `useCallback`, 46 `useMemo`.
- 91 commits sedan 1 november, alltså i praktiken en commit varannan timme på samma fil. Det är den vanligaste källan till konflikter när flera sessioner arbetar parallellt.
- 80 avstängda `exhaustive-deps`, 6 kommentarer om `TDZ` (effekter placerade efter state "för att undvika TDZ"), 305 `as any`. Det är symptom på att allt delar ett scope.
- **115 testfiler läser `page.tsx` som text** (källvakter). Det är det som gör en uppdelning dyr: varje flyttad rad kan bryta en vakt som letar efter en sträng i en bestämd fil.

### Naturliga gränser (ungefärliga rader)

| Block | Rader | Förslag | Vinst |
|---|---:|---|---|
| Inline-sheets: Inställningar/kategori-panelen (18211–19355), Redigera-dialog (19355–19538), Stickvägsvy (19722–20061), TMA/väg-panel (20319–20721) | ~2 100 | Egna komponenter i `components/planering/` med props, på `Ark` | ~10 % av filen ut, och det mesta av literalskulden (559 av 634 JSX-träffar ligger efter rad 17 000) |
| Död CHECKLISTA | 248 | Radera (post 9) | — |
| Ljudinspelning (2494–3021) | ~530 | `useLjudInspelning` | Tre `setInterval` ut ur sidan |
| Maskindator-start och startsekvens (3322–4106) | ~780 | `useMaskinStart` | Isolerar ~15 `useState` |
| Hyttspår, auto-uppdatering (4477–4927) | ~450 | `useHyttspar` (finns delvis i `lib/hyttsparSpara.ts`) | Samma |
| Klar med trakten-koppling (4203–4457) | ~250 | `useKlarMedTrakten` | Samma |
| Produktionshögar/GROT-klustring (5606–6201) | ~600 | `useProduktionshogar` | Tung, bara körvy/skotare |
| Kartlager-synk (5142–6322) och körvyns effekter (8300–11000) | ~3 900 | `useKartLager*`, `useKorvyKarta` | Lagren monteras bara när de används; ingen effekt kör i planeringsläget för körvyns skull |
| **Position** (3588–3796 + 5 skrivställen) | ~210 | `lib/positionStore` (extern store) | **Grundfixen för fart (post 4)** |

### Vad vi vinner

1. **Fart.** Position ur toppnivån är det enda steget som ändrar renderingskostnaden strukturellt. Allt annat är hygien.
2. **Färre fel.** Mindre scope, färre avstängda `exhaustive-deps`, och hooks som kan testas var för sig (idag monterar `page.*.render.test.tsx` hela sidan).
3. **Färre konflikter.** Två sessioner kan ändra Inställningar och körvyns lager utan att röra samma fil.
4. **Bygg och typkontroll.** CLAUDE.md dokumenterar att `tsc` slår i heap-gränsen; en 1,36 MB-fil är ett troligt bidrag. Ej mätt.

### Risker

- Källvakterna (115 filer). **Steg 0 är därför ett hjälpmedel**: `lasPlaneringKalla()` som läser `page.tsx` *och* de utbrutna filerna, och en omskrivning av vakterna till att använda det. Utan det blir varje utbrytning en testjakt.
- Beteendeförändring vid flytt av effekter (ordning, TDZ). Flytta ett block åt gången med oförändrad kod, kör hela sviten, och rendera sidan (jfr CLAUDE.md "Rendera innan leverans").

---

## Del D — Förslag på PR:er, i ordning

| # | PR | Innehåll | Tid | Varför i den här ordningen |
|---|---|---|---|---|
| **1** | **Lugna klockorna** | Post 1 + 2 + 3. Körpil 200 ms → paint-animation/1 Hz, puls 100 ms → ett lager, `lines-source` ur per-fix-effekten, `console.log` bort, `performance.mark` + första-kartbild i `fart_logg`. Mät före/efter på H8 med `minikarta:minut`. | halvdag–dag | Störst effekt för förarna: Dasa/Opti blir inte segare när kartan ritas. Går att bevisa med samma mått som visade problemet |
| **2** | **Städa bort det döda** | Post 9 + 8 + (10 efter besked) + (16 efter verifiering). ~1 900 rader utan beteendeändring + Kompass-raden. Allt på en gång: lätt att granska, gör `page.tsx` 250 rader kortare. | halvdag | Billig, riskfri, och gör PR 5 mindre. Kan göras parallellt med PR 1 i andra filer |
| **3** | **Färre hämtningar** | Post 5 + 6 + 7 (+ 17 delvis). Besök-polling 5 min och en SQL-funktion, hitta och cacha `fakt_tid`-läsaren, `loadHogar`-cache. | halvdag | ~330 anrop per maskin och dag på 4G, 0,8–1,2 s vardera. Frigör också databasen åt importen |
| **4** | **En sak en gång, en stil** | Post 11 + 12 + 13 + 14 + 15. Räknare, Vidas direktiv, brandrisk; volym-, körbarhets- och PDF-panelerna på tokens/`Ark`; `fixed top` via `underTopbar()`. | dag | Det förarna ser. Efter PR 2 har dubbletterna färre ställen att finnas på |
| **5** | **Dela `page.tsx`, steg 1–2** | Steg 0 (`lasPlaneringKalla`), sedan position ur toppnivån (post 4) och inline-sheets till egna filer (post 18, 19). Resten tas därefter ett block åt gången. | dag+ (flera PR) | Störst och mest riskfylld; byggs bäst när PR 1–2 mätt vad som egentligen kostar |

**Min rekommendation för PR 1.** Börja med bara mätning (post 3) och 1 h-experimentet att stänga av 200 ms-intervallet på H8, innan du bygger om pilarna. Det kostar en timme och avgör om resten av PR 1 är rätt.
