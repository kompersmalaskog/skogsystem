import { describe, expect, it } from 'vitest'
import { gruppText, settText, utskickVy, valjMottagare, type MottagarKandidat, type Utskick } from './utskick'

// Facit = prod 2026-11-30: Joacim (admin, Giant), Martin (admin, ingen maskin), Daniel/Max/Oscar på skotare,
// Oskar/Stefan på skördare.
const P: MottagarKandidat[] = [
  { id: 'jo', namn: 'Joacim Ringberg', roll: 'admin', aktiv: true, maskin_typ: 'Harvester' },
  { id: 'ma', namn: 'Martin Lindqvist', roll: 'admin', aktiv: true, maskin_typ: null },
  { id: 'da', namn: 'Daniel Johansson', roll: 'forare', aktiv: true, maskin_typ: 'Forwarder' },
  { id: 'mx', namn: 'Max Karlsson', roll: 'forare', aktiv: true, maskin_typ: 'Forwarder' },
  { id: 'oc', namn: 'Oscar Ringberg', roll: 'forare', aktiv: true, maskin_typ: 'Forwarder' },
  { id: 'os', namn: 'Oskar Nilsson', roll: 'forare', aktiv: true, maskin_typ: 'Harvester' },
  { id: 'st', namn: 'Stefan Karlsson', roll: 'forare', aktiv: true, maskin_typ: 'Harvester' },
  { id: 'ex', namn: 'Slutat Person', roll: 'forare', aktiv: false, maskin_typ: 'Harvester' },
  { id: 'h8', namn: 'H8E -26', roll: 'maskin', aktiv: false, maskin_typ: 'Harvester' },
]

describe('valjMottagare', () => {
  it('Alla = alla aktiva utom avsändaren, aldrig maskinkonton eller den som slutat', () => {
    expect(valjMottagare(P, 'alla', 'ma').map(p => p.id)).toEqual(['da', 'jo', 'mx', 'oc', 'os', 'st'])
  })
  it('Skördare och skotare efter maskinens typ; utan maskin bara Alla', () => {
    expect(valjMottagare(P, 'skordare', 'ma').map(p => p.id)).toEqual(['jo', 'os', 'st'])
    expect(valjMottagare(P, 'skotare', 'ma').map(p => p.id)).toEqual(['da', 'mx', 'oc'])
    expect(valjMottagare(P, 'skordare', 'jo').map(p => p.id)).toEqual(['os', 'st'])
  })
})

describe('texter', () => {
  it('gruppText och settText', () => {
    expect(gruppText('alla', 6)).toBe('Alla · 6 personer får en notis direkt')
    expect(gruppText('skotare', 1)).toBe('Alla på skotarna · 1 person får en notis direkt')
    expect(gruppText('skordare', 0)).toBe('Alla på skördarna – ingen att skicka till')
    expect(settText(5, 7)).toBe('5 av 7 har sett')
    expect(settText(7, 7)).toBe('Alla har sett')
    expect(settText(1, 1)).toBe('Har sett')
  })

  it('utskickVy: vem som sett, vem som inte sett, orange tills alla sett', () => {
    const u: Utskick = {
      id: 'u1', text: 'Brandrisk 4 i morgon', grupp: 'alla', skapad_av: 'ma', skapad_at: '2026-11-30T13:05:00Z',
      mottagare: [
        { medarbetare_id: 'st', namn: 'Stefan Karlsson', telefon: '070', uppfattat_at: null, paminnd_at: null },
        { medarbetare_id: 'da', namn: 'Daniel Johansson', telefon: null, uppfattat_at: '2026-11-30T13:20:00Z', paminnd_at: null },
      ],
    }
    const v = utskickVy(u, 'ma', () => 'Martin', '2026-11-30')
    expect(v.under).toBe('Du · 14:05 · 1 av 2 har sett')
    expect(v.ton).toBe('orange')
    expect(v.sett).toEqual([{ id: 'da', namn: 'Daniel', tid: '14:20' }])
    expect(v.inteSett).toEqual([{ id: 'st', namn: 'Stefan', telefon: '070', paminnd: null, ingenNotis: false }])
    expect(v.kanTaBort).toBe(true)
    const j = utskickVy(u, 'jo', () => 'Martin', '2026-11-30')
    expect(j.under.startsWith('Martin · ')).toBe(true)
    expect(j.kanTaBort).toBe(false)
  })

  it('utskickVy: ingen notis bara när det är KÄNT att personen saknar telefon med notiser', () => {
    const bas = { telefon: '070', uppfattat_at: null, paminnd_at: null }
    const u: Utskick = {
      id: 'u1', text: 'x', grupp: 'alla', skapad_av: 'ma', skapad_at: '2026-11-30T13:05:00Z',
      mottagare: [
        { medarbetare_id: 'a', namn: 'Anna', ...bas, harNotis: false },
        { medarbetare_id: 'b', namn: 'Bo', ...bas, harNotis: true },
        { medarbetare_id: 'c', namn: 'Cia', ...bas, harNotis: null },
      ],
    }
    const v = utskickVy(u, 'ma', () => 'Martin', '2026-11-30')
    expect(v.inteSett.map(p => [p.id, p.ingenNotis])).toEqual([['a', true], ['b', false], ['c', false]])
  })
})
