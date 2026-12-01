import { describe, expect, it } from 'vitest'
import { manad, manadRubrik, prickDagar, stegaManad, veckaFor, veckonummer } from './kalender'
import type { InfoRad } from './vy'

const IDAG = '2026-12-01' // tisdag

function rad(p: Partial<InfoRad>): InfoRad {
  return { id: 'r', typ: 'info', text: 'x', dag: IDAG, ansvarig_id: null, skapad_av: 'j', skapad_at: '2026-12-01T06:00:00Z', klar_av: null, klar_at: null, sett: [], ...p }
}

describe('veckonummer', () => {
  it('svenska veckor (ISO)', () => {
    expect(veckonummer('2026-12-01')).toBe(49)
    expect(veckonummer('2026-12-28')).toBe(53)
    expect(veckonummer('2027-01-01')).toBe(53)
    expect(veckonummer('2027-01-04')).toBe(1)
    expect(veckonummer('2026-01-01')).toBe(1)
  })
})

describe('veckoraden', () => {
  it('måndag till söndag runt idag, med idag och prickar', () => {
    const v = veckaFor(IDAG, IDAG, new Set(['2026-12-04']), null)
    expect(v.vecka).toBe(49)
    expect(v.dagar.map(d => d!.nummer)).toEqual([30, 1, 2, 3, 4, 5, 6])
    expect(v.dagar[0]!.passerad).toBe(true)
    expect(v.dagar[1]!.idag).toBe(true)
    expect(v.dagar[4]!.prick).toBe(true)
    expect(v.dagar[5]!.helg && v.dagar[6]!.helg).toBe(true)
  })
})

describe('månaden', () => {
  it('december 2026: veckor 49–53, tomma rutor utanför månaden', () => {
    const veckor = manad(2026, 11, IDAG, new Set(), '2026-12-24')
    expect(veckor.map(v => v.vecka)).toEqual([49, 50, 51, 52, 53])
    expect(veckor[0].dagar[0]).toBeNull()
    expect(veckor[0].dagar[1]!.nummer).toBe(1)
    expect(veckor[4].dagar.map(d => d?.nummer ?? null)).toEqual([28, 29, 30, 31, null, null, null])
    expect(veckor[3].dagar[3]!.vald).toBe(true)
  })
  it('februari 2027 börjar på en måndag och slutar på en söndag', () => {
    const veckor = manad(2027, 1, IDAG, new Set(), null)
    expect(veckor).toHaveLength(4)
    expect(veckor[0].dagar.every(d => d != null)).toBe(true)
  })
  it('rubrik och steg över årsskiftet', () => {
    expect(manadRubrik(2026, 11)).toBe('December 2026')
    expect(stegaManad(2026, 11, 1)).toEqual([2027, 0])
    expect(stegaManad(2027, 0, -1)).toEqual([2026, 11])
  })
})

describe('prickarna', () => {
  it('en prick per dag med något; försenad att göra på idag; gammalt besked ingen', () => {
    const p = prickDagar([
      rad({ id: 'a', dag: '2026-12-04' }),
      rad({ id: 'b', typ: 'att_gora', dag: '2026-11-27' }),
      rad({ id: 'c', dag: '2026-11-28' }),
      rad({ id: 'd', typ: 'att_gora', dag: null }),
      rad({ id: 'e', dag: '2027-01-15' }),
    ], IDAG)
    expect([...p].sort()).toEqual(['2026-12-01', '2026-12-04', '2027-01-15'])
  })
})
