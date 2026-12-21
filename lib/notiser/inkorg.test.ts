import { describe, expect, it, vi } from 'vitest'
import { lasNotiser, sparaNotiser } from './inkorg'

function fake(upsert: (...a: any[]) => any) {
  return { from: vi.fn(() => ({ upsert })) } as any
}

describe('sparaNotiser', () => {
  it('sparar med grupp och kalla, ignorerar dubbletter', async () => {
    const upsert = vi.fn(async () => ({ error: null }))
    await sparaNotiser(fake(upsert), [{ medarbetare_id: 'm', typ: 'import_larm', titel: 'Importen', text: 'x', url: '/datahalsa', kalla: 'ko:1' }])
    expect(upsert).toHaveBeenCalledWith(
      [{ medarbetare_id: 'm', typ: 'import_larm', titel: 'Importen', text: 'x', url: '/datahalsa', grupp: 'import', kalla: 'ko:1' }],
      { onConflict: 'kalla', ignoreDuplicates: true },
    )
  })

  it('ett fel fäller aldrig utskicket', async () => {
    await expect(sparaNotiser(fake(async () => { throw new Error('nät') }), [{ medarbetare_id: 'm', typ: 't', titel: 'T', text: '' }])).resolves.toBeUndefined()
    await expect(sparaNotiser(fake(async () => ({ error: { message: 'saknas' } })), [{ medarbetare_id: 'm', typ: 't', titel: 'T', text: '' }])).resolves.toBeUndefined()
  })

  it('utan mottagare eller titel sparas inget', async () => {
    const upsert = vi.fn()
    await sparaNotiser(fake(upsert), [{ medarbetare_id: '', typ: 't', titel: 'T', text: '' }, { medarbetare_id: 'm', typ: 't', titel: '', text: '' }])
    expect(upsert).not.toHaveBeenCalled()
  })
})

describe('lasNotiser', () => {
  function kedja(svar: any) {
    const k: any = {}
    for (const m of ['select', 'eq', 'gte', 'order', 'limit']) k[m] = () => k
    k.then = (res: any) => res(svar)
    return k
  }

  it('beskeden till förarna kommer med, också de redan uppfattade; saknad tabell är inget fel', async () => {
    const sb = { from: (t: string) => kedja(t === 'notis_inkorg'
      ? { data: null, error: { code: 'PGRST205', message: 'Could not find the table public.notis_inkorg in the schema cache' } }
      : { data: [{ uppfattat_at: '2026-12-20T10:00:00Z', utskick: { id: 'u1', text: 'Lediga 22–24 dec', skapad_at: '2026-12-20T09:00:00Z', fran: { namn: 'Martin Lindqvist' } } }], error: null }) } as any
    const resultat = await lasNotiser(sb, 'm')
    expect(resultat.filter(n => !n.id.startsWith('skickat:'))).toEqual([
      { id: 'utskick:u1', typ: 'info_utskick', titel: 'Från Martin', text: 'Lediga 22–24 dec', url: null, grupp: null, skapad_at: '2026-12-20T09:00:00Z', oppnad_at: '2026-12-20T10:00:00Z' },
    ])
  })

  it('det jag själv skickat syns, som läst, med hur många som sett det', async () => {
    const sb = { from: (t: string) => kedja(
      t === 'notis_inkorg' ? { data: [], error: null }
      : t === 'info_utskick_mottagare' ? { data: [], error: null }
      : { data: [{ id: 'u1', text: 'Vi är lediga', skapad_at: '2026-12-16T17:51:00Z', mottagare: [{ uppfattat_at: '2026-12-17T07:00:00Z' }, { uppfattat_at: null }, { uppfattat_at: '2026-12-17T08:00:00Z' }] }], error: null }) } as any
    const r = await lasNotiser(sb, 'm')
    expect(r).toHaveLength(1)
    expect(r[0]).toMatchObject({ id: 'skickat:u1', text: 'Vi är lediga', url: '/info', oppnad_at: '2026-12-16T17:51:00Z' })
    expect(r[0].titel).toMatch(/^Du skickade · /)
    expect(r[0].titel).toContain('2')
  })

  it('ett riktigt läsfel kastar', async () => {
    const sb = { from: (t: string) => kedja(t === 'notis_inkorg' ? { data: null, error: { code: '500', message: 'nere' } } : { data: [], error: null }) } as any
    await expect(lasNotiser(sb, 'm')).rejects.toThrow('nere')
  })
})

describe('frågorna mot PostgREST', () => {
  it('avsändaren pekas ut med sin FK (utan den finns två vägar till medarbetare och PostgREST svarar 300)', async () => {
    const { readFileSync } = await import('node:fs')
    const kod = readFileSync('lib/notiser/inkorg.ts', 'utf8')
    expect(kod).toContain('medarbetare!info_utskick_skapad_av_fkey(namn)')
    expect(kod).not.toMatch(/fran:medarbetare\(/)
  })
})

describe('förarnas besked på startsidan', () => {
  it('samma FK-hint i mina besked (utan den svarade PostgREST 300 och kortet visades aldrig)', async () => {
    const { readFileSync } = await import('node:fs')
    const kod = readFileSync('lib/info/utskickServer.ts', 'utf8')
    expect(kod).not.toMatch(/fran:medarbetare\(/)
    expect(kod).toContain('medarbetare!info_utskick_skapad_av_fkey(namn)')
  })
})
