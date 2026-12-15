// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createRoot, type Root } from 'react-dom/client'
import { act } from 'react'
import { taAllt } from '@/lib/fart/fartLogg'

// Fejkad maplibre: konstruktorn kastar eller ger en karta vars canvas vi själva skickar grafikhändelser på.
const fake = vi.hoisted(() => ({ kasta: null as null | Error, canvas: null as null | HTMLCanvasElement, handlers: {} as Record<string, (e: any) => void> }))
vi.mock('maplibre-gl', () => ({
  config: {},
  Map: class {
    constructor() {
      if (fake.kasta) throw fake.kasta
      fake.canvas = document.createElement('canvas')
      fake.handlers = {}
    }
    on(ev: string, fn: (e: any) => void) { fake.handlers[ev] = fn }
    getCanvas() { return fake.canvas }
    getSource() { return null }
    resize() {}
    remove() {}
  },
}))
vi.mock('maplibre-gl/dist/maplibre-gl.css', () => ({}))
const skickaFart = vi.hoisted(() => vi.fn(async () => {}))
vi.mock('@/components/FartLoggStartare', () => ({ skickaFart, default: () => null }))

;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true
import MapLibreMap from '@/components/MapLibreMap'

let root: Root | null = null
let behallare: HTMLDivElement | null = null
function montera() {
  behallare = document.createElement('div'); document.body.appendChild(behallare)
  root = createRoot(behallare)
  act(() => { root!.render(<MapLibreMap onMapReady={() => {}} initialCenter={[15, 57]} initialZoom={12} mapStyle={{ version: 8, sources: {}, layers: [] } as any} style={{ width: 300, height: 300 }} />) })
}
const skarm = () => document.querySelector('[data-testid="webgl-fel"]') as HTMLElement | null

beforeEach(() => { taAllt(); fake.kasta = null; vi.useRealTimers() })
afterEach(() => { act(() => { root?.unmount() }); behallare?.remove(); root = null; vi.useRealTimers(); vi.unstubAllGlobals() })

describe('MapLibreMap — WebGL-fel', () => {
  it('kartan kan inte skapas: felskärmen visas och felet loggas tyst', () => {
    fake.kasta = new Error('Failed to initialize WebGL.')
    montera()
    expect(skarm()!.textContent).toContain('Kartan kan inte visas')
    const rader = taAllt().filter(r => r.namn.startsWith('karta:webgl'))
    expect(rader.map(r => r.namn)).toEqual(['karta:webgl-init'])
    expect(rader[0].detalj?.text).toBe('Failed to initialize WebGL.')
  })

  it('ett fel som inte gäller grafiken kastas vidare som förut (ingen felskärm som gömmer en trasig stil)', () => {
    fake.kasta = new Error('Unable to parse style')
    const tyst = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(() => montera()).toThrow('Unable to parse style')
    tyst.mockRestore()
  })

  it('grafiken tappas men kommer tillbaka inom tiden: ingen skärm, båda händelserna loggade', () => {
    vi.useFakeTimers()
    montera()
    expect(skarm()).toBeNull()
    act(() => { fake.canvas!.dispatchEvent(new Event('webglcontextlost')) })
    act(() => { vi.advanceTimersByTime(1500) })
    act(() => { fake.canvas!.dispatchEvent(new Event('webglcontextrestored')) })
    act(() => { vi.advanceTimersByTime(10_000) })
    expect(skarm()).toBeNull()
    expect(taAllt().filter(r => r.namn.startsWith('karta:webgl')).map(r => r.namn)).toEqual(['karta:webgl-forlorad', 'karta:webgl-atervand'])
  })

  it('grafiken tappas och kommer inte tillbaka: skärmen visas efter några sekunder, och försvinner om grafiken ändå kommer', () => {
    vi.useFakeTimers()
    montera()
    act(() => { fake.canvas!.dispatchEvent(new Event('webglcontextlost')) })
    expect(skarm()).toBeNull()
    act(() => { vi.advanceTimersByTime(3100) })
    expect(skarm()).toBeTruthy()
    act(() => { fake.canvas!.dispatchEvent(new Event('webglcontextrestored')) })
    expect(skarm()).toBeNull()
  })

  it('ett grafikfel som kartan rapporterar visar skärmen och loggas EN gång; ett nätfel gör det inte', () => {
    montera()
    act(() => { fake.handlers.error({ error: new Error('Failed to fetch'), sourceId: 'x' }) })
    expect(skarm()).toBeNull()
    act(() => { fake.handlers.error({ error: new Error('WebGL: INVALID_OPERATION') }) })
    act(() => { fake.handlers.error({ error: new Error('WebGL: INVALID_OPERATION') }) })
    expect(skarm()).toBeTruthy()
    expect(taAllt().filter(r => r.namn === 'karta:webgl-render')).toHaveLength(1)
  })

  it('Ladda om skickar loggen först och laddar sedan om sidan', async () => {
    fake.kasta = new Error('Failed to initialize WebGL.')
    const reload = vi.fn()
    vi.stubGlobal('location', { ...window.location, reload, pathname: '/maskin' })
    montera()
    const knapp = Array.from(document.querySelectorAll('button')).find(b => b.textContent === 'Ladda om sidan')!
    await act(async () => { knapp.dispatchEvent(new MouseEvent('click', { bubbles: true })) })
    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1))
    expect(skickaFart).toHaveBeenCalledTimes(1)
    expect(skickaFart.mock.invocationCallOrder[0]).toBeLessThan(reload.mock.invocationCallOrder[0])
  })
})
