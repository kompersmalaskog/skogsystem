// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import KartLagerMeny from './KartLagerMeny'

;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true

describe('lagermenyn: förarlagrets förklaring', () => {
  it('en prick + "namn · maskin · period" per förare under raden', () => {
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    act(() => root.render(
      <KartLagerMeny
        oppen onStang={() => {}} mapType={'satellite' as any} setMapType={() => {}}
        overlays={{} as any} setOverlays={() => {}}
        egnaLager={[{ id: 'ekForare', namn: 'Förare', beskrivning: 'Vem som körde var – en färg per förare', grupp: 'Plan och körning',
          forklaring: [{ farg: '#64d2ff', text: 'Daniel · Elefant 26 · 17–20 nov' }, { farg: '#bf5af2', text: 'Martin · Elefant 26 · 19 nov' }] }]}
        egnaVarden={{ ekForare: true }} setEgnaVarden={() => {}}
      />,
    ))
    const f = container.querySelector('[data-lager="ekForare"] [data-lager-forklaring]')
    expect(f).not.toBeNull()
    expect(f!.textContent).toContain('Daniel · Elefant 26 · 17–20 nov')
    expect(f!.textContent).toContain('Martin · Elefant 26 · 19 nov')
    act(() => root.unmount())
  })
})
