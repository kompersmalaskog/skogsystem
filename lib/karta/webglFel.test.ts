import { describe, it, expect, beforeEach } from 'vitest'
import { arWebglFel, webglDetalj, webglSkarmText, loggaWebglFel } from './webglFel'
import { taAllt } from '@/lib/fart/fartLogg'

describe('arWebglFel', () => {
  it('känner igen grafikfel i maplibres, webbläsarens och egna formuleringar', () => {
    expect(arWebglFel(new Error('Failed to initialize WebGL.'))).toBe(true)
    expect(arWebglFel(new Error('Error creating WebGL context.'))).toBe(true)
    expect(arWebglFel('WebGL context lost')).toBe(true)
    expect(arWebglFel({ name: 'Error', message: 'Could not create a rendering context' })).toBe(true)
  })
  it('lämnar andra fel ifred — en trasig stil är inget grafikfel', () => {
    expect(arWebglFel(new Error('Unable to parse style'))).toBe(false)
    expect(arWebglFel(new Error('Failed to fetch'))).toBe(false)
    expect(arWebglFel(null)).toBe(false)
    expect(arWebglFel(undefined)).toBe(false)
  })
})

describe('webglSkarmText', () => {
  it('säger vad man ska göra och har en knapp, i båda fallen', () => {
    for (const o of ['init', 'forlorad', 'render'] as const) {
      const t = webglSkarmText(o)
      expect(t.rubrik).toBe('Kartan kan inte visas')
      expect(t.text).toContain('Ladda om sidan')
      expect(t.text).toContain('stäng webbläsaren helt')
      expect(t.knapp).toBe('Ladda om sidan')
    }
  })
  it('lovar inte att knappen startar om webbläsaren (det kan en webbsida inte)', () => {
    expect(webglSkarmText('init').knapp).not.toMatch(/starta om webbläsaren/i)
  })
})

describe('webglDetalj / loggaWebglFel', () => {
  beforeEach(() => { taAllt() })
  it('detaljen har bara felets namn och en kort text', () => {
    const lang = new Error('x'.repeat(500)); lang.name = 'TypeError'
    const d = webglDetalj(lang, { forsok: 2 })
    expect(d.fel).toBe('TypeError')
    expect(String(d.text).length).toBe(120)
    expect(d.forsok).toBe(2)
    expect(Object.keys(d).sort()).toEqual(['fel', 'forsok', 'text'])
  })
  it('loggar en tyst rad i fart_logg: karta:webgl-<orsak>', () => {
    loggaWebglFel('forlorad', 0)
    loggaWebglFel('atervand', 1234.4, { a: 1 })
    const rader = taAllt()
    expect(rader.map(r => [r.slag, r.namn, r.ms])).toEqual([['anrop', 'karta:webgl-forlorad', 0], ['anrop', 'karta:webgl-atervand', 1234]])
    expect(rader[1].detalj).toEqual({ a: 1 })
  })
})
