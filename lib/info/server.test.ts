import { describe, expect, it } from 'vitest'
import { fornamn, kontrollera } from './server'

const personer = [{ id: 'm', namn: 'Martin' }, { id: 'j', namn: 'Joacim' }]
const IDAG = '2026-11-30'

describe('kontrollera', () => {
  it('info får dagens datum och ingen ansvarig', () => {
    const k = kontrollera({ typ: 'info', text: '  Stefan slutar 14  ', ansvarig_id: 'j' }, personer, IDAG)
    expect(k).toEqual({ ok: true, rad: { typ: 'info', text: 'Stefan slutar 14', dag: IDAG, ansvarig_id: null } })
  })
  it('att göra kan sakna datum och ha en ansvarig', () => {
    const k = kontrollera({ typ: 'att_gora', text: 'Ring Vida', dag: null, ansvarig_id: 'j' }, personer, IDAG)
    expect(k).toEqual({ ok: true, rad: { typ: 'att_gora', text: 'Ring Vida', dag: null, ansvarig_id: 'j' } })
  })
  it('säger vad som ska göras när något saknas', () => {
    expect(kontrollera({ typ: 'info', text: ' ' }, personer, IDAG)).toEqual({ ok: false, fel: 'Skriv vad det gäller.' })
    expect(kontrollera({ text: 'x' }, personer, IDAG)).toEqual({ ok: false, fel: 'Välj Info eller Att göra.' })
    expect(kontrollera({ typ: 'att_gora', text: 'x', ansvarig_id: 'okänd' }, personer, IDAG)).toEqual({ ok: false, fel: 'Välj vem som ska göra det.' })
    expect(kontrollera({ typ: 'info', text: 'x', dag: '2026-11-29' }, personer, IDAG)).toEqual({ ok: false, fel: 'Välj idag eller en dag framåt.' })
    expect(kontrollera({ typ: 'info', text: 'x'.repeat(501) }, personer, IDAG).ok).toBe(false)
  })
})

describe('fornamn', () => {
  it('tar förnamnet', () => {
    expect(fornamn('Joacim Ringberg')).toBe('Joacim')
    expect(fornamn(null)).toBe('Okänd')
  })
})
