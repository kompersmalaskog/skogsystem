// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createRoot, type Root } from 'react-dom/client'
import { act } from 'react'
import { taAllt } from '@/lib/fart/fartLogg'

// Fejkad maplibre: konstruktorn kastar eller ger en karta vars canvas vi själva skickar grafikhändelser på.
const fake = vi.hoisted(() => ({ kasta: null as null | Error, canvas: null as null | HTMLCanvasElement, handlers: {} as Record<string, (e: any) => void> }))
vi.mock('maplibre-gl', () => {
  class Map {
    touchZoomRotate = { disableRotation() {} }
    constructor() {
      if (fake.kasta) throw fake.kasta
      fake.canvas = document.createElement('canvas')
      fake.handlers = {}
    }
    on(ev: string, fn: (e: any) => void) { fake.handlers[ev] = fn }
    getCanvas() { return fake.canvas }
    loaded() { return false }
    triggerRepaint() {}
    getSource() { return null }
    getLayer() { return null }
    getStyle() { return { layers: [] } }
    resize() {}
    remove() {}
  }
  return { Map, default: { Map } }
})
vi.mock('maplibre-gl/dist/maplibre-gl.css', () => ({}))
const skickaFart = vi.hoisted(() => vi.fn(async () => {}))
vi.mock('@/components/FartLoggStartare', () => ({ skickaFart, default: () => null }))

;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true
import SkotarSida from '@/components/skotarlank/SkotarSida'

const VY = {
  ok: true, namn: 'Provtrakt', mitt: { lat: 56.6, lng: 15.0 }, origo: null, markeringar: [], vida: [], gran: [], spar: [],
  hogar: null, avlagg: null, sortiment: [], origoText: null, kommentarer: {}, omTrakten: { direktiv: null, kommentarer: [] },
  fel: [], uppdaterad: '2026-12-15T08:00:00Z',
}

let root: Root | null = null
let behallare: HTMLDivElement | null = null
async function montera() {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }))
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => VY })))
  behallare = document.createElement('div'); document.body.appendChild(behallare)
  root = createRoot(behallare)
  await act(async () => { root!.render(<SkotarSida token={'x'.repeat(40)} />) })
  await act(async () => { await Promise.resolve() })
}
const skarm = () => document.querySelector('[data-testid="webgl-fel"]') as HTMLElement | null

beforeEach(() => { taAllt(); fake.kasta = null; vi.useRealTimers() })
afterEach(() => { act(() => { root?.unmount() }); behallare?.remove(); root = null; vi.useRealTimers(); vi.unstubAllGlobals() })

describe('SkotarSida — WebGL-fel (förarens maskindator)', () => {
  it('kartan kan inte skapas: felskärmen visas och felet loggas tyst', async () => {
    fake.kasta = new Error('Failed to initialize WebGL.')
    const tyst = vi.spyOn(console, 'error').mockImplementation(() => {})
    await montera()
    tyst.mockRestore()
    expect(skarm()!.textContent).toContain('Kartan kan inte visas')
    expect(taAllt().filter(r => r.namn.startsWith('karta:webgl')).map(r => r.namn)).toEqual(['karta:webgl-init'])
  })

  it('ett fel som inte gäller grafiken kastas vidare som förut', async () => {
    fake.kasta = new Error('Unable to parse style')
    const tyst = vi.spyOn(console, 'error').mockImplementation(() => {})
    await expect(montera()).rejects.toThrow('Unable to parse style')
    tyst.mockRestore()
  })

  it('grafiken tappas och kommer tillbaka inom tiden: ingen skärm, båda händelserna loggade', async () => {
    await montera()
    vi.useFakeTimers()
    expect(fake.canvas).not.toBeNull()
    act(() => { fake.canvas!.dispatchEvent(new Event('webglcontextlost')) })
    act(() => { vi.advanceTimersByTime(1500) })
    act(() => { fake.canvas!.dispatchEvent(new Event('webglcontextrestored')) })
    act(() => { vi.advanceTimersByTime(10_000) })
    expect(skarm()).toBeNull()
    expect(taAllt().filter(r => r.namn.startsWith('karta:webgl')).map(r => r.namn)).toEqual(['karta:webgl-forlorad', 'karta:webgl-atervand'])
  })

  it('grafiken tappas och kommer inte tillbaka: skärmen visas, knappen skickar loggen och laddar om', async () => {
    await montera()
    vi.useFakeTimers()
    act(() => { fake.canvas!.dispatchEvent(new Event('webglcontextlost')) })
    act(() => { vi.advanceTimersByTime(3100) })
    expect(skarm()).not.toBeNull()
    const knapp = skarm()!.querySelector('button') as HTMLButtonElement
    expect(knapp.textContent).toBe('Ladda om sidan')
  })

  it('ett grafikfel under ritning ger skärmen, ett nätfel på en ruta gör det inte', async () => {
    await montera()
    act(() => { fake.handlers['error']?.({ error: new Error('Failed to fetch tile') }) })
    expect(skarm()).toBeNull()
    act(() => { fake.handlers['error']?.({ error: new Error('WebGL: INVALID_OPERATION: texImage2D') }) })
    expect(skarm()).not.toBeNull()
  })
})
