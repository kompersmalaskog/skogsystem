import { describe, expect, it } from 'vitest'
import { byggNotisVy, grupperFor, leder, olastaText, type Notis } from './vy'

const NU = new Date('2026-12-21T13:00:00Z') // 14:00 svensk tid

function n(id: string, skapad_at: string, ext: Partial<Notis> = {}): Notis {
  return { id, typ: 'lon_granska', titel: `T ${id}`, text: '', url: '/arbetsrapport', grupp: null, skapad_at, oppnad_at: null, ...ext }
}

describe('byggNotisVy', () => {
  it('nyast först, delat på Idag, Igår och Tidigare (svensk tid)', () => {
    const vy = byggNotisVy([
      n('a', '2026-12-15T08:00:00Z'),
      n('b', '2026-12-21T07:00:00Z'),
      n('c', '2026-12-20T22:30:00Z'), // 23:30 svensk tid igår
      n('d', '2026-12-20T23:30:00Z'), // 00:30 svensk tid idag
    ], NU)
    expect(vy.grupper.map(g => [g.rubrik, g.rader.map(r => r.id)])).toEqual([
      ['Idag', ['b', 'd']],
      ['Igår', ['c']],
      ['Tidigare', ['a']],
    ])
  })

  it('äldre än 30 dagar syns inte', () => {
    const vy = byggNotisVy([n('gammal', '2026-11-20T12:00:00Z'), n('ny', '2026-11-22T12:00:00Z')], NU)
    expect(vy.grupper.flatMap(g => g.rader.map(r => r.id))).toEqual(['ny'])
  })

  it('importlarmet är EN rad: den senaste', () => {
    const imp = (id: string, t: string, typ: string) => n(id, t, { typ, grupp: grupperFor(typ) })
    const vy = byggNotisVy([
      imp('i1', '2026-12-21T08:00:00Z', 'import_larm'),
      imp('i2', '2026-12-21T09:00:00Z', 'import_ok'),
      imp('i3', '2026-12-21T07:00:00Z', 'import_larm'),
      n('lon', '2026-12-21T06:00:00Z'),
    ], NU)
    expect(vy.grupper[0].rader.map(r => r.id)).toEqual(['i2', 'lon'])
  })

  it('olästa räknas på det som syns', () => {
    const vy = byggNotisVy([
      n('a', '2026-12-21T08:00:00Z'),
      n('b', '2026-12-21T09:00:00Z', { oppnad_at: '2026-12-21T09:01:00Z' }),
      n('c', '2026-12-21T07:00:00Z', { typ: 'import_larm', grupp: 'import' }),
      n('d', '2026-12-21T06:00:00Z', { typ: 'import_larm', grupp: 'import' }),
    ], NU)
    expect(vy.olasta).toBe(2)
    expect(vy.grupper[0].rader.find(r => r.id === 'b')?.olast).toBe(false)
  })

  it('tom lista', () => {
    expect(byggNotisVy([], NU)).toEqual({ olasta: 0, grupper: [], tom: true })
  })
})

describe('leder', () => {
  it('till en sida i appen, annars hela texten i ett ark', () => {
    expect(leder({ url: '/info' })).toBe('sida')
    expect(leder({ url: '/' })).toBe('ark')
    expect(leder({ url: null })).toBe('ark')
    expect(leder({ url: 'https://exempel.se' })).toBe('ark')
    expect(leder({ url: '//exempel.se' })).toBe('ark')
  })
})

it('olastaText', () => {
  expect(olastaText(0)).toBe('Inga nya')
  expect(olastaText(1)).toBe('1 ny')
  expect(olastaText(4)).toBe('4 nya')
})
