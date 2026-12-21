import { describe, it, expect } from 'vitest'
import { lasHarNotis } from './utskickServer'

function sb(svar: { data: unknown; error: unknown }, logg: string[]) {
  const k: any = { then: (r: any) => r(svar) }
  k.select = (s: string) => { logg.push(`select:${s}`); return k }
  k.in = () => k
  k.is = (col: string, v: unknown) => { logg.push(`is:${col}=${v}`); return k }
  return { from: (t: string) => { logg.push(`from:${t}`); return k } } as any
}

describe('lasHarNotis', () => {
  it('bara personens egna enheter räknas (maskinens enhet är inte personens)', async () => {
    const logg: string[] = []
    const r = await lasHarNotis(sb({ data: [{ medarbetare_id: 'a' }, { medarbetare_id: null }], error: null }, logg), ['a', 'b'])
    expect([...r!]).toEqual(['a'])
    expect(logg).toContain('is:maskin_id=null')
  })
  it('läsfel = null, aldrig "ingen har notiser"', async () => {
    expect(await lasHarNotis(sb({ data: null, error: { message: 'nere' } }, []), ['a'])).toBeNull()
  })
  it('inga personer = ingen fråga', async () => {
    const logg: string[] = []
    expect([...(await lasHarNotis(sb({ data: [], error: null }, logg), []))!]).toEqual([])
    expect(logg).toEqual([])
  })
})
