import { describe, it, expect } from 'vitest'
import { EGENKONTROLL_START, EGENKONTROLL_START_TEXT, RAKNA_ALLT, foreStart } from './egenkontrollStart'

// STARTDATUMET: 1 december 2026 (Martin 2026-12-01).
//
// Varför talet behövde en gräns: prod hade 48 avslutade objekt med datum och
// 5 klara rundor, så märket på startsidan stod på 43 — och efter att de 17
// test-rundorna nollades 48. Ingen går 48 rundor; ett sådant märke slutar
// betyda något.

describe('EGENKONTROLL_START', () => {
  it('är 1 december 2026', () => {
    expect(EGENKONTROLL_START).toBe('2026-12-01')
    expect(EGENKONTROLL_START_TEXT).toBe('1 december 2026')
  })
})

describe('foreStart', () => {
  it('objekt avslutat före datumet räknas inte som kö', () => {
    expect(foreStart('2026-11-30')).toBe(true)
    expect(foreStart('2026-02-18')).toBe(true)
  })

  it('startdagen själv räknas MED — gränsen är "före", inte "före eller på"', () => {
    expect(foreStart('2026-12-01')).toBe(false)
    expect(foreStart('2026-12-15')).toBe(false)
  })

  it('utan datum gissas aldrig: odaterat är inte bevisligen gammalt', () => {
    expect(foreStart(null)).toBe(false)
    expect(foreStart(undefined)).toBe(false)
    expect(foreStart('')).toBe(false)
  })

  it('tidsstämpel fungerar lika bra som ett datum', () => {
    expect(foreStart('2026-11-30T23:59:00+01:00')).toBe(true)
    expect(foreStart('2026-12-01T00:00:00+01:00')).toBe(false)
  })

  it('RAKNA_ALLT tystar ingenting (för tester med gamla fixturer)', () => {
    expect(foreStart('2026-02-18', RAKNA_ALLT)).toBe(false)
    expect(foreStart('1969-12-31', RAKNA_ALLT)).toBe(true)
  })

  it('FACIT PROD 2026-12-01: 48 avslutade → 1 i kön, 47 tystade', () => {
    // Avslutsmånaderna för de 48 avslutade objekt som saknar klar runda,
    // räknade i databasen efter att de 17 test-rundorna nollades.
    const perManad: Record<string, number> = {
      '2026-02': 1, '2026-05': 4, '2026-07': 2, '2026-08': 7,
      '2026-09': 10, '2026-10': 10, '2026-11': 13, '2026-12': 1,
    }
    const datum = Object.entries(perManad).flatMap(([m, n]) =>
      Array.from({ length: n }, () => `${m}-15`),
    )
    expect(datum.length).toBe(48)
    expect(datum.filter((d) => foreStart(d)).length).toBe(47)
    expect(datum.filter((d) => !foreStart(d)).length).toBe(1)
  })
})
