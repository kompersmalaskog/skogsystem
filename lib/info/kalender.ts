// Info — kalendern överst (Martin 2026-12-01: "en kalender också för hela månaden med veckor och datum").
// Ren logik: veckoraden, månaden med veckonummer, och vilka dagar som har något (prickarna).
// Vyn ritar bara. Alla datum är 'YYYY-MM-DD' i svensk tid och räknas på UTC-middag, så sommartid aldrig flyttar en dag.

import { synlig, type InfoRad } from './vy'

const MANAD_LANG = ['Januari', 'Februari', 'Mars', 'April', 'Maj', 'Juni', 'Juli', 'Augusti', 'September', 'Oktober', 'November', 'December']
export const VECKODAG_KORT = ['M', 'T', 'O', 'T', 'F', 'L', 'S'] as const

function tillDatum(dag: string): Date {
  const [a, m, d] = dag.split('-').map(Number)
  return new Date(Date.UTC(a, m - 1, d, 12))
}

function tillDag(d: Date): string {
  return d.toISOString().slice(0, 10)
}

export function laggTillDagar(dag: string, n: number): string {
  const d = tillDatum(dag)
  d.setUTCDate(d.getUTCDate() + n)
  return tillDag(d)
}

/** 0 = måndag … 6 = söndag. */
export function veckodagIndex(dag: string): number {
  return (tillDatum(dag).getUTCDay() + 6) % 7
}

export function mandag(dag: string): string {
  return laggTillDagar(dag, -veckodagIndex(dag))
}

/** ISO-veckonummer (svenska veckor). */
export function veckonummer(dag: string): number {
  const d = tillDatum(dag)
  const torsdag = new Date(d)
  torsdag.setUTCDate(d.getUTCDate() + 3 - veckodagIndex(dag))
  const forstaJan = Date.UTC(torsdag.getUTCFullYear(), 0, 1, 12)
  return 1 + Math.floor((torsdag.getTime() - forstaJan) / (7 * 86_400_000))
}

export type KalenderDag = {
  dag: string
  nummer: number
  /** Dagen har något (en prick under). */
  prick: boolean
  idag: boolean
  vald: boolean
  /** Före idag — dämpad och går inte att välja (där finns inget att visa). */
  passerad: boolean
  helg: boolean
}

export type Vecka = { vecka: number; dagar: (KalenderDag | null)[] }

/** Dagarna med något: varje synlig rad med datum, på sin dag. En försenad att göra står på idag. */
export function prickDagar(rader: InfoRad[], idag: string): Set<string> {
  const s = new Set<string>()
  for (const r of rader) {
    if (!synlig(r, idag)) continue
    if (r.dag != null) s.add(r.dag < idag ? idag : r.dag)
  }
  return s
}

function kalenderDag(dag: string, idag: string, prickar: ReadonlySet<string>, vald: string | null): KalenderDag {
  return {
    dag,
    nummer: tillDatum(dag).getUTCDate(),
    prick: prickar.has(dag),
    idag: dag === idag,
    vald: dag === vald,
    passerad: dag < idag,
    helg: veckodagIndex(dag) >= 5,
  }
}

/** En vecka (mån–sön) som innehåller `dag`. */
export function veckaFor(dag: string, idag: string, prickar: ReadonlySet<string>, vald: string | null): Vecka {
  const m = mandag(dag)
  return { vecka: veckonummer(m), dagar: Array.from({ length: 7 }, (_, i) => kalenderDag(laggTillDagar(m, i), idag, prickar, vald)) }
}

/** Månaden som rader av veckor. Dagar utanför månaden är null (tomma rutor, som i iPhones Kalender). */
export function manad(ar: number, manadIndex: number, idag: string, prickar: ReadonlySet<string>, vald: string | null): Vecka[] {
  const forsta = tillDag(new Date(Date.UTC(ar, manadIndex, 1, 12)))
  const antal = new Date(Date.UTC(ar, manadIndex + 1, 0, 12)).getUTCDate()
  const veckor: Vecka[] = []
  let m = mandag(forsta)
  while (true) {
    const dagar = Array.from({ length: 7 }, (_, i) => {
      const d = laggTillDagar(m, i)
      const [a, mm] = d.split('-').map(Number)
      return a === ar && mm - 1 === manadIndex ? kalenderDag(d, idag, prickar, vald) : null
    })
    if (dagar.every(d => d == null)) break
    veckor.push({ vecka: veckonummer(m), dagar })
    m = laggTillDagar(m, 7)
    if (m > tillDag(new Date(Date.UTC(ar, manadIndex, antal, 12)))) break
  }
  return veckor
}

/** "December 2026". */
export function manadRubrik(ar: number, manadIndex: number): string {
  return `${MANAD_LANG[manadIndex]} ${ar}`
}

/** Månaden före/efter: [år, månadsindex]. */
export function stegaManad(ar: number, manadIndex: number, steg: number): [number, number] {
  const t = ar * 12 + manadIndex + steg
  return [Math.floor(t / 12), ((t % 12) + 12) % 12]
}

/** År och månad för en dag. */
export function arManad(dag: string): [number, number] {
  const [a, m] = dag.split('-').map(Number)
  return [a, m - 1]
}
