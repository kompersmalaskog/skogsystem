/**
 * VEM KÖRDE VAR — lagret "Förare" i egenkontrollens runda (2026-12-06, Martin: "så man vet vilken som ska göra det bättre eller
 * vilken som gjort det jävligt bra").
 *
 * Hyttspåret säger var och när maskinen körde, Opti säger vem som satt i den (`egenkontroll_forarspar`: förarpassen per maskin och
 * schemats förare per dag som reserv). Här delas varje dags spår punkt för punkt efter föraren och ritas som en linje per förare.
 *
 * Regler (samma som `opti_forare` i databasen):
 *  1. Passet på maskinen som täcker punktens tid — det senast påbörjade vinner när två överlappar. Ett pass utan kopplad
 *     Opti-profil vinner också, men ger "Okänd förare" (vi gissar aldrig vem som satt där).
 *  2. Inget pass: schemats förare för maskinen den dagen.
 *  3. Annars "Okänd förare".
 *
 * ENDAST RITNING: linjerna går genom `korsparLinjer` (samma kedja som rollspåren). Inget här räknas om till ett mått.
 */
import { korsparLinjer } from '@/lib/korspar'
import { DELFARG, FARG } from '@/lib/design/tokens'

export type ForarPass = { maskin_id: string; fran: string; till: string; forare_id: string | null; namn: string | null }
export type ForarDag = { maskin_id: string; datum: string; forare_id: string; namn: string | null }
export type ForarSvar = { pass: ForarPass[]; dag: ForarDag[] }

export type SparRad = {
  maskin_id: string | null
  roll: string
  datum: string
  points: { lat: number; lng: number; tid: string }[]
}

export const OKAND = 'okand'
export const OKAND_NAMN = 'Okänd förare'

export type ForarLinje = { nyckel: string; linje: [number, number][] }

export type ForarForklaring = {
  nyckel: string
  namn: string
  farg: string
  /** "Elefant 26 · 17–20 nov" */
  text: string
}

export type ForarLager = { linjer: (ForarLinje & { namn: string; farg: string; text: string })[]; forklaring: ForarForklaring[] }

type Vem = { nyckel: string; namn: string }

function tidMs(s: string): number {
  const t = Date.parse(s)
  return Number.isFinite(t) ? t : NaN
}

/** Vem körde maskinen vid tiden — regel 1–3 ovan. */
export function vemKorde(svar: ForarSvar, maskinId: string, datum: string, tid: string): Vem {
  const t = tidMs(tid)
  if (Number.isFinite(t)) {
    let bast: ForarPass | null = null
    let bastFran = -Infinity
    for (const p of svar.pass) {
      if (p.maskin_id !== maskinId) continue
      const fran = tidMs(p.fran)
      const till = tidMs(p.till)
      if (!(t >= fran && t <= till)) continue
      if (fran >= bastFran) { bast = p; bastFran = fran }
    }
    if (bast) {
      return bast.forare_id ? { nyckel: bast.forare_id, namn: bast.namn || OKAND_NAMN } : { nyckel: OKAND, namn: OKAND_NAMN }
    }
  }
  const d = svar.dag.find((x) => x.maskin_id === maskinId && x.datum === datum)
  if (d) return { nyckel: d.forare_id, namn: d.namn || OKAND_NAMN }
  return { nyckel: OKAND, namn: OKAND_NAMN }
}

const MANAD = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec']

/** "17–20 nov", "3 nov", "30 okt – 2 nov". Datumen är svenska dagar (hyttspar.datum). */
export function periodText(datum: string[]): string {
  const d = [...new Set(datum)].sort()
  if (d.length === 0) return ''
  const del = (s: string) => { const [, m, dd] = s.split('-'); return { m: Number(m) - 1, d: Number(dd) } }
  const a = del(d[0]), b = del(d[d.length - 1])
  if (d.length === 1) return `${a.d} ${MANAD[a.m]}`
  if (a.m === b.m) return `${a.d}–${b.d} ${MANAD[b.m]}`
  return `${a.d} ${MANAD[a.m]} – ${b.d} ${MANAD[b.m]}`
}

/**
 * Delar spåren per förare och ger linjer + förklaring. Färg per förare i den ordning de först körde (DELFARG); okänd är grå.
 * En förarväxling mitt i en dag bryter linjen; skarvpunkten tas med i nästa förares bit så det inte blir en lucka.
 */
export function delaPerForare(rader: SparRad[], svar: ForarSvar, maskinNamn: Record<string, string>): ForarLager {
  const sorterade = [...rader]
    .filter((r) => r.maskin_id && (r.roll === 'skordare' || r.roll === 'skotare') && Array.isArray(r.points))
    .sort((a, b) => (a.datum < b.datum ? -1 : a.datum > b.datum ? 1 : 0))

  const ordning: string[] = []
  const namn = new Map<string, string>()
  const maskiner = new Map<string, Set<string>>()
  const dagar = new Map<string, string[]>()
  const bitar: ForarLinje[] = []

  for (const rad of sorterade) {
    const maskin = rad.maskin_id as string
    const punkter = rad.points.filter((p) => p && Number.isFinite(p.lat) && Number.isFinite(p.lng))
    let bit: typeof punkter = []
    let nu: Vem | null = null
    const slut = () => {
      if (nu && bit.length >= 2) for (const l of korsparLinjer(bit)) bitar.push({ nyckel: nu.nyckel, linje: l })
    }
    for (const p of punkter) {
      const vem = vemKorde(svar, maskin, rad.datum, p.tid)
      if (!nu || vem.nyckel !== nu.nyckel) {
        const skarv = bit.length ? bit[bit.length - 1] : null
        slut()
        bit = skarv ? [skarv] : []
        nu = vem
        if (!namn.has(vem.nyckel)) { namn.set(vem.nyckel, vem.namn); ordning.push(vem.nyckel) }
        if (!maskiner.has(vem.nyckel)) maskiner.set(vem.nyckel, new Set())
        if (!dagar.has(vem.nyckel)) dagar.set(vem.nyckel, [])
      }
      maskiner.get(vem.nyckel)!.add(maskinNamn[maskin] || 'Okänd maskin')
      dagar.get(vem.nyckel)!.push(rad.datum)
      bit.push(p)
    }
    slut()
  }

  // Bara förare som faktiskt fick en ritad linje står i förklaringen.
  const harLinje = new Set(bitar.map((b) => b.nyckel))
  const kanda = ordning.filter((k) => k !== OKAND && harLinje.has(k))
  const farg = new Map<string, string>()
  kanda.forEach((k, i) => farg.set(k, DELFARG[i % DELFARG.length]))
  farg.set(OKAND, FARG.text3)

  const forklaring: ForarForklaring[] = [...kanda, ...(harLinje.has(OKAND) ? [OKAND] : [])].map((k) => ({
    nyckel: k,
    namn: namn.get(k) || OKAND_NAMN,
    farg: farg.get(k) as string,
    text: [[...(maskiner.get(k) ?? [])].join(', '), periodText(dagar.get(k) ?? [])].filter(Boolean).join(' · '),
  }))
  const perNyckel = new Map(forklaring.map((f) => [f.nyckel, f]))
  return {
    linjer: bitar.map((b) => {
      const f = perNyckel.get(b.nyckel) as ForarForklaring
      return { ...b, namn: f.namn, farg: f.farg, text: f.text }
    }),
    forklaring,
  }
}

// ── KARTAN ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
export const FORARE_KALLA = 'ek-forare'
export const FORARE_LAGER = { kant: 'ek-forare-kant', linje: 'ek-forare-linje', namn: 'ek-forare-namn' } as const
export const forareLagerIdn = (): string[] => Object.values(FORARE_LAGER)

/** GeoJSON: en LineString per bit, med förarens namn och färg. */
export function forareGeo(linjer: { linje: [number, number][]; namn: string; farg: string }[]) {
  return {
    type: 'FeatureCollection' as const,
    features: linjer.filter((l) => l.linje.length >= 2).map((l) => ({
      type: 'Feature' as const,
      properties: { namn: l.namn, farg: l.farg },
      geometry: { type: 'LineString' as const, coordinates: l.linje },
    })),
  }
}

/**
 * Tre lager: mörk kant, linjen i förarens färg, och NAMNET längs linjen (färg är aldrig ensam — Martin ska kunna läsa "Daniel"
 * utan att slå upp en färg). Släckta från start; sidan tänder dem med lagret "Förare".
 */
export function forareLager(): Record<string, unknown>[] {
  const av = { visibility: 'none' as const }
  return [
    {
      id: FORARE_LAGER.kant, type: 'line', source: FORARE_KALLA,
      layout: { ...av, 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': 'rgba(0,0,0,0.85)', 'line-width': ['interpolate', ['linear'], ['zoom'], 13, 4, 17, 8] },
    },
    {
      id: FORARE_LAGER.linje, type: 'line', source: FORARE_KALLA,
      layout: { ...av, 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': ['get', 'farg'], 'line-width': ['interpolate', ['linear'], ['zoom'], 13, 2.5, 17, 5] },
    },
    {
      id: FORARE_LAGER.namn, type: 'symbol', source: FORARE_KALLA, minzoom: 15,
      layout: {
        ...av,
        'symbol-placement': 'line', 'symbol-spacing': 260,
        'text-field': ['get', 'namn'], 'text-size': 13, 'text-font': ['Open Sans Semibold'],
        'text-offset': [0, -1], 'text-max-angle': 30,
      },
      paint: { 'text-color': '#fff', 'text-halo-color': 'rgba(0,0,0,0.9)', 'text-halo-width': 1.6 },
    },
  ]
}
