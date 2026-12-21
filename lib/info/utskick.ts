// Info › Till förarna — ett besked från admin till alla (eller skördare/skotare). Ren logik: vem som får det, och
// all text admin och föraren ser. Martin 2026-11-30: "kan man ha en kanal för alla medarbetare också om man ska ut
// med info så alla får samma info samtidigt".
//
// Regler:
//   - Mottagarna avgörs NÄR beskedet skickas och sparas (frysta) — "5 av 7 har sett" räknas alltid mot samma 7.
//   - Mottagare = aktiva förare och admin, utom den som skickar. Skördare/Skotare = typen på personens maskin
//     (dim_maskin.maskin_typ: Harvester/Forwarder). En person utan maskin får bara "Alla".
//   - Att se = att trycka Uppfattat. Bara läsa räknas inte (föraren ska ha tagit in det).
//   - Admin ser besked från de senaste 7 dagarna (VISA_DAGAR).

import { tidText } from './vy'

export type Grupp = 'alla' | 'skordare' | 'skotare'

export const GRUPPER: [Grupp, string][] = [['alla', 'Alla'], ['skordare', 'Skördare'], ['skotare', 'Skotare']]

export const VISA_DAGAR = 7

export type MottagarKandidat = {
  id: string
  namn: string
  roll: string | null
  aktiv: boolean | null
  maskin_typ: string | null
}

/** Vilka som får beskedet. Ordning: namn. */
export function valjMottagare(personer: MottagarKandidat[], grupp: Grupp, avsandareId: string): MottagarKandidat[] {
  return personer
    .filter(p => p.aktiv === true && (p.roll === 'forare' || p.roll === 'admin') && p.id !== avsandareId)
    .filter(p => grupp === 'alla'
      || (grupp === 'skordare' && p.maskin_typ === 'Harvester')
      || (grupp === 'skotare' && p.maskin_typ === 'Forwarder'))
    .sort((a, b) => a.namn.localeCompare(b.namn, 'sv'))
}

/** "Alla förare (6)" — det som står i arket innan man skickar. */
export function gruppText(grupp: Grupp, antal: number): string {
  const ord = grupp === 'alla' ? 'Alla' : grupp === 'skordare' ? 'Alla på skördarna' : 'Alla på skotarna'
  if (antal === 0) return `${ord} – ingen att skicka till`
  return `${ord} · ${antal} ${antal === 1 ? 'person' : 'personer'} får en notis direkt`
}

export type UtskickMottagare = {
  medarbetare_id: string
  namn: string
  telefon: string | null
  uppfattat_at: string | null
  paminnd_at: string | null
  /** Har personen en telefon som tar emot notiser? null = gick inte att läsa (då säger vyn ingenting). */
  harNotis?: boolean | null
}

export type Utskick = {
  id: string
  text: string
  grupp: Grupp
  skapad_av: string
  skapad_at: string
  mottagare: UtskickMottagare[]
}

export type UtskickVy = {
  id: string
  titel: string
  /** "Martin · 14:05 · 5 av 7 har sett" */
  under: string
  ton: 'orange' | 'gron'
  alla: boolean
  kanTaBort: boolean
  sett: { id: string; namn: string; tid: string }[]
  inteSett: { id: string; namn: string; telefon: string | null; paminnd: string | null; ingenNotis: boolean }[]
}

function fornamn(namn: string): string {
  return namn.trim().split(/\s+/)[0] || 'Okänd'
}

export function settText(sett: number, totalt: number): string {
  if (totalt === 0) return 'Ingen mottagare'
  if (sett === totalt) return totalt === 1 ? 'Har sett' : 'Alla har sett'
  return `${sett} av ${totalt} har sett`
}

export function utskickVy(u: Utskick, jagId: string, namnPa: (id: string) => string, idag: string): UtskickVy {
  const sett = u.mottagare.filter(m => m.uppfattat_at)
    .sort((a, b) => a.uppfattat_at!.localeCompare(b.uppfattat_at!))
    .map(m => ({ id: m.medarbetare_id, namn: fornamn(m.namn), tid: tidText(m.uppfattat_at!, idag) }))
  const inteSett = u.mottagare.filter(m => !m.uppfattat_at)
    .sort((a, b) => a.namn.localeCompare(b.namn, 'sv'))
    .map(m => ({ id: m.medarbetare_id, namn: fornamn(m.namn), telefon: m.telefon, paminnd: m.paminnd_at ? tidText(m.paminnd_at, idag) : null, ingenNotis: m.harNotis === false }))
  const totalt = u.mottagare.length
  const alla = sett.length === totalt
  const fran = u.skapad_av === jagId ? 'Du' : namnPa(u.skapad_av)
  return {
    id: u.id,
    titel: u.text,
    under: `${fran} · ${tidText(u.skapad_at, idag)} · ${settText(sett.length, totalt)}`,
    ton: alla ? 'gron' : 'orange',
    alla,
    kanTaBort: u.skapad_av === jagId,
    sett,
    inteSett,
  }
}

/** Notisen till föraren: rubrik = avsändarens förnamn, text = beskedet. */
export function utskickNotis(text: string, franNamn: string, paminnelse = false): { title: string; body: string } {
  return { title: paminnelse ? `Påminnelse från ${franNamn}` : franNamn, body: text }
}

/** Det föraren ser överst på startsidan. */
export type MittUtskick = { id: string; text: string; fran: string; skapad_at: string }

export function mittUtskickUnder(u: MittUtskick, idag: string): string {
  return `Från ${u.fran} · ${tidText(u.skapad_at, idag)}`
}
