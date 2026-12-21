import { describe, it, expect, vi } from 'vitest'
import { DB_FEL_PUSH_MIN, Strypare, arDbFelStatus, byggDbFelNotis, dbFelNu, dbFelPush, dbFelUr, kontrolleraDbFel, medDbFelLogg, tabellUr } from './regel'

const URL300 = 'https://x.supabase.co/rest/v1/info_utskick_mottagare?select=a%2Cb&medarbetare_id=eq.1'

describe('vad som är ett databasfel', () => {
  it('300, 400 och 5xx räknas; vanliga svar gör det inte', () => {
    for (const s of [300, 400, 500, 503]) expect(arDbFelStatus(s)).toBe(true)
    for (const s of [200, 201, 204, 401, 403, 404, 406, 409, 416]) expect(arDbFelStatus(s)).toBe(false)
  })
  it('tabellen ur adressen, också rpc; annat än PostgREST är inget', () => {
    expect(tabellUr(URL300)).toBe('info_utskick_mottagare')
    expect(tabellUr('https://x/rest/v1/rpc/massa_langd')).toBe('rpc/massa_langd')
    expect(tabellUr('https://x/auth/v1/token')).toBeNull()
    expect(tabellUr('https://x/storage/v1/object/a')).toBeNull()
  })
  it('felets kod och text ur PostgREST-svaret (fallet med beskeden)', () => {
    const f = dbFelUr(URL300, 300, JSON.stringify({ code: 'PGRST201', message: "Could not embed because more than one relationship was found for 'info_utskick' and 'medarbetare'" }))
    expect(f).toMatchObject({ tabell: 'info_utskick_mottagare', status: 300, kod: 'PGRST201' })
    expect(f!.meddelande).toContain('more than one relationship')
  })
  it('db_fel själv rapporteras aldrig (ingen slinga)', () => {
    expect(dbFelUr('https://x/rest/v1/db_fel', 500, '{}')).toBeNull()
    expect(kontrolleraDbFel({ tabell: 'db_fel', status: 500 })).toBeNull()
  })
  it('från webbläsaren godtas bara ett riktigt fel', () => {
    expect(kontrolleraDbFel({ tabell: 'objekt', status: 400, kod: 'PGRST100', meddelande: 'x' })).toEqual({ tabell: 'objekt', status: 400, kod: 'PGRST100', meddelande: 'x' })
    expect(kontrolleraDbFel({ tabell: 'objekt', status: 404 })).toBeNull()
    expect(kontrolleraDbFel({ tabell: 'a b', status: 500 })).toBeNull()
    expect(kontrolleraDbFel(null)).toBeNull()
  })
})

describe('fetch runt den vanliga', () => {
  it('svaret är orört, felet rapporteras vid sidan av', async () => {
    const bas = vi.fn(async () => new Response(JSON.stringify({ code: 'PGRST201', message: 'tvetydig' }), { status: 300 }))
    const rapport = vi.fn()
    const res = await medDbFelLogg(bas as never, rapport)(URL300)
    expect(res.status).toBe(300)
    expect(await res.json()).toEqual({ code: 'PGRST201', message: 'tvetydig' })
    await new Promise(r => setTimeout(r, 0))
    expect(rapport).toHaveBeenCalledWith({ tabell: 'info_utskick_mottagare', status: 300, kod: 'PGRST201', meddelande: 'tvetydig' })
  })
  it('ett lyckat svar rapporteras inte', async () => {
    const rapport = vi.fn()
    await medDbFelLogg((async () => new Response('[]', { status: 200 })) as never, rapport)(URL300)
    await new Promise(r => setTimeout(r, 0))
    expect(rapport).not.toHaveBeenCalled()
  })
})

describe('strypning, Datahälsa och push', () => {
  it('samma fel högst en gång per minut', () => {
    const s = new Strypare(60000)
    const f = { tabell: 'a', status: 300, kod: 'X', meddelande: null }
    expect(s.slapp(f, 0)).toBe(true)
    expect(s.slapp(f, 30000)).toBe(false)
    expect(s.slapp({ ...f, kod: 'Y' }, 30000)).toBe(true)
    expect(s.slapp(f, 61000)).toBe(true)
  })
  it('Datahälsa: från tre gånger på ett dygn', () => {
    const g = (antal: number) => ({ tabell: 'a', status: 300, kod: null, meddelande: null, antal, senast: '2026-12-21T10:00:00Z' })
    expect(dbFelNu([g(2), g(3)]).map(x => x.antal)).toEqual([3])
  })
  it('push: grupperar per fel, bara från gränsen, en nyckel per dag', () => {
    const r = (tabell: string, n: number) => Array.from({ length: n }, (_, i) => ({ tabell, status: 300, kod: 'PGRST201', meddelande: 'm', skapad_at: `2026-12-21T10:0${i}:00Z` }))
    const p = dbFelPush([...r('a', DB_FEL_PUSH_MIN), ...r('b', DB_FEL_PUSH_MIN - 1)], '2026-12-21')
    expect(p).toHaveLength(1)
    expect(p[0]).toMatchObject({ tabell: 'a', antal: DB_FEL_PUSH_MIN, nyckel: 'dbfel:a:300:PGRST201:2026-12-21' })
  })
  it('notisen: text ur raden, öppnar Datahälsa, gammal hoppas över', () => {
    const u = byggDbFelNotis({ payload: { tabell: 'a', text: 'Databasen fick inte ihop frågan' }, skapad_at: new Date().toISOString() })
    expect(u).toMatchObject({ typ: 'skicka', meddelande: { title: 'Databasen svarar fel', url: '/datahalsa' } })
    expect(byggDbFelNotis({ payload: {}, skapad_at: '2020-01-01T00:00:00Z' }).typ).toBe('hoppa_over')
  })
})
