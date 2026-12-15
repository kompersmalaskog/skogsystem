// Statusraderna i meta_datahalsa_status — en rad per kontroll, två skribenter:
//
//   'import_live'  DATABASEN: pg_cron-jobbet 'import-larm' kör import_larm_kontroll() var 15:e minut.
//                  Svarar på "fungerar importen just nu?".
//   övriga rader   IMPORTDATORN: gap_check.py. Kontroller som bara den kan göra (filerna i Behandlade
//                  och Inkommande, koden som kör). Samlingsraden 'gap_check' skrivs inte längre.
//
// Här finns ALL text och alla regler för hur raderna visas; komponenterna ritar bara.
// Vad som räknas som ett FEL NU (och därmed står i Datahälsas svar) avgörs i ./felNu.
// Rena funktioner: tiden kommer in som argument, så samma rad ger samma svar i test och i vyn.

export type StatusRad = {
  id: string
  kordTid: string | null         // ISO
  status: string                 // 'OK' | 'LARM' | 'OKÄND' …
  larmAntal: number
  sammanfattning: string | null
}

export const IMPORT_LIVE = 'import_live'
/** Samlingsraden som gap_check.py skrev förr. Visas aldrig, också om den ligger kvar i tabellen. */
export const GAMMAL_SAMLINGSRAD = 'gap_check'

/** Jobbet går var 15:e minut. Tre missade körningar = kontrollen står still, och då är ett grönt svar inte längre sant. */
export const IMPORT_LIVE_GAMMAL_MIN = 45

export type ImportLiveLage = 'ok' | 'larm' | 'gammal' | 'okand' | 'saknas'

export type ImportLiveVy = {
  lage: ImportLiveLage
  /** Svaret i ord. Färgen förstärker bara. */
  rubrik: string
  /** Under rubriken: vid larm en rad per problem, annars högst en förklarande rad. */
  rader: string[]
  /** "Senast kontrollerad 11:00" — null när ingen kontroll finns. */
  kontrollerad: string | null
  /** Sann när kontrollen är äldre än IMPORT_LIVE_GAMMAL_MIN (texten ska då sticka ut). */
  kontrollGammal: boolean
}

const MANADER = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec']

/** Datum och klockslag i svensk tid, oavsett enhetens tidszon. */
function svenskTid(ms: number): { dag: string; kl: string } {
  const delar = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Stockholm', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(new Date(ms))
  const v = (typ: string) => delar.find((d) => d.type === typ)?.value ?? ''
  return { dag: `${v('year')}-${v('month')}-${v('day')}`, kl: `${v('hour')}:${v('minute')}` }
}

/** "11:00" samma dag, "i går 16:09" dagen före, annars "22 nov 20:02". */
export function narText(iso: string | null, nu: number): string | null {
  if (!iso) return null
  const ms = Date.parse(iso)
  if (!Number.isFinite(ms)) return null
  const t = svenskTid(ms)
  if (t.dag === svenskTid(nu).dag) return t.kl
  if (t.dag === svenskTid(nu - 86_400_000).dag) return `i går ${t.kl}`
  return `${Number(t.dag.slice(8, 10))} ${MANADER[Number(t.dag.slice(5, 7)) - 1]} ${t.kl}`
}

/**
 * Sammanfattningen som rader: en rad per problem, i den ordning de står.
 * Ordet LARM och punkttecken först på raden tas bort (raden står redan under en röd rubrik), tomma rader och dubbletter likaså.
 */
export function problemRader(sammanfattning: string | null | undefined): string[] {
  const ut: string[] = []
  for (const r of String(sammanfattning ?? '').split(/\r?\n/)) {
    const rad = r.trim().replace(/^(?:[-•*·]\s*)?(?:LARM\b[\s:–—-]*)?/, '').trim()
    if (rad && !ut.includes(rad)) ut.push(rad)
  }
  return ut
}

const OK_RUBRIK = 'Importen fungerar'

export function importLiveVy(rad: StatusRad | null, nu: number): ImportLiveVy {
  if (!rad) {
    return {
      lage: 'saknas', rubrik: 'Importen har inte kontrollerats än',
      rader: ['Kontrollen körs i databasen var 15:e minut. Första svaret kommer inom en kvart.'],
      kontrollerad: null, kontrollGammal: false,
    }
  }
  const ms = rad.kordTid ? Date.parse(rad.kordTid) : NaN
  const gammal = !Number.isFinite(ms) || nu - ms > IMPORT_LIVE_GAMMAL_MIN * 60_000
  const nar = narText(rad.kordTid, nu)
  const kontrollerad = nar ? `Senast kontrollerad ${nar}` : null
  const rader = problemRader(rad.sammanfattning)

  if (rad.status === 'LARM') {
    // Ett larm står kvar också när kontrollen blivit gammal: det senaste vi vet är att något var fel.
    return {
      lage: 'larm', rubrik: 'Importen felar',
      rader: rader.length > 0 ? rader : ['Kontrollen larmar men säger inte varför.'],
      kontrollerad, kontrollGammal: gammal,
    }
  }
  if (gammal) {
    // Aldrig grönt på en kontroll som slutat köra — "fungerar" vore då en gissning.
    return {
      lage: 'gammal', rubrik: 'Importen kontrolleras inte',
      rader: ['Kontrollen ska köra var 15:e minut men har stannat.'],
      kontrollerad, kontrollGammal: true,
    }
  }
  if (rad.status === 'OK') {
    // Databasens text börjar med samma ord som rubriken ("Importen fungerar. Senaste fil …") — säg det en gång.
    const resten = rader.map((r) => r.replace(/^Importen fungerar\.?\s*/i, '').trim()).filter(Boolean)
    return { lage: 'ok', rubrik: OK_RUBRIK, rader: resten, kontrollerad, kontrollGammal: false }
  }
  return { lage: 'okand', rubrik: 'Importen kunde inte kontrolleras', rader, kontrollerad, kontrollGammal: false }
}

// ── Kontrollerna från importdatorn ──

/**
 * Namn och svar i klartext, fast ordning. `larm` är vad som är fel i vanlig svenska, `okand` vad det betyder att kontrollen inte gick
 * att köra — raden som står i svaret (Martin 2026-12-09: "så ett barn förstår direkt"). Importdatorns egen text (HTTP 500, git status …)
 * står aldrig i svaret, bara bakom "Visa detaljer" i kortet. En rad med okänt id visas sist under sitt id, så en ny kontroll syns utan kodändring.
 */
export const KONTROLLER: readonly { id: string; namn: string; larm: string; okand: string }[] = [
  { id: 'fakt_tid_mot_mom', namn: 'Maskintid mot maskinfilerna', larm: 'Maskintiden stämmer inte med maskinfilerna', okand: 'Maskintiden kunde inte jämföras med filerna' },
  { id: 'stammar_utan_stockar', namn: 'Stammar utan stockar', larm: 'Några stammar saknar stockar', okand: 'Stammarna kunde inte kontrolleras' },
  { id: 'fakt_sortiment_mot_stock', namn: 'Sortiment mot stockarna', larm: 'Sortimentet stämmer inte med stockarna', okand: 'Sortimentet kunde inte kontrolleras' },
  { id: 'inkommande_ko', namn: 'Kön i Inkommande', larm: 'Filer har fastnat i kön', okand: 'Kön kunde inte kontrolleras' },
  { id: 'parkerade_filer', namn: 'Parkerade filer', larm: 'Filer väntar i en parkeringsmapp', okand: 'Parkeringsmapparna kunde inte kontrolleras' },
  { id: 'deploy_drift', namn: 'Importkoden på datorn', larm: 'Importdatorn kör inte samma kod som appen', okand: 'Importkoden kunde inte kontrolleras' },
]

export type KontrollLage = 'ok' | 'larm' | 'okand'
export type KontrollVy = {
  id: string; namn: string; lage: KontrollLage; larmAntal: number
  /** Vad som är fel i vanlig svenska. null när kontrollen är OK. */
  klartext: string | null
  /** Importdatorns egen text, en rad per problem. Bara för "Visa detaljer". */
  rader: string[]
}

const kontrollLage = (status: string): KontrollLage => (status === 'OK' ? 'ok' : status === 'LARM' ? 'larm' : 'okand')

/**
 * En lös fil i drift-katalogen som inte är kod (backup, logg) kör ingenting. gap_check.py filtrerar dem sedan 2026-12-09
 * (`smutsiga_rader`), men datorn kör den gamla versionen tills deploy_import.ps1 körts — samma regel här, så larmet inte står kvar
 * i väntan på det. Raden "working tree i drift är smutsigt (?? .env.local.bak-20261203)" räknas bara om någon fil i den är kod
 * eller en ändrad spårad fil.
 */
export function arOfarligSmutsRad(rad: string): boolean {
  const m = /working tree i drift är smutsigt \(([^)]*)\)/.exec(rad)
  if (!m) return false
  const poster = m[1].split(',').map((p) => p.trim()).filter(Boolean)
  return poster.length > 0 && poster.every((p) => p.startsWith('??') && !/\.(py|ps1|ts|js)"?$/i.test(p.replace(/^\?\?\s*/, '')))
}

/**
 * Kontroller som molnet kör (pg_cron datahalsa_siffror_kontroll, varje timme, migration 20261209102106).
 * De hör till "Stämmer siffrorna?", inte till importdatorns kort, och räknas inte när vi frågar om datorn har kört.
 */
export const MOLNKONTROLLER: readonly string[] = ['stammar_utan_stockar', 'fakt_sortiment_mot_stock']
/** Molnet kör varje timme. Tre missade körningar = kontrollen står still. */
export const MOLNKONTROLLER_GAMLA_TIM = 3

/** Molnets kontroller, i fast ordning. */
export function molnKontrollRader(alla: readonly StatusRad[]): KontrollVy[] {
  return kontrollVyer(alla.filter((r) => MOLNKONTROLLER.includes(r.id)))
}

/** Senaste körningen bland molnets kontroller. */
export function molnKontrollerSenastKord(alla: readonly StatusRad[]): string | null {
  return senastKord(alla.filter((r) => MOLNKONTROLLER.includes(r.id)))
}

/** Importdatorns kontroller i fast ordning. import_live, den gamla samlingsraden och molnets kontroller hör inte hit. */
export function kontrollRader(alla: readonly StatusRad[]): KontrollVy[] {
  return kontrollVyer(alla.filter((r) => !MOLNKONTROLLER.includes(r.id)))
}

function kontrollVyer(alla: readonly StatusRad[]): KontrollVy[] {
  const kvar = alla.filter((r) => r.id !== IMPORT_LIVE && r.id !== GAMMAL_SAMLINGSRAD)
  const kanda = KONTROLLER.flatMap((k) => {
    const rad = kvar.find((r) => r.id === k.id)
    return rad ? [{ rad, k }] : []
  })
  const okanda = kvar.filter((r) => !KONTROLLER.some((k) => k.id === r.id)).sort((a, b) => a.id.localeCompare(b.id))
    .map((rad) => ({ rad, k: { id: rad.id, namn: rad.id, larm: `${rad.id} larmar`, okand: `${rad.id} kunde inte kontrolleras` } }))
  return [...kanda, ...okanda].map(({ rad, k }) => {
    let lage = kontrollLage(rad.status)
    let rader = lage === 'ok' ? [] : problemRader(rad.sammanfattning)
    let larmAntal = rad.larmAntal
    if (rad.id === 'deploy_drift' && lage === 'larm') {
      const kvarRader = rader.filter((r) => !arOfarligSmutsRad(r))
      if (kvarRader.length === 0) { lage = 'ok'; rader = []; larmAntal = 0 } else { rader = kvarRader; larmAntal = kvarRader.length }
    }
    return { id: rad.id, namn: k.namn, lage, larmAntal, klartext: lage === 'larm' ? k.larm : lage === 'okand' ? k.okand : null, rader }
  })
}

/** Senaste körningen bland importdatorns kontroller (de skrivs i samma körning). */
export function kontrollerSenastKord(alla: readonly StatusRad[]): string | null {
  return senastKord(alla.filter((r) => !MOLNKONTROLLER.includes(r.id)))
}

function senastKord(alla: readonly StatusRad[]): string | null {
  let bast: string | null = null
  for (const r of alla) {
    if (r.id === IMPORT_LIVE || r.id === GAMMAL_SAMLINGSRAD || !r.kordTid) continue
    if (!bast || Date.parse(r.kordTid) > Date.parse(bast)) bast = r.kordTid
  }
  return bast
}
