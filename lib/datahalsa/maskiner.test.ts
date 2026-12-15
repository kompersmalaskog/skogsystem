import { describe, it, expect } from 'vitest'
import { franRpc, maskinProblem, maskinRad, type MaskinLeverans } from './maskiner'

// Tisdag 9 dec 2026 kl 13:00 svensk tid.
const NU = Date.parse('2026-12-09T12:00:00Z')
const m = (o: Partial<MaskinLeverans>): MaskinLeverans => ({
  maskinId: 'PONS20SDJAA270231', namn: 'Giant', lage: 'skickar', senasteFil: '2026-12-09T11:26:00Z', filerIdag: 12,
  vanligDag: true, brukarBorja: '06:25:53.73', langstaPausDygn: 3, dygnSedan: 0, ...o,
})

describe('franRpc', () => {
  it('läser RPC-raden (prod 2026-12-09)', () => {
    expect(franRpc({ maskin_id: 'R64428', namn: 'H8E -26', lage: 'skickar', senaste_fil: '2026-12-09T09:16:05Z', filer_idag: 6, vanlig_dag: true, brukar_borja: '07:12:25.28', langsta_paus_dygn: 2, dygn_sedan: '0.1' }))
      .toEqual({ maskinId: 'R64428', namn: 'H8E -26', lage: 'skickar', senasteFil: '2026-12-09T09:16:05Z', filerIdag: 6, vanligDag: true, brukarBorja: '07:12:25.28', langstaPausDygn: 2, dygnSedan: 0.1 })
  })
  it('ett okänt läge blir grått, aldrig grönt', () => expect(franRpc({ maskin_id: 'X', lage: 'nytt' }).lage).toBe('ingen_data'))
})

describe('bara en tyst maskin är ett fel', () => {
  it.each(['skickar', 'klar', 'inte_borjat', 'vilar', 'ingen_data'] as const)('%s: inget problem', (lage) => {
    expect(maskinProblem(m({ lage }), NU)).toBeNull()
    expect(maskinRad(m({ lage }), NU).fel).toBe(false)
  })
  it('tyst mitt på dagen: sedan när, och vad man gör', () => {
    expect(maskinProblem(m({ lage: 'tyst', senasteFil: '2026-12-09T08:12:00Z' }), NU))
      .toEqual({ text: 'Giant har inte skickat sedan 09:12', gor: 'Ring föraren. Går maskinen: be hen starta om datorn i hytten.' })
    expect(maskinRad(m({ lage: 'tyst', senasteFil: '2026-12-09T08:12:00Z' }), NU)).toEqual({ text: 'Inget sedan 09:12', fel: true, dampad: false })
  })
  it('tyst hela dagen: ingenting i dag', () => {
    expect(maskinProblem(m({ lage: 'tyst', filerIdag: 0, senasteFil: '2026-12-08T15:06:00Z' }), NU)!.text).toBe('Giant har inte skickat något i dag')
    expect(maskinRad(m({ lage: 'tyst', filerIdag: 0 }), NU).text).toBe('Inget i dag · brukar börja 06:25')
  })
  it('en maskin som skickar sällan (Wisent): dygn, inte klockslag', () => {
    const w = m({ namn: 'Wisent', lage: 'tyst', vanligDag: false, filerIdag: 0, dygnSedan: 15.4, senasteFil: '2026-11-24T16:07:00Z' })
    expect(maskinProblem(w, NU)!.text).toBe('Wisent har inte skickat på 15 dygn')
    expect(maskinRad(w, NU).text).toBe('Inget på 15 dygn')
  })
})

describe('raden i kortet', () => {
  it('skickar, klar, vilar, inte börjat — i ord', () => {
    expect(maskinRad(m({}), NU).text).toBe('Skickar · senast 12:26')
    expect(maskinRad(m({ lage: 'klar', senasteFil: '2026-12-08T16:46:00Z' }), NU).text).toBe('Klar för dagen · senast i går 17:46')
    expect(maskinRad(m({ lage: 'vilar', senasteFil: '2026-12-08T16:07:00Z' }), NU)).toEqual({ text: 'Vilar i dag · senast i går 17:07', fel: false, dampad: true })
    expect(maskinRad(m({ lage: 'inte_borjat' }), NU).text).toBe('Brukar börja 06:25')
  })
})
