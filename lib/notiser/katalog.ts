// Katalogen: varje sorts notis appen kan skicka — vem som får den och när (Martin 2026-12-21: "en sida där man kan se
// alla notiser som finns"). Bara text; ingenting här styr ett utskick. En vakt (katalog.test.ts) larmar om en notistyp
// som flushen eller en annan skickare känner till saknas här — en ny notis måste in i katalogen.

export type KatalogOmrade =
  | 'Arbetsrapport och lön'
  | 'Ledighet'
  | 'Info'
  | 'Helikopter och planering'
  | 'Lastbilen'
  | 'Besök på trakten'
  | 'Arbetsmiljö'
  | 'Kalibrering'
  | 'Maskinen'
  | 'Importen'
  | 'Säker hemkomst'
  | 'Fordon och avtal'
  | 'Egenkontroll och inventarier'

export type KatalogPost = {
  /** notis_kö.typ / notis_inkorg.typ. */
  typ: string
  namn: string
  vem: string
  nar: string
  omrade: KatalogOmrade
  /** Syns inte i notislistan (går till maskinen, inte till en person). */
  inteILista?: boolean
}

export const OMRADEN: KatalogOmrade[] = [
  'Arbetsrapport och lön', 'Ledighet', 'Info', 'Helikopter och planering', 'Lastbilen', 'Besök på trakten',
  'Arbetsmiljö', 'Kalibrering', 'Maskinen', 'Importen', 'Säker hemkomst', 'Fordon och avtal', 'Egenkontroll och inventarier',
]

export const KATALOG: KatalogPost[] = [
  // Arbetsrapport och lön
  { typ: 'dagsslut', namn: 'Din arbetsdag · Stämmer?', vem: 'Föraren', nar: 'När dagen är slut och inte bekräftad', omrade: 'Arbetsrapport och lön' },
  { typ: 'manadsskifte', namn: 'Fixa innan lönen', vem: 'Förare med något kvar', nar: 'Den 1:a i månaden', omrade: 'Arbetsrapport och lön' },
  { typ: 'lon_granska', namn: 'Granska din månad', vem: 'Förare med lönerader', nar: 'Den 1:a kl 18', omrade: 'Arbetsrapport och lön' },
  { typ: 'lon_paminnelse', namn: 'Påminnelse: granska din månad', vem: 'Förare som inte godkänt', nar: 'Den 3:e kl 18', omrade: 'Arbetsrapport och lön' },
  { typ: 'lon_andrad', namn: 'Din månad är ändrad', vem: 'Föraren', nar: 'När något ändras i en månad hen redan godkänt', omrade: 'Arbetsrapport och lön' },
  { typ: 'atk_paminn', namn: 'Välj ATK', vem: 'Förare som inte valt', nar: 'När admin trycker Påminn (1–15 maj)', omrade: 'Arbetsrapport och lön' },
  { typ: 'atk_återställd', namn: 'ATK-val återställt', vem: 'Admin', nar: 'När någon återställer ett ATK-val', omrade: 'Arbetsrapport och lön' },

  // Ledighet
  { typ: 'ledighet_ansokan', namn: 'Ny ledighetsansökan', vem: 'Admin (inte den som ansökte)', nar: 'Direkt när någon ansöker', omrade: 'Ledighet' },
  { typ: 'ledighet_beslut', namn: 'Din ledighet är godkänd/nekad', vem: 'Den som ansökte', nar: 'Direkt när admin beslutat', omrade: 'Ledighet' },

  // Info
  { typ: 'info_besked', namn: 'Besked eller att göra i Info', vem: 'De andra i arbetsledningen', nar: 'Direkt när någon skriver i Info', omrade: 'Info' },
  { typ: 'info_utskick', namn: 'Besked till förarna', vem: 'Alla, skördare eller skotare (admin väljer)', nar: 'Direkt när admin skickar', omrade: 'Info' },
  { typ: 'info_utskick_paminn', namn: 'Påminnelse om besked', vem: 'Den som inte tryckt Uppfattat', nar: 'När admin trycker Påminn', omrade: 'Info' },
  { typ: 'manuell', namn: 'Notis skickad för hand', vem: 'Den admin väljer', nar: 'När admin skickar den', omrade: 'Info' },

  // Helikopter och planering
  { typ: 'helikopter_vecka', namn: 'Veckans läge', vem: 'Admin', nar: 'Onsdagar', omrade: 'Helikopter och planering' },
  { typ: 'helikopter_manad', namn: 'Månadsfacit', vem: 'Martin och Joacim', nar: 'Första arbetsdagen kl 08', omrade: 'Helikopter och planering' },
  { typ: 'tidskrav', namn: 'Markägaren vill …', vem: 'Admin', nar: '30, 14 och 7 dagar före, och dagen efter tiden gått ut', omrade: 'Helikopter och planering' },
  { typ: 'grot_senast', namn: 'Riset ska bort', vem: 'Admin', nar: '7 och 2 dagar före markägarens datum', omrade: 'Helikopter och planering' },

  // Lastbilen
  { typ: 'lass_maskin', namn: 'Vilken maskin?', vem: 'Martin eller Joacim', nar: '2 timmar efter en lossning appen inte kunde koppla', omrade: 'Lastbilen' },
  { typ: 'flytt_godkann', namn: 'Flyttar väntar på godkännande', vem: 'Admin', nar: 'Måndagar från 07, bara när något väntar', omrade: 'Lastbilen' },

  // Besök på trakten
  { typ: 'besok_paminnelse', namn: 'Skicka besökslänken?', vem: 'Admin', nar: 'Dagen före start, eller när första maskinen startar', omrade: 'Besök på trakten' },
  { typ: 'besok_ej_sett', namn: 'Maskinen har inte sett besöket', vem: 'Admin', nar: '10 minuter efter anmälan utan Uppfattat', omrade: 'Besök på trakten' },
  { typ: 'besok_hytt', namn: 'Besök: <namn> kommer', vem: 'Maskinerna på trakten', nar: 'Direkt när markägaren anmäler sig', omrade: 'Besök på trakten', inteILista: true },

  // Arbetsmiljö
  { typ: 'am_stopp', namn: 'Maskinen ska stå', vem: 'Admin och skyddsombud', nar: 'Direkt när en åtgärd säger stopp', omrade: 'Arbetsmiljö' },
  { typ: 'am_tillbud', namn: 'Tillbud eller olycka', vem: 'Admin och skyddsombud', nar: 'Direkt när någon rapporterar', omrade: 'Arbetsmiljö' },
  { typ: 'am_anmal', namn: 'Är olyckan anmäld?', vem: 'Admin', nar: '2 timmar efter en olycka som inte är anmäld', omrade: 'Arbetsmiljö' },
  { typ: 'am_lagat', namn: 'Lagat', vem: 'Den som rapporterade felet', nar: 'När admin markerat det åtgärdat', omrade: 'Arbetsmiljö' },
  { typ: 'am_kemikalie', namn: 'Säkerhetsblad saknas', vem: 'Admin', nar: 'När någon lagt till en produkt utan blad', omrade: 'Arbetsmiljö' },
  { typ: 'am_arshjul', namn: 'Årshjulet', vem: 'Admin och skyddsombud', nar: 'Första vardagen i månaden, bara när något är dags', omrade: 'Arbetsmiljö' },
  { typ: 'larmplats_nej', namn: 'Ambulansen kommer inte fram', vem: 'Admin', nar: 'När någon svarat Nej vid en larmplats', omrade: 'Arbetsmiljö' },

  // Kalibrering
  { typ: 'kalib_matdon', namn: 'Kolla klave och måttband', vem: 'Maskinens förare', nar: 'En gång i kvartalet, vardag från 07', omrade: 'Kalibrering' },
  { typ: 'kalib_vader', namn: 'Vädret har slagit om', vem: 'Maskinens förare och maskinen', nar: 'På morgonen när föraren startar', omrade: 'Kalibrering' },

  // Maskinen
  { typ: 'maskin_kod_val', namn: 'Välj din kod för maskinen', vem: 'Personen (bara telefonen)', nar: 'När hen trycker på sitt namn i maskinen utan kod', omrade: 'Maskinen' },
  { typ: 'maskin_kod_spar', namn: 'Många fel koder', vem: 'Admin', nar: 'Efter 10 fel koder i rad', omrade: 'Maskinen' },
  { typ: 'hytt_fara', namn: 'Fara nära maskinen', vem: 'Maskinen (Windows-notis)', nar: 'När appen inte är framme och maskinen närmar sig en fara', omrade: 'Maskinen', inteILista: true },
  { typ: 'hytt_gps', namn: 'GPS saknas', vem: 'Maskinen (Windows-notis)', nar: 'Ingen GPS på 30 sekunder när appen inte är framme', omrade: 'Maskinen', inteILista: true },

  // Importen
  { typ: 'import_larm', namn: 'Importen fungerar inte', vem: 'Admin', nar: 'Var 15:e minut tills det är lagat', omrade: 'Importen' },
  { typ: 'db_fel', namn: 'Databasen svarar fel', vem: 'Admin', nar: 'En gång per dag när en sida får fel från databasen flera gånger', omrade: 'Importen' },
  { typ: 'import_ok', namn: 'Importen fungerar igen', vem: 'Admin', nar: 'När felet är borta', omrade: 'Importen' },

  // Säker hemkomst
  { typ: 'hemkomst_larm', namn: 'Inte hemma i tid', vem: 'Admin och mottagarna föraren valt', nar: 'När ingen tryckt Jag är hemma i tid', omrade: 'Säker hemkomst' },
  { typ: 'hemkomst_hemma', namn: 'Larmet är över', vem: 'Samma som fick larmet', nar: 'När föraren svarat efter larmet', omrade: 'Säker hemkomst' },

  // Fordon och avtal
  { typ: 'fordon_pamin', namn: 'Besiktning närmar sig', vem: 'Admin', nar: '30, 7 och 0 dagar före', omrade: 'Fordon och avtal' },
  { typ: 'avtal_pamin', namn: 'Avtal går ut', vem: 'Admin', nar: '30, 7 och 0 dagar före', omrade: 'Fordon och avtal' },

  // Egenkontroll och inventarier
  { typ: 'egenkontroll_stickprov', namn: 'Månadens stickprov', vem: 'Martin', nar: 'Den 1:a kl 07', omrade: 'Egenkontroll och inventarier' },
  { typ: 'egenkontroll_bild', namn: 'Bild från egenkontrollen', vem: 'Föraren som körde där', nar: 'När admin skickar bilden', omrade: 'Egenkontroll och inventarier' },
  { typ: 'inventarie_under_min', namn: 'Börjar ta slut', vem: 'Admin', nar: 'När något går under sitt minsta antal', omrade: 'Egenkontroll och inventarier' },
]

export type KatalogGrupp = { omrade: KatalogOmrade; poster: KatalogPost[] }

export function katalogGrupper(): KatalogGrupp[] {
  return OMRADEN.map(omrade => ({ omrade, poster: KATALOG.filter(p => p.omrade === omrade) })).filter(g => g.poster.length > 0)
}

/** Namnet på en notistyp, för listan. Okänd typ = typen som den står. */
export function katalogNamn(typ: string): string {
  return KATALOG.find(p => p.typ === typ)?.namn ?? typ
}
