// @vitest-environment node
// MÄTT I RIKTIG CHROMIUM — finger och mus: egenkontrollens Lager är planeringsvyns Lager (PlusArk, bara="lager"). jsdom har ingen layout:
// att arket tar halva skärmen så kartan syns, att panelen ligger till höger med kartan bredvid, att den ligger ÖVER egenkontrollens karta
// (z-index 1150), att varje rad är minst 44 px och att ett tryck växlar ett lager syns bara här. Den RIKTIGA komponenten buntas med esbuild
// och körs i webbläsaren — ingen kopia. LAGER_SKRIV=<mapp> sparar bilderna. Utan Chromium hoppas mätningen över.
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { hittaChromium } from '../../lib/testStod/chromium'

const CHROMIUM = hittaChromium()
const rot = process.cwd()

function bunta(): string {
  const mapp = fs.mkdtempSync(path.join(os.tmpdir(), 'lagerark-'))
  const ingang = path.join(mapp, 'entry.tsx')
  fs.writeFileSync(ingang, `
    import React, { useState } from 'react'
    import { createRoot } from 'react-dom/client'
    import LagerArk from ${JSON.stringify(path.join(rot, 'app/egenkontroll/LagerArk'))}
    const EGNA = [
      { id: 'ekPunkter', namn: 'Kontrollpunkter', beskrivning: 'Punkterna ur planen, färgade efter svar', grupp: 'Egenkontrollen' },
      { id: 'ekProvytor', namn: 'Provytor', beskrivning: 'Lottade ytor, mätta och omätta', grupp: 'Egenkontrollen' },
      { id: 'ekPlanVagar', namn: 'Basväg och stickvägar (plan)', beskrivning: '2 basvägar · 1 stickväg', grupp: 'Plan och körning' },
      { id: 'ekSparSkordare', namn: 'Hyttspår', beskrivning: 'Inget hyttspår för det här objektet', avstangd: true, grupp: 'Plan och körning' },
      { id: 'ekStammar', namn: 'Avverkade stammar', beskrivning: '2 247 stammar', grupp: 'Plan och körning' },
    ]
    function App() {
      const [mapType, setMapType] = useState<any>('satellite')
      const [overlays, setOverlays] = useState<any>({})
      const [egna, setEgna] = useState<Record<string, boolean>>({ ekPunkter: true, ekPlanVagar: true })
      const [oppen, setOppen] = useState(true)
      ;(window as any).__egna = egna; (window as any).__oppen = oppen
      return <LagerArk oppen={oppen} onStang={() => setOppen(false)} zIndex={1250} mapType={mapType} setMapType={setMapType}
        overlays={overlays} setOverlays={setOverlays} egna={EGNA as any} egnaVarden={egna} setEgnaVarden={setEgna} />
    }
    createRoot(document.getElementById('app')!).render(<App />)
  `)
  const ut = path.join(mapp, 'app.js')
  createRequire(import.meta.url)('esbuild').buildSync({
    entryPoints: [ingang], bundle: true, format: 'iife', outfile: ut, logLevel: 'error', jsx: 'automatic',
    nodePaths: [path.join(rot, 'node_modules')], alias: { '@': rot }, define: { 'process.env.NODE_ENV': '"production"' },
  })
  return ut
}

const SKARMAR = [
  { w: 360, h: 740, touch: true }, { w: 390, h: 844, touch: true }, { w: 834, h: 1112, touch: true },
  { w: 1280, h: 800, touch: true }, { w: 1440, h: 900, touch: false },
]

describe.skipIf(!CHROMIUM)('egenkontrollens Lager = planeringsvyns Lager, i riktig Chromium', () => {
  it('ark under 900 px, panel från 900 px; över kartan; kartan syns; rader ≥ 44 px; ett tryck växlar; ingen sidscroll', async () => {
    const js = bunta()
    const b = await CHROMIUM!.launch({})
    const skriv = process.env.LAGER_SKRIV
    const ut: string[] = []
    try {
      for (const s of SKARMAR) {
        const ctx = await b.newContext({ viewport: { width: s.w, height: s.h }, deviceScaleFactor: 2, hasTouch: s.touch, isMobile: s.touch && s.w < 800 })
        const p = await ctx.newPage()
        await p.setContent('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;background:#000;color:#fff;font-family:-apple-system,system-ui,sans-serif}</style></head><body>'
          + '<div id="karta" style="position:fixed;inset:0;z-index:1150;background:linear-gradient(135deg,#3d5a36,#6b7d4a)"></div><div id="app"></div></body></html>')
        await p.addScriptTag({ path: js })
        await p.waitForTimeout(500)
        const m = await p.evaluate(() => {
          const ark = document.querySelector('[data-testid=plus-alla-panel]') as HTMLElement
          const r = ark.getBoundingClientRect()
          const knappar = Array.from(ark.querySelectorAll('button')).filter((x) => x.getBoundingClientRect().width > 0 && x.getAttribute('data-testid') !== 'plus-ark-grepp')
          const sma = knappar.map((k) => ({ t: (k.textContent || k.getAttribute('aria-label') || '').trim().slice(0, 30), r: k.getBoundingClientRect() }))
            .filter((k) => k.r.height < 44 || k.r.width < 44).map((k) => `${k.t} ${Math.round(k.r.width)}×${Math.round(k.r.height)}`)
          const friX = r.left > 100 ? r.left / 2 : window.innerWidth / 2
          const friY = r.top > 100 ? r.top / 2 : window.innerHeight / 2
          const el = document.elementFromPoint(friX, friY) as HTMLElement | null
          const kartanSyns = el?.id === 'karta' || (el?.getAttribute('data-testid') === 'plus-bakgrund' && getComputedStyle(el).backgroundColor === 'rgba(0, 0, 0, 0)')
          return {
            lage: ark.getAttribute('data-lage') ?? 'ark', z: Number(getComputedStyle(ark).zIndex),
            x: Math.round(r.left), y: Math.round(r.top), b: Math.round(r.width), h: Math.round(r.height),
            sma, kartanSyns, sidscroll: document.documentElement.scrollWidth > window.innerWidth,
            flikrad: !!document.querySelector('[data-testid=plus-ark-flikar]'), rubrik: document.querySelector('[data-testid=plus-ark-rubrik]')?.textContent,
            brytare: ark.querySelectorAll('[role=switch]').length, bock: ark.querySelectorAll('[data-typ=val][data-pa="1"]').length,
          }
        })
        ut.push(`${s.w}×${s.h}: ${m.lage} ${m.x},${m.y} ${m.b}×${m.h} z${m.z}`)
        if (skriv) { fs.mkdirSync(skriv, { recursive: true }); await p.screenshot({ path: path.join(skriv, `lager-${s.w}.png`) }) }
        expect(m.lage, `${s.w}: läge`).toBe(s.w >= 900 ? 'panel' : 'ark')
        expect(m.z, `${s.w}: över kartan`).toBeGreaterThan(1150)
        expect(m.kartanSyns, `${s.w}: kartan syns`).toBe(true)
        expect(m.flikrad, `${s.w}: ingen flikrad`).toBe(false)
        expect(m.rubrik, `${s.w}: rubrik`).toBe('Lager')
        expect(m.brytare, `${s.w}: brytare`).toBeGreaterThan(4)
        expect(m.bock, `${s.w}: en vald bakgrund`).toBe(1)
        expect(m.sidscroll, `${s.w}: sidscroll`).toBe(false)
        expect(m.sma, `${s.w}: träffytor under 44 px`).toEqual([])
        if (m.lage === 'panel') expect(m.b, `${s.w}: panelens bredd`).toBeLessThanOrEqual(380)
        else expect(m.h, `${s.w}: arket tar halva skärmen`).toBeLessThanOrEqual(Math.ceil(s.h / 2) + 1)

        // Ett tryck på Provytor tänder den; ett tryck på den avstängda Hyttspår ändrar ingenting.
        const tryck = async (sel: string) => {
          const el = p.locator(sel).first(); await el.scrollIntoViewIfNeeded()
          const bb = (await el.boundingBox())!; const x = bb.x + bb.width / 2, y = bb.y + bb.height / 2
          if (s.touch) await p.touchscreen.tap(x, y); else await p.mouse.click(x, y)
          await p.waitForTimeout(100)
        }
        await tryck('[data-testid$="-ekProvytor"][data-typ]')
        expect(await p.evaluate(() => (window as any).__egna.ekProvytor), `${s.w}: Provytor tändes`).toBe(true)
        const fore = await p.evaluate(() => JSON.stringify((window as any).__egna))
        await tryck('[data-testid$="-ekSparSkordare"][data-typ]')
        expect(await p.evaluate(() => JSON.stringify((window as any).__egna)), `${s.w}: avstängd rad ändrar inget`).toBe(fore)
        await tryck('[data-testid=plus-alla-stang]')
        expect(await p.evaluate(() => (window as any).__oppen), `${s.w}: krysset stänger`).toBe(false)
        await ctx.close()
      }
    } finally { await b.close() }
    console.log(ut.join('\n'))
  }, 180000)
})
