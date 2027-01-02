import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { byggRad, felInfo, loggaSksFel, medOrsak, nollstallStrypning, orsakUr, SKS_FEL_STRYP_MS, vardUr } from './fel'

/** Så här ser Nodes "fetch failed" ut: TypeError utan egen kod, orsaken ligger i cause. */
const fetchFailed = (code: string) => Object.assign(new TypeError('fetch failed'), { cause: Object.assign(new Error('connect timeout'), { code }) })

beforeEach(() => nollstallStrypning())
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks() })

describe('orsakUr', () => {
  it('läser cause.code ur Nodes "fetch failed"', () => {
    expect(orsakUr(fetchFailed('UND_ERR_CONNECT_TIMEOUT'))).toBe('UND_ERR_CONNECT_TIMEOUT')
    expect(orsakUr(fetchFailed('ENOTFOUND'))).toBe('ENOTFOUND')
  })
  it('läser första koden i en AggregateError-orsak (ETIMEDOUT mot flera adresser)', () => {
    const e = Object.assign(new TypeError('fetch failed'), { cause: Object.assign(new Error(''), { errors: [{ code: 'ETIMEDOUT' }, { code: 'ENETUNREACH' }] }) })
    expect(orsakUr(e)).toBe('ETIMEDOUT')
  })
  it('faller tillbaka på felets namn när orsak saknas (tidsgräns via AbortController)', () => {
    expect(orsakUr(new DOMException('aborted', 'AbortError'))).toBe('AbortError')
    expect(orsakUr(Object.assign(new Error('x'), { name: 'TimeoutError' }))).toBe('TimeoutError')
  })
  it('ger OKAND för det som inte liknar en kod (aldrig fri text i loggen)', () => {
    expect(orsakUr(null)).toBe('OKAND')
    expect(orsakUr('sträng')).toBe('OKAND')
    expect(orsakUr({ cause: { code: 'har mellanslag och https://hemlig.se?x=1' } })).toBe('OKAND')
  })
})

describe('vardUr / felInfo', () => {
  it('ger bara värdnamnet — inga parametrar, ingen inloggning', () => {
    expect(vardUr('https://user:pass@geodata.skogsstyrelsen.se/arcgis/x?token=hemlig&a=1')).toBe('geodata.skogsstyrelsen.se')
    expect(vardUr('inte en adress')).toBeNull()
  })
  it('felInfo samlar orsak och värd', () => {
    expect(felInfo(fetchFailed('UND_ERR_CONNECT_TIMEOUT'), 'https://geodpags.skogsstyrelsen.se/arcgis/rest/services/x/MapServer/0/query?where=1')).toEqual({ orsak: 'UND_ERR_CONNECT_TIMEOUT', vard: 'geodpags.skogsstyrelsen.se' })
  })
})

describe('medOrsak', () => {
  it('lägger orsaken efter meddelandet utan att ändra början', () => {
    expect(medOrsak(fetchFailed('UND_ERR_CONNECT_TIMEOUT'))).toBe('fetch failed (UND_ERR_CONNECT_TIMEOUT)')
  })
  it('lägger inte till en okänd orsak eller en som redan står där', () => {
    expect(medOrsak(new Error('svar 502: x'))).toBe('svar 502: x (Error)')
    expect(medOrsak('bara text')).toBe('bara text')
    expect(medOrsak(new Error('UND_ERR_CONNECT_TIMEOUT redan här'))).toContain('UND_ERR_CONNECT_TIMEOUT redan här')
  })
})

describe('byggRad', () => {
  const r = { kalla: 'ritad-laser', vy: '/api/ritad-karta/laser', url: 'https://geodata.skogsstyrelsen.se/arcgis/rest/services/Publikt/X/ImageServer/exportImage?bbox=1,2', ms: 10_312.4, orsak: 'UND_ERR_CONNECT_TIMEOUT', text: '  lång\n  text ' }
  it('bygger en fart_logg-rad med värd, orsak och status', () => {
    const b = byggRad({ ...r, status: 502 }, 1000)!
    expect(b.rad).toMatchObject({ enhet: 'server', vy: '/api/ritad-karta/laser', slag: 'anrop', namn: 'sks:ritad-laser', ms: 10312 })
    expect(b.rad.detalj).toEqual({ kalla: 'ritad-laser', vard: 'geodata.skogsstyrelsen.se', status: 502, orsak: 'UND_ERR_CONNECT_TIMEOUT', text: 'lång text' })
    expect(JSON.stringify(b.rad)).not.toContain('bbox')
  })
  it('kapar texten vid 120 tecken', () => {
    expect(String((byggRad({ ...r, text: 'x'.repeat(500) }, 1)!.rad.detalj as { text: string }).text)).toHaveLength(120)
  })
})

describe('loggaSksFel', () => {
  const r = { kalla: 'wms-proxy-post', vy: '/api/wms-proxy', url: 'https://geodata.skogsstyrelsen.se/arcgis/rest/services/Publikt/SkogligaGrunddata_3_1/ImageServer/computeStatisticsHistograms', ms: 10_400, orsak: 'UND_ERR_CONNECT_TIMEOUT' }

  it('skriver EN rad i fart_logg med service-nyckeln, och strypar en upprepning', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://db.example')
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'servicenyckel')
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const f = vi.fn().mockResolvedValue(new Response(null, { status: 201 }))
    vi.stubGlobal('fetch', f)
    await loggaSksFel(r)
    await loggaSksFel(r)
    expect(f).toHaveBeenCalledTimes(1)
    const [url, init] = f.mock.calls[0]
    expect(url).toBe('https://db.example/rest/v1/fart_logg')
    expect((init as RequestInit).method).toBe('POST')
    const rad = JSON.parse(String((init as RequestInit).body))
    expect(rad).toMatchObject({ enhet: 'server', slag: 'anrop', namn: 'sks:wms-proxy-post', ms: 10400 })
    expect(rad.detalj).toMatchObject({ vard: 'geodata.skogsstyrelsen.se', orsak: 'UND_ERR_CONNECT_TIMEOUT' })
  })

  it('släpper ett annat fel direkt och samma fel igen efter en minut', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://db.example')
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'k')
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const f = vi.fn().mockResolvedValue(new Response(null, { status: 201 }))
    vi.stubGlobal('fetch', f)
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      vi.setSystemTime(1_000_000)
      await loggaSksFel(r)
      vi.setSystemTime(1_000_000 + SKS_FEL_STRYP_MS - 1)
      await loggaSksFel(r)
      expect(f).toHaveBeenCalledTimes(1)
      await loggaSksFel({ ...r, orsak: 'ETIMEDOUT' })
      expect(f).toHaveBeenCalledTimes(2)
      vi.setSystemTime(1_000_000 + SKS_FEL_STRYP_MS)
      await loggaSksFel(r)
      expect(f).toHaveBeenCalledTimes(3)
    } finally { vi.useRealTimers() }
  })

  it('kastar aldrig — inte när skrivningen faller och inte när nyckel saknas', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://db.example')
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'k')
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(fetchFailed('ECONNRESET')))
    await expect(loggaSksFel(r)).resolves.toBeUndefined()
    nollstallStrypning()
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', '')
    const f = vi.fn()
    vi.stubGlobal('fetch', f)
    await expect(loggaSksFel(r)).resolves.toBeUndefined()
    expect(f).not.toHaveBeenCalled()
  })

  it('loggar i konsolen med värd och orsak', async () => {
    const e = vi.spyOn(console, 'error').mockImplementation(() => {})
    await loggaSksFel(r)
    expect(String(e.mock.calls[0][0])).toContain('orsak=UND_ERR_CONNECT_TIMEOUT')
    expect(String(e.mock.calls[0][0])).toContain('vard=geodata.skogsstyrelsen.se')
  })
})
