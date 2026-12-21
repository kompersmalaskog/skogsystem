// Notiser — det man själv fått de senaste 30 dagarna (Martin 2026-12-21: "öppnar man notisen så försvinner den").
// Ren logik: vilka rader som syns, i vilken ordning, och all text. Servern läser, sidan ritar.
//
// Regler:
//   - Bara mina egna notiser, de senaste VISA_DAGAR dagarna, nyast först.
//   - Notiser i samma grupp (importlarmet: "fungerar inte" / "fungerar igen") är EN rad: den senaste. Annars dränks
//     ett besked av tjugo filnotiser.
//   - Ett besked till förarna (Info › Till förarna) ligger kvar också efter Uppfattat — då som läst.
//   - Oläst = inte öppnad (beskeden: inte Uppfattat). Räknaren på startsidan är antalet olästa.

import { dagStockholm, dagarTill, tidText } from '@/lib/info/vy'

export const VISA_DAGAR = 30

export type Notis = {
  /** 'inkorg:<uuid>' eller 'utskick:<uuid>'. */
  id: string
  typ: string
  titel: string
  text: string
  /** Var ett tryck leder. null = texten är hela notisen (visas i ett ark). */
  url: string | null
  grupp: string | null
  skapad_at: string
  oppnad_at: string | null
}

export type NotisRad = Notis & { tid: string; olast: boolean }
export type NotisGrupp = { nyckel: 'idag' | 'igar' | 'tidigare'; rubrik: string; rader: NotisRad[] }
export type NotisVy = { olasta: number; grupper: NotisGrupp[]; tom: boolean }

/** Grupp för en notistyp: notiser med samma grupp visas som EN rad (den senaste). */
export function grupperFor(typ: string): string | null {
  if (typ === 'import_larm' || typ === 'import_ok') return 'import'
  return null
}

/** Ett tryck: till en sida i appen, eller (url saknas / är bara startsidan) hela texten i ett ark. */
export function leder(n: Pick<Notis, 'url'>): 'sida' | 'ark' {
  const u = n.url?.trim()
  if (!u || u === '/' || !u.startsWith('/') || u.startsWith('//')) return 'ark'
  return 'sida'
}

export function byggNotisVy(notiser: Notis[], nu: Date = new Date()): NotisVy {
  const idag = dagStockholm(nu.toISOString())
  const grans = nu.getTime() - VISA_DAGAR * 86_400_000
  const sorterade = notiser
    .filter(n => Date.parse(n.skapad_at) >= grans)
    .sort((a, b) => b.skapad_at.localeCompare(a.skapad_at))
  const sedda = new Set<string>()
  const rader: NotisRad[] = []
  for (const n of sorterade) {
    if (n.grupp) {
      if (sedda.has(n.grupp)) continue
      sedda.add(n.grupp)
    }
    rader.push({ ...n, tid: tidText(n.skapad_at, idag), olast: n.oppnad_at == null })
  }
  const grupper: NotisGrupp[] = [
    { nyckel: 'idag', rubrik: 'Idag', rader: [] },
    { nyckel: 'igar', rubrik: 'Igår', rader: [] },
    { nyckel: 'tidigare', rubrik: 'Tidigare', rader: [] },
  ]
  for (const r of rader) {
    const n = dagarTill(dagStockholm(r.skapad_at), idag)
    grupper[n >= 0 ? 0 : n === -1 ? 1 : 2].rader.push(r)
  }
  return {
    olasta: rader.filter(r => r.olast).length,
    grupper: grupper.filter(g => g.rader.length > 0),
    tom: rader.length === 0,
  }
}

/** Raden på startsidan och rubriken på sidan. */
export function olastaText(n: number): string {
  if (n === 0) return 'Inga nya'
  return n === 1 ? '1 ny' : `${n} nya`
}
