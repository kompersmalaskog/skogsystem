import { describe, expect, it } from 'vitest'
import * as spec from '@maplibre/maplibre-gl-style-spec'
import { delaPerForare, FORARE_KALLA, forareGeo, forareLager, OKAND, periodText, vemKorde, type ForarSvar, type SparRad } from './egenkontrollForare'
import { DELFARG, FARG } from './design/tokens'

const DANIEL = 'd-1', MARTIN = 'm-1', STEFAN = 's-1'

// Facit Edestad (prod 2026-12-06): Elefant 26 (A130743) med Daniel och Martin, Giant med Stefan.
const svar: ForarSvar = {
  pass: [
    { maskin_id: 'A130743', fran: '2026-11-18T06:00:00Z', till: '2026-11-18T11:00:00Z', forare_id: DANIEL, namn: 'Daniel' },
    { maskin_id: 'A130743', fran: '2026-11-18T11:00:00Z', till: '2026-11-18T16:00:00Z', forare_id: MARTIN, namn: 'Martin' },
    { maskin_id: 'G', fran: '2026-11-03T05:00:00Z', till: '2026-11-03T15:00:00Z', forare_id: STEFAN, namn: 'Stefan' },
    { maskin_id: 'G', fran: '2026-11-04T05:00:00Z', till: '2026-11-04T15:00:00Z', forare_id: null, namn: null },
  ],
  dag: [{ maskin_id: 'G', datum: '2026-11-05', forare_id: STEFAN, namn: 'Stefan' }],
}

/** En rak linje österut, en punkt var 5:e meter, en minut isär. */
function spar(maskin: string, roll: string, datum: string, start: string, n: number, latOff = 0): SparRad {
  const t0 = Date.parse(start)
  return {
    maskin_id: maskin, roll, datum,
    points: Array.from({ length: n }, (_, i) => ({ lat: 56.23 + latOff, lng: 15.34 + i * 0.00008, tid: new Date(t0 + i * 60_000).toISOString() })),
  }
}

describe('vemKorde', () => {
  it('passet som täcker tiden', () => {
    expect(vemKorde(svar, 'A130743', '2026-11-18', '2026-11-18T08:00:00Z').namn).toBe('Daniel')
    expect(vemKorde(svar, 'A130743', '2026-11-18', '2026-11-18T13:00:00Z').namn).toBe('Martin')
  })
  it('överlapp: det senast påbörjade vinner (som opti_forare)', () => {
    expect(vemKorde(svar, 'A130743', '2026-11-18', '2026-11-18T11:00:00Z').namn).toBe('Martin')
  })
  it('pass utan kopplad profil = okänd, aldrig schemats gissning', () => {
    expect(vemKorde(svar, 'G', '2026-11-04', '2026-11-04T08:00:00Z').nyckel).toBe(OKAND)
  })
  it('inget pass: schemats förare den dagen, annars okänd', () => {
    expect(vemKorde(svar, 'G', '2026-11-05', '2026-11-05T08:00:00Z').namn).toBe('Stefan')
    expect(vemKorde(svar, 'G', '2026-11-06', '2026-11-06T08:00:00Z').nyckel).toBe(OKAND)
  })
  it('annan maskins pass räknas aldrig', () => {
    expect(vemKorde(svar, 'X', '2026-11-18', '2026-11-18T08:00:00Z').nyckel).toBe(OKAND)
  })
})

describe('periodText', () => {
  it('en dag, samma månad, över månadsskifte', () => {
    expect(periodText(['2026-11-03'])).toBe('3 nov')
    expect(periodText(['2026-11-20', '2026-11-17', '2026-11-18'])).toBe('17–20 nov')
    expect(periodText(['2026-10-30', '2026-11-02'])).toBe('30 okt – 2 nov')
  })
})

describe('delaPerForare', () => {
  const namn = { A130743: 'Elefant 26', G: 'Giant' }

  it('förarväxling mitt i dagen ger två bitar som möts (ingen lucka)', () => {
    const r = delaPerForare([spar('A130743', 'skotare', '2026-11-18', '2026-11-18T10:30:00Z', 60)], svar, namn)
    const d = r.linjer.filter((l) => l.namn === 'Daniel')
    const m = r.linjer.filter((l) => l.namn === 'Martin')
    expect(d.length).toBe(1)
    expect(m.length).toBe(1)
    // Martins bit börjar där Daniels slutar.
    expect(m[0].linje[0][0]).toBeCloseTo(d[0].linje[d[0].linje.length - 1][0], 6)
  })

  it('färg per förare i den ordning de först körde, okänd grå och sist i förklaringen', () => {
    const r = delaPerForare([
      spar('G', 'skordare', '2026-11-03', '2026-11-03T06:00:00Z', 20),
      spar('G', 'skordare', '2026-11-04', '2026-11-04T06:00:00Z', 20, 0.001),
      spar('A130743', 'skotare', '2026-11-18', '2026-11-18T07:00:00Z', 20, 0.002),
    ], svar, namn)
    expect(r.forklaring.map((f) => f.namn)).toEqual(['Stefan', 'Daniel', 'Okänd förare'])
    expect(r.forklaring.map((f) => f.farg)).toEqual([DELFARG[0], DELFARG[1], FARG.text3])
    expect(r.forklaring[0].text).toBe('Giant · 3 nov')
    expect(r.forklaring[1].text).toBe('Elefant 26 · 18 nov')
  })

  it('samma förare över flera dagar = en rad i förklaringen med perioden', () => {
    const r = delaPerForare([
      spar('G', 'skordare', '2026-11-05', '2026-11-05T06:00:00Z', 20),
      spar('G', 'skordare', '2026-11-03', '2026-11-03T06:00:00Z', 20, 0.001),
    ], svar, namn)
    expect(r.forklaring).toHaveLength(1)
    expect(r.forklaring[0].text).toBe('Giant · 3–5 nov')
  })

  it('rader utan maskin eller med fel roll räknas inte; inga linjer = tom förklaring', () => {
    const r = delaPerForare([{ ...spar('G', 'skordare', '2026-11-03', '2026-11-03T06:00:00Z', 20), maskin_id: null },
      spar('G', 'lastbil', '2026-11-03', '2026-11-03T06:00:00Z', 20)], svar, namn)
    expect(r.linjer).toEqual([])
    expect(r.forklaring).toEqual([])
  })
})

describe('kartan', () => {
  it('geo bär namn och färg; lagren är släckta och namnet står på linjen', () => {
    const g = forareGeo([{ linje: [[15, 56], [15.001, 56]], namn: 'Daniel', farg: '#fff' }, { linje: [[15, 56]], namn: 'X', farg: '#000' }])
    expect(g.features).toHaveLength(1)
    expect(g.features[0].properties).toEqual({ namn: 'Daniel', farg: '#fff' })
    const l = forareLager() as { layout: Record<string, unknown> }[]
    expect(l.every((x) => x.layout.visibility === 'none')).toBe(true)
    expect(l[2].layout['text-field']).toEqual(['get', 'namn'])
  })

  it('lagren validerar mot MapLibres stilspec', () => {
    const stil: any = {
      version: 8, glyphs: 'https://x/{fontstack}/{range}.pbf',
      sources: { [FORARE_KALLA]: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } } },
      layers: forareLager(),
    }
    expect(spec.validateStyleMin(stil)).toEqual([])
  })
})
