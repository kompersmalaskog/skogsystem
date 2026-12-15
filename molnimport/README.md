# Molnimporten

**Målet:** appen ska få maskinernas filer utan att någon dator behöver vara på.

```
Maskin ──► OneDrive (som idag) ──► molnimporten ──► inkorgen i Supabase ──► importen ──► appen
          (senare: Skogsystem Sändare i hytten, direkt till inkorgen)
```

## Steg 1 (den här koden): ta emot

Molnimporten läser nya maskinfiler i OneDrive-mappen `MOM-filer` (Inkommande och Behandlade) och lägger varje fil
**orörd** i den privata bucketen `maskinfiler`, med en rad i `maskinfil_inkorg`. Inget annat skrivs.

- **Datorns import går som förut.** Molnet bara läser; det flyttar eller raderar aldrig något i OneDrive.
- **En fil känns igen på sitt innehåll** (sha256). Samma fil två gånger, eller flyttad av datorn, blir en rad.
- **Ingen fil tappas.** Bokmärket i OneDrive flyttas först när varje fil i varvet är sparad eller står i väntelistan.
  Går det inte ens att skriva väntelistan läses samma ändringar om nästa varv.
- **Första start läser inte historiken.** Den finns redan i databasen via datorns import.

## Steg 2: skuggläget (molnet läser in, men bara på en egen testplats)

Molnet kör **datorns egen import** (`skogsmaskin_import_version_6.py`, samma kod) på inkorgens filer, men allt den
skriver hamnar i schemat **`skugga`** i Supabase. Appen läser aldrig därifrån.

```
inkorgen ──► molnimport/skugga.py ──► skogsmaskin_import_version_6.py (genom vakten) ──► schemat skugga
                                                                   datorn ──► public (appen)
natten (pg_cron 01:30 UTC): skugga.natt() = jämför skugga mot public, börja sedan om från en färsk kopia av public
```

- **Varje dag prövas från samma utgångsläge.** Natten kopierar datorns data till skuggan; filer datorn redan läst är
  med i kopian (`i_kopian`), resten läser molnet själv. Kvällens jämförelse visar alltså bara vad DAGENS filer gav.
- **Jämförelsen** (`skugga.jamforelse`, en rad per natt): vilka filer båda läst, och per tabell rader som bara datorn
  eller bara molnet har (med tre exempel). Kolumner som bara säger *när* eller *vilket radnummer* jämförs inte, inte
  heller vädret (hämtas vid importen). Tabeller som appen själv ändrar under dagen (objekt, dim_objekt, arbetsdag …)
  visas men fäller inte jämförelsen. `lika = true` = samma filer lästa och inga skillnader i resten.
- **Appens data kan inte röras:** bara service_role når schemat; tabeller importen bara läser är vyer med enbart
  SELECT; inga AFTER-triggrar följer med (de skriver i public); och i molnet går importen genom
  `molnimport/skugga_vakt.py`, som tvingar schemat `skugga` på varje anrop och stoppar allt annat i Supabase.
- **Inte med än:** `import_hpr.py`, fördelningsskriptet, efterberäkningarna (rotkap, utfall, stämpling) och
  arbetsdag-synken i Vercel. De körs fortfarande bara av datorn. De läggs till en i taget.
- **Utfall per fil:** `skugga.korning` (ok, fel med orsak, hoppad, i_kopian).

Containern kör båda stegen som två egna processer (`molnimport/start.py`); stannar skuggan påverkar det aldrig
mottagningen.

**Martin gör en gång:** kör migrationen `20261215190000_skugga_molnimport.sql` (SQL Editor), och lägg till
`skugga` under *Project Settings → Data API → Exposed schemas*. Utan det väntar skuggan och loggar varför.

Steg 3: när jämförelsen varit lika en vecka, med minst en stor HPR, tar molnet över och datorn står kvar som reserv.

## Det Martin gör en gång (Microsoft 365, ca 10 min)

1. **entra.microsoft.com → Appregistreringar → Ny registrering.** Namn: `Skogsystem molnimport`. Resten som det är.
2. **API-behörigheter → Lägg till → Microsoft Graph → Programbehörigheter → `Sites.Selected`** →
   *Bevilja administratörsmedgivande*. (`Sites.Selected` betyder: appen når INGENTING förrän den fått en viss webbplats.)
3. **Certifikat och hemligheter → Ny klienthemlighet** (24 månader). Kopiera *värdet* direkt — det visas bara en gång.
4. Ge appen **läsrätt på bara webbplatsen Maskindata.** Det är ett anrop i Graph Explorer; Claude guidar steg för steg.
5. Lägg de tre värdena (katalog-id, program-id, hemligheten) som hemligheter där molnimporten körs — aldrig i repot.

**Ärligt:** att Microsofts delta-läsning fungerar med `Sites.Selected` är inte provat än. Det är det första provveckan visar.

Enklare men bredare alternativ till steg 2+4: `Files.Read.All`. Då kan appen läsa **alla** filer i företagets
Microsoft 365. Rekommenderas inte.

## Köra

Miljövariabler: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `GRAPH_TENANT_ID`, `GRAPH_CLIENT_ID`,
`GRAPH_CLIENT_SECRET`, `GRAPH_DRIVE_ID` (Maskindata-webbplatsens dokumentbibliotek).

```bash
python -m molnimport.kor --en-gang     # ett varv
python -m molnimport.kor               # för alltid, ett varv i minuten
python -m molnimport.skugga --en-gang  # skuggläget, ett varv
python -m molnimport.start             # det containern kör: båda, som egna processer
docker build -f molnimport/Dockerfile -t molnimport .
python -m pytest -q molnimport/tests   # testerna
```

## Före första körningen

- Migrationen `supabase/migrations/20261208173000_maskinfil_inkorg.sql` måste vara körd.
- Migrationen `supabase/migrations/20261209163201_maskinfil_packad_och_vantelista.sql` måste vara körd (körd i prod 9 dec).
- Filerna sparas **gzip-packade** (`<sha>.<typ>.gz`, kolumnen `packad`). En kumulativ HPR i gallring blir flera
  hundra MB opackad och fastnade på uppladdningsgränsen 9 dec; packad ryms den. sha256 och storlek är den opackade filens.
- **Väntelistan** (`maskinfil_kalla_vantar`): en fil som inte går att spara stoppar inte längre de andra. Den provas
  först i varje varv tills den är sparad, och raden försvinner då. Står en rad kvar länge: läs `senaste_fel`.
