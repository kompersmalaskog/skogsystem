// Info — delat block mellan admin (Martin och Joacim). Ren vymodell: ALL text, gruppering och ordning här; vyn ritar bara.
// Martin 2026-11-30: "dela på info utan att behöva ringa varandra … han sa att Daniel ska vara ledig eller du ska göra
// detta, sen glömmer jag". Därför: varje rad säger VEM som skrev den och om den andra har SETT den.
//
// Två sorter:
//   info     — ett besked på en dag ("Stefan slutar 14 idag"). Ingen ring, bockas aldrig av. Syns till och med sin dag.
//   att_gora — något som ska göras. Ring att bocka av, ev. en ansvarig. Ligger kvar (försenad) tills någon bockar av.

export type InfoTyp = 'info' | 'att_gora'

export type InfoRad = {
  id: string
  typ: InfoTyp
  text: string
  /** 'YYYY-MM-DD' eller null (bara att göra: "Inget datum"). */
  dag: string | null
  ansvarig_id: string | null
  skapad_av: string
  skapad_at: string
  klar_av: string | null
  klar_at: string | null
  sett: { medarbetare_id: string; sett_at: string }[]
}

/** En admin. `namn` = förnamnet som visas ("Joacim"). */
export type Person = { id: string; namn: string }

export type Ton = 'orange' | 'gron' | null

export type RadVy = {
  id: string
  typ: InfoTyp
  titel: string
  under: string
  /** Färgen på raden under — förstärker bara, ordet står alltid i texten. */
  ton: Ton
  /** Skriven av någon annan och inte sedd av mig före den här visningen. */
  ny: boolean
  klar: boolean
  kanTaBort: boolean
  /** Bara under "Senare": dagen till vänster på raden ("fre 4 dec"). */
  datum: string | null
}

export type GruppVy = { nyckel: string; rubrik: string; rader: RadVy[] }

export type InfoVy = {
  svar: { rubrik: string; rad: string | null }
  grupper: GruppVy[]
  /** "Joacim" — eller "de andra" när det är fler än en. Används på knappen och i arket. */
  andra: string
}

const VECKODAG = ['Söndag', 'Måndag', 'Tisdag', 'Onsdag', 'Torsdag', 'Fredag', 'Lördag']
const MANAD = ['jan', 'feb', 'mars', 'april', 'maj', 'juni', 'juli', 'aug', 'sep', 'okt', 'nov', 'dec']

function datum(dag: string): Date {
  const [a, m, d] = dag.split('-').map(Number)
  return new Date(Date.UTC(a, m - 1, d, 12))
}

function dagTillagg(dag: string, n: number): string {
  const d = datum(dag)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/** Hela dagar från `idag` till `dag` (negativt = bakåt). */
export function dagarTill(dag: string, idag: string): number {
  return Math.round((datum(dag).getTime() - datum(idag).getTime()) / 86_400_000)
}

/** "Idag", "Imorgon", "Igår", annars "Fredag 4 dec". */
const VECKODAG_KORT = ['sön', 'mån', 'tis', 'ons', 'tors', 'fre', 'lör']

/** "fre 4 dec" — dagen till vänster på en rad under Senare. */
export function kortDag(dag: string): string {
  const d = datum(dag)
  return `${VECKODAG_KORT[d.getUTCDay()]} ${d.getUTCDate()} ${MANAD[d.getUTCMonth()]}`
}

export function dagText(dag: string, idag: string): string {
  const n = dagarTill(dag, idag)
  if (n === 0) return 'Idag'
  if (n === 1) return 'Imorgon'
  if (n === -1) return 'Igår'
  const d = datum(dag)
  return `${VECKODAG[d.getUTCDay()]} ${d.getUTCDate()} ${MANAD[d.getUTCMonth()]}`
}

/** Svensk dag ('YYYY-MM-DD') för en tidpunkt. */
export function dagStockholm(iso: string): string {
  const delar = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Stockholm', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(iso))
  const del = (t: string) => delar.find(p => p.type === t)!.value
  return `${del('year')}-${del('month')}-${del('day')}`
}

/** "07:12" samma dag, "igår 16:20", annars "1 dec". */
export function tidText(iso: string, idag: string): string {
  const dag = dagStockholm(iso)
  const klocka = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm', hour: '2-digit', minute: '2-digit' }).format(new Date(iso))
  const n = dagarTill(dag, idag)
  if (n === 0) return klocka
  if (n === -1) return `igår ${klocka}`
  const d = datum(dag)
  return `${d.getUTCDate()} ${MANAD[d.getUTCMonth()]}`
}

function stor(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

/** Ska raden synas idag? Info till och med sin dag; att göra tills den bockats av (och resten av den dagen, dämpad). */
export function synlig(r: InfoRad, idag: string): boolean {
  if (r.typ === 'info') return r.dag != null && r.dag >= idag
  if (!r.klar_at) return true
  return dagStockholm(r.klar_at) === idag
}

export function byggInfoVy({ rader, jagId, personer, idag, nya, valdDag = null }: {
  rader: InfoRad[]
  jagId: string
  personer: Person[]
  idag: string
  /** Rader som var osedda av mig när vyn öppnades. */
  nya: ReadonlySet<string>
  /** Vald dag i kalendern: bara den dagens rader visas. null = allt. */
  valdDag?: string | null
}): InfoVy {
  const namn = (id: string | null) => personer.find(p => p.id === id)?.namn ?? 'Okänd'
  const andraPers = personer.filter(p => p.id !== jagId)
  const andra = andraPers.length === 1 ? andraPers[0].namn : 'de andra'

  const ansvarText = (r: InfoRad) =>
    r.ansvarig_id === jagId ? 'till dig' : r.ansvarig_id ? `till ${namn(r.ansvarig_id)}` : andraPers.length === 1 ? 'till båda' : 'till alla'

  /** Mina egna rader: har mottagarna sett den? */
  const settText = (r: InfoRad): { text: string; ton: Ton } => {
    const mottagare = andraPers.map(p => p.id)
    const sedda = r.sett.filter(s => mottagare.includes(s.medarbetare_id))
    if (mottagare.length === 0) return { text: '', ton: null }
    if (mottagare.length === 1) {
      const s = sedda[0]
      return s
        ? { text: `${andra} har sett ${tidText(s.sett_at, idag)}`, ton: 'gron' }
        : { text: `${andra} har inte sett än`, ton: 'orange' }
    }
    if (sedda.length === mottagare.length) return { text: 'Alla har sett', ton: 'gron' }
    return { text: `${sedda.length} av ${mottagare.length} har sett`, ton: 'orange' }
  }

  const radVy = (r: InfoRad): RadVy => {
    const egen = r.skapad_av === jagId
    const klar = !!r.klar_at
    const delar: string[] = []
    let ton: Ton = null

    if (klar) {
      delar.push(`Klar · ${r.klar_av === jagId ? 'du' : namn(r.klar_av)} ${tidText(r.klar_at!, idag)}`)
    } else {
      if (!egen) delar.push(`Från ${namn(r.skapad_av)}`)
      if (r.typ === 'att_gora') delar.push(ansvarText(r))
      if (r.typ === 'att_gora' && r.dag && r.dag < idag) {
        delar.push(`försenad sedan ${dagText(r.dag, idag).toLowerCase()}`)
        ton = 'orange'
      }
      // Sett-kvittot gäller det som är till någon annan — inte en påminnelse jag skrivit till mig själv.
      if (egen) {
        if (!(r.typ === 'att_gora' && r.ansvarig_id === jagId)) {
          const s = settText(r)
          if (s.text) delar.push(s.text)
          ton = ton ?? s.ton
        }
      } else {
        delar.push(tidText(r.skapad_at, idag))
      }
    }

    return {
      id: r.id,
      typ: r.typ,
      titel: r.text,
      under: stor(delar.join(' · ')),
      ton: klar ? null : ton,
      ny: !egen && nya.has(r.id),
      klar,
      kanTaBort: egen,
      datum: null,
    }
  }

  // Ordning i en grupp: besked först, sedan det som ska göras, det avbockade sist. Äldst först inom varje.
  const ordning = (r: InfoRad) => (r.klar_at ? 2 : r.typ === 'info' ? 0 : 1)
  const sortera = (a: InfoRad, b: InfoRad) => ordning(a) - ordning(b) || a.skapad_at.localeCompare(b.skapad_at)

  const vis = rader.filter(r => synlig(r, idag))
  const idagRader = vis.filter(r => r.dag != null && r.dag <= idag)
  const utan = vis.filter(r => r.dag == null)
  const framtid = vis.filter(r => r.dag != null && r.dag > idag)

  // Idag · Imorgon · Senare (med dagen på raden) · Inget datum. Väljer man en dag i kalendern visas bara den.
  const grupper: GruppVy[] = []
  const imorgon = dagTillagg(idag, 1)
  if (valdDag) {
    const radDag = (r: InfoRad) => (r.dag != null && r.dag < idag ? idag : r.dag)
    const valda = vis.filter(r => radDag(r) === valdDag)
    grupper.push({ nyckel: valdDag, rubrik: dagText(valdDag, idag), rader: valda.sort(sortera).map(radVy) })
  } else {
    const imorgonRader = framtid.filter(r => r.dag === imorgon)
    const senare = framtid.filter(r => r.dag! > imorgon)
    if (idagRader.length) grupper.push({ nyckel: 'idag', rubrik: 'Idag', rader: idagRader.sort(sortera).map(radVy) })
    if (imorgonRader.length) grupper.push({ nyckel: 'imorgon', rubrik: dagText(imorgon, idag), rader: imorgonRader.sort(sortera).map(radVy) })
    if (senare.length) {
      const s = senare.sort((a, b) => a.dag!.localeCompare(b.dag!) || sortera(a, b))
      grupper.push({ nyckel: 'senare', rubrik: 'Senare', rader: s.map(r => ({ ...radVy(r), datum: kortDag(r.dag!) })) })
    }
    if (utan.length) grupper.push({ nyckel: 'utan', rubrik: 'Inget datum', rader: utan.sort(sortera).map(radVy) })
  }

  // Svaret först: det nya från de andra, annars det jag ska göra idag.
  const nyaRader = vis.filter(r => r.skapad_av !== jagId && nya.has(r.id))
  const minaIdag = vis.filter(r =>
    r.typ === 'att_gora' && !r.klar_at && (r.ansvarig_id === jagId || r.ansvarig_id == null) && r.dag != null && r.dag <= idag).length
  const gora = `${minaIdag} att göra idag`
  let svar: InfoVy['svar']
  if (nyaRader.length > 0) {
    const fran = [...new Set(nyaRader.map(r => r.skapad_av))]
    const vem = fran.length === 1 ? ` från ${namn(fran[0])}` : ''
    svar = { rubrik: `${nyaRader.length} ${nyaRader.length === 1 ? 'ny' : 'nya'}${vem}`, rad: minaIdag > 0 ? gora : null }
  } else if (minaIdag > 0) {
    svar = { rubrik: gora, rad: null }
  } else if (vis.length === 0) {
    svar = { rubrik: 'Inget här än', rad: `Skriv här i stället för att ringa. ${stor(andra)} får en notis och du ser när det är läst.` }
  } else {
    svar = { rubrik: 'Inget nytt', rad: null }
  }

  return { svar, grupper, andra }
}

/** Notisen till de andra när någon skriver. */
export function notisText(r: { typ: InfoTyp; text: string; ansvarig_id: string | null; dag: string | null }, fran: string, mottagareId: string, idag: string): { title: string; body: string } {
  const delar: string[] = []
  if (r.typ === 'att_gora') delar.push(r.ansvarig_id === mottagareId ? 'Till dig' : r.ansvarig_id ? 'Att göra' : 'Till er båda')
  if (r.dag && r.dag !== idag) delar.push(dagText(r.dag, idag).toLowerCase())
  return { title: fran, body: delar.length ? `${r.text}\n${stor(delar.join(' · '))}` : r.text }
}
