import { describe, expect, it } from 'vitest'
import fixtur from './__fixtures__/klar_2026-10-17.json'
import { lasKlar } from './klar'
import { planModell } from './manadsplan'
import { fmt } from './format'

const prod = () => lasKlar(structuredClone(fixtur))

describe('planModell (oktober, ur prod-fixturen)', () => {
  const m = planModell(prod(), { idag: '2026-10-17' })

  it('rubrik, undertitel och filnamn', () => {
    expect(m.rubrik).toBe('Oktober 2026')
    expect(m.undertitel).toBe('Plan · 17 oktober · Kompersmåla Skog')
    expect(m.filnamn).toBe('manadsplan-2026-10')
  })

  it('mot beställning: summa mot beställt per typ, orange när under, saknar-rad sist', () => {
    const slut = m.spar.find(s => s.typ === 'slutavverkning')!
    expect(slut.summaText).toBe(`${fmt(2739)} av ${fmt(5000)}`)
    expect(slut.orange).toBe(true)
    expect(slut.saknasText).toBe(`${fmt(2261)} m³fub saknar trakt`)
    expect(slut.trakter.map(t => [t.namn, t.saknarPrognos])).toEqual([['Mölleryd RP J-Hus', true], ['Skälviken RP J-Hus', false]])
  })

  it('förra månadens trakt utan kvar visar 0, inte "volym saknas"', () => {
    const gall = m.spar.find(s => s.typ === 'gallring')!
    expect(gall.trakter.find(t => t.namn.startsWith('Trestensdal'))!.volymText).toBe('0')
  })

  it('maskiner: klar-datum per maskin, orange efter månadens slut, "–" utan trakt', () => {
    const per = Object.fromEntries(m.maskiner.map(x => [x.namn, x.klar]))
    expect(per['Giant']).toEqual({ text: '29 okt', ton: 'normal' })
    expect(per['Elefant 26']).toEqual({ text: '12 nov', ton: 'orange' })
    expect(per['Wisent']).toEqual({ text: '–', ton: 'muted' })
  })

  it('rutnätet börjar på planens start (idag i innevarande månad) och sträcker sig till sista klar-datum', () => {
    expect(m.dagar[0]).toBe('2026-10-17')
    expect(m.dagar[m.dagar.length - 1]).toBe('2026-11-12')
  })

  it('att göra: dagar som saknas (ingen flytt räcker — Wisent skulle också bli sen), trakter utan prognos, volym utan trakt', () => {
    expect(m.attGora).toContain('Elefanten: 9 dagar saknas')
    expect(m.attGora.some(r => r.startsWith('Flytta '))).toBe(false)
    expect(m.attGora.find(r => r.startsWith('5 trakter saknar prognos: '))).toContain('Mölleryd RP J-Hus')
    expect(m.attGora.some(r => r.startsWith('Slutavverkning: ') && r.endsWith('saknar trakt'))).toBe(true)
    expect(m.attGora.some(r => r.startsWith('Vida'))).toBe(false)
  })

  it('sidfoten', () => {
    expect(m.sidfot).toBe('Prognos per trakt ur planeringen · dagar = uppmätt G15 per arbetsdag, 12 mån · ledighet borträknad')
  })
})

describe('ca när datumet bygger på appens G15-förslag', () => {
  it('maskinen får "ca 29 okt" och sidfoten förklarar ca', () => {
    const d = prod()
    const giant = d.maskiner.find(x => x.namn === 'Giant')!
    for (const t of d.trakter) if (t.maskin_id === giant.maskin_id) t.uppskattad = true
    const m = planModell(d, { idag: '2026-10-17' })
    expect(m.maskiner.find(x => x.namn === 'Giant')!.klar).toEqual({ text: 'ca 29 okt', ton: 'normal' })
    expect(m.sidfot).toContain('ca = räknat på liknande trakter')
    // Wisent utan trakt är fortfarande "–", aldrig "ca –"
    expect(m.maskiner.find(x => x.namn === 'Wisent')!.klar.text).toBe('–')
  })
})

describe('markägarens löften och egen skotning (Martin 2026-12-04)', () => {
  const d = prod()
  const skalv = d.trakter.find(t => t.namn.startsWith('Skälviken'))!.objekt_id
  const krav = (p: Partial<import('@/lib/tidskrav/tidskrav').Tidskrav>): import('@/lib/tidskrav/tidskrav').Tidskrav => ({
    id: p.id ?? 'k', objekt_id: skalv, markagare: null, plats_text: null, lat: null, lng: null, vad: 'slutavverkning', nar_typ: 'senast',
    datum: '2026-10-25', anteckning: null, skapad_av: null, skapad_at: '2026-10-01T00:00:00Z', klar_at: null, ...p,
  })
  const trakt = (m: ReturnType<typeof planModell>) => m.spar.find(s => s.typ === 'slutavverkning')!.trakter.find(t => t.namn.startsWith('Skälviken'))!

  it('Giant blir klar 29 okt, lovat 25 okt: orange "4 dagar sent" under trakten, först under Att göra, blocket orange efter 25 okt', () => {
    const m = planModell(d, { idag: '2026-10-17', tidskrav: [krav({})] })
    expect(trakt(m).under).toEqual([{ text: 'Lovat 25 okt · 4 dagar sent', orange: true }])
    expect(m.attGora[0]).toBe('Skälviken RP J-Hus: Slutavverkning senast 25 okt – Giant blir klar 29 okt.')
    const giant = m.maskiner.find(x => x.namn === 'Giant')!
    expect(giant.segment.filter(s => s.ton === 'orange').map(s => s.fran)).toEqual(['2026-10-26'])
  })
  it('i tid: ✓, inget under Att göra, inget orange', () => {
    const m = planModell(d, { idag: '2026-10-17', tidskrav: [krav({ datum: '2026-10-31' })] })
    expect(trakt(m).under).toEqual([{ text: 'Lovat 31 okt ✓', orange: false }])
    expect(m.attGora.some(r => r.includes('Lovat') || r.includes('senast'))).toBe(false)
    expect(m.maskiner.find(x => x.namn === 'Giant')!.segment.some(s => s.ton === 'orange')).toBe(false)
  })
  it('GROT-kravet mäts mot den som blir klar sist på trakten (Elefant 26 skotar till 12 nov)', () => {
    const m = planModell(d, { idag: '2026-10-17', tidskrav: [krav({ vad: 'grot', datum: '2026-11-01' })] })
    expect(trakt(m).under).toEqual([{ text: 'Lovat 1 nov · 11 dagar sent', orange: true }])
    expect(m.attGora[0]).toBe('Skälviken RP J-Hus: GROT senast 1 nov – Giant och Elefant 26 blir klara 12 nov.')
  })
  it('under månad: lovat hela oktober, klar 29 okt = i tid', () => {
    const m = planModell(d, { idag: '2026-10-17', tidskrav: [krav({ nar_typ: 'manad', datum: '2026-10-01' })] })
    expect(trakt(m).under).toEqual([{ text: 'Lovat i oktober ✓', orange: false }])
  })
  it('avbockat krav syns inte; egen skotning står under trakten', () => {
    const m = planModell(d, { idag: '2026-10-17', tidskrav: [krav({ klar_at: '2026-10-10T00:00:00Z' })], egenSkotning: new Set([skalv]) })
    expect(trakt(m).under).toEqual([{ text: 'Egen skotning', orange: false }])
  })
  it('kunde inte läsas: Att göra säger det; utelämnat: ingenting', () => {
    expect(planModell(d, { idag: '2026-10-17', tidskrav: null }).attGora).toContain('Markägarnas löften kunde inte läsas – de syns inte i planen.')
    expect(planModell(d, { idag: '2026-10-17' }).attGora.some(r => r.includes('Markägarnas'))).toBe(false)
  })
})
