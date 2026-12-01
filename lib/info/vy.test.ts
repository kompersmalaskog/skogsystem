import { describe, expect, it } from 'vitest'
import { byggInfoVy, dagText, notisText, synlig, type InfoRad, type Person } from './vy'

const MARTIN = 'm', JOACIM = 'j'
const personer: Person[] = [{ id: MARTIN, namn: 'Martin' }, { id: JOACIM, namn: 'Joacim' }]
const IDAG = '2026-11-30' // måndag

function rad(p: Partial<InfoRad>): InfoRad {
  return {
    id: p.id ?? 'r1', typ: 'info', text: 'Stefan slutar 14 idag', dag: IDAG, ansvarig_id: null,
    skapad_av: JOACIM, skapad_at: '2026-11-30T06:12:00Z', klar_av: null, klar_at: null, sett: [], ...p,
  }
}
const vy = (rader: InfoRad[], nya: string[] = [], jagId = MARTIN) =>
  byggInfoVy({ rader, jagId, personer, idag: IDAG, nya: new Set(nya) })

describe('dagText', () => {
  it('säger idag, imorgon och veckodag', () => {
    expect(dagText('2026-11-30', IDAG)).toBe('Idag')
    expect(dagText('2026-12-01', IDAG)).toBe('Imorgon')
    expect(dagText('2026-11-29', IDAG)).toBe('Igår')
    expect(dagText('2026-12-04', IDAG)).toBe('Fredag 4 dec')
  })
})

describe('synlig', () => {
  it('info syns till och med sin dag', () => {
    expect(synlig(rad({ dag: IDAG }), IDAG)).toBe(true)
    expect(synlig(rad({ dag: '2026-11-29' }), IDAG)).toBe(false)
  })
  it('att göra ligger kvar tills den bockas av, och resten av den dagen', () => {
    expect(synlig(rad({ typ: 'att_gora', dag: '2026-11-20' }), IDAG)).toBe(true)
    expect(synlig(rad({ typ: 'att_gora', klar_at: '2026-11-30T10:00:00Z' }), IDAG)).toBe(true)
    expect(synlig(rad({ typ: 'att_gora', klar_at: '2026-11-29T10:00:00Z' }), IDAG)).toBe(false)
  })
})

describe('byggInfoVy', () => {
  it('Joacims besked är nytt för Martin och säger vem och när', () => {
    const v = vy([rad({})], ['r1'])
    expect(v.svar.rubrik).toBe('1 ny från Joacim')
    const r = v.grupper[0].rader[0]
    expect(v.grupper[0].rubrik).toBe('Idag')
    expect(r.ny).toBe(true)
    expect(r.under).toBe('Från Joacim · 07:12')
    expect(r.kanTaBort).toBe(false)
  })

  it('min egen rad säger om Joacim har sett den', () => {
    const osedd = vy([rad({ skapad_av: MARTIN })]).grupper[0].rader[0]
    expect(osedd.under).toBe('Joacim har inte sett än')
    expect(osedd.ton).toBe('orange')
    expect(osedd.ny).toBe(false)
    const sedd = vy([rad({ skapad_av: MARTIN, sett: [{ medarbetare_id: JOACIM, sett_at: '2026-11-30T08:40:00Z' }] })]).grupper[0].rader[0]
    expect(sedd.under).toBe('Joacim har sett 09:40')
    expect(sedd.ton).toBe('gron')
  })

  it('en påminnelse till mig själv har inget sett-kvitto', () => {
    const r = vy([rad({ typ: 'att_gora', skapad_av: MARTIN, ansvarig_id: MARTIN, text: 'Skicka lönen' })]).grupper[0].rader[0]
    expect(r.under).toBe('Till dig')
    expect(r.ton).toBeNull()
  })

  it('att göra till mig räknas i svaret och säger till dig', () => {
    const v = vy([rad({ id: 'a', typ: 'att_gora', text: 'Ring Vida', ansvarig_id: MARTIN })])
    expect(v.svar.rubrik).toBe('1 att göra idag')
    expect(v.grupper[0].rader[0].under).toBe('Från Joacim · till dig · 07:12')
  })

  it('försenad att göra hamnar under Idag i orange', () => {
    const r = vy([rad({ typ: 'att_gora', dag: '2026-11-27', skapad_av: MARTIN, ansvarig_id: JOACIM })]).grupper[0]
    expect(r.rubrik).toBe('Idag')
    expect(r.rader[0].under).toBe('Till Joacim · försenad sedan fredag 27 nov · Joacim har inte sett än')
    expect(r.rader[0].ton).toBe('orange')
  })

  it('Idag, Imorgon, Senare med dagen på raden, Inget datum sist, och besked före att göra', () => {
    const v = vy([
      rad({ id: 'u', typ: 'att_gora', dag: null, text: 'Kolla depåskåp' }),
      rad({ id: 'j', dag: '2027-01-15', text: 'Vida kommer kl 10' }),
      rad({ id: 'f', dag: '2026-12-04', text: 'Stefan slutar 14' }),
      rad({ id: 'm', dag: '2026-12-01', text: 'Daniel börjar 09' }),
      rad({ id: 't', typ: 'att_gora', text: 'Beställ slangar', skapad_at: '2026-11-30T05:00:00Z' }),
      rad({ id: 'i', text: 'Stefan slutar 14' }),
    ])
    expect(v.grupper.map(g => g.rubrik)).toEqual(['Idag', 'Imorgon', 'Senare', 'Inget datum'])
    expect(v.grupper[0].rader.map(r => r.id)).toEqual(['i', 't'])
    expect(v.grupper[0].rader[0].datum).toBeNull()
    expect(v.grupper[2].rader.map(r => [r.id, r.datum])).toEqual([['f', 'fre 4 dec'], ['j', 'fre 15 jan']])
  })

  it('en vald dag i kalendern visar bara den dagen — en försenad att göra hör till idag', () => {
    const rader = [
      rad({ id: 'f', dag: '2026-12-04', text: 'Stefan slutar 14' }),
      rad({ id: 'g', typ: 'att_gora', dag: '2026-11-27', text: 'Ring Vida' }),
      rad({ id: 'u', typ: 'att_gora', dag: null, text: 'Kolla depåskåp' }),
    ]
    const fre = byggInfoVy({ rader, jagId: MARTIN, personer, idag: IDAG, nya: new Set(), valdDag: '2026-12-04' })
    expect(fre.grupper.map(g => [g.rubrik, g.rader.map(r => r.id)])).toEqual([['Fredag 4 dec', ['f']]])
    const idag = byggInfoVy({ rader, jagId: MARTIN, personer, idag: IDAG, nya: new Set(), valdDag: IDAG })
    expect(idag.grupper[0].rader.map(r => r.id)).toEqual(['g'])
    const tom = byggInfoVy({ rader, jagId: MARTIN, personer, idag: IDAG, nya: new Set(), valdDag: '2026-12-02' })
    expect(tom.grupper[0].rader).toEqual([])
  })

  it('avbockad visar vem som gjorde den och ingen färg', () => {
    const r = vy([rad({ typ: 'att_gora', klar_at: '2026-11-30T13:20:00Z', klar_av: JOACIM })]).grupper[0].rader[0]
    expect(r.klar).toBe(true)
    expect(r.under).toBe('Klar · Joacim 14:20')
    expect(r.ton).toBeNull()
  })

  it('tomt säger vad vyn är till för', () => {
    const v = vy([])
    expect(v.svar.rubrik).toBe('Inget här än')
    expect(v.svar.rad).toContain('Joacim får en notis')
  })

  it('samma rad ser rätt ut från Joacims håll', () => {
    const v = vy([rad({ skapad_av: MARTIN, typ: 'att_gora', ansvarig_id: JOACIM, text: 'Ring Vida' })], ['r1'], JOACIM)
    expect(v.svar.rubrik).toBe('1 ny från Martin')
    expect(v.grupper[0].rader[0].under).toBe('Från Martin · till dig · 07:12')
  })
})

describe('notisText', () => {
  it('rubriken är vem, texten är beskedet', () => {
    expect(notisText({ typ: 'info', text: 'Stefan slutar 14', ansvarig_id: null, dag: IDAG }, 'Martin', JOACIM, IDAG))
      .toEqual({ title: 'Martin', body: 'Stefan slutar 14' })
    expect(notisText({ typ: 'att_gora', text: 'Ring Vida', ansvarig_id: JOACIM, dag: '2026-12-01' }, 'Martin', JOACIM, IDAG).body)
      .toBe('Ring Vida\nTill dig · imorgon')
  })
})
