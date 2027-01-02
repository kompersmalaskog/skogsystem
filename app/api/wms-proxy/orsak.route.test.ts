import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { nollstallStrypning } from '@/lib/skogsstyrelsen/fel'
import { GET, POST } from './route'

// Volymberäkningen gick via POST och visade bara "API 502". Nu bär svaret orsaken (cause.code) och värden.
const fetchFailed = (code: string) => Object.assign(new TypeError('fetch failed'), { cause: Object.assign(new Error('connect timeout'), { code }) })
const SGD = 'https://geodata.skogsstyrelsen.se/arcgis/rest/services/Publikt/SkogligaGrunddata_3_1/ImageServer'

beforeEach(() => {
  nollstallStrypning()
  vi.stubEnv('SKS_WMS_USER', 'u'); vi.stubEnv('SKS_WMS_PASS', 'p')
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://db.example'); vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'servicenyckel')
  vi.spyOn(console, 'error').mockImplementation(() => {}); vi.spyOn(console, 'log').mockImplementation(() => {})
})
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks() })

const post = (targetUrl: string) => POST(new NextRequest('http://x/api/wms-proxy', { method: 'POST', body: JSON.stringify({ targetUrl, body: 'f=json' }) }))

describe('wms-proxy POST', () => {
  it('svarar 502 med orsak och värd när anslutningen faller, och loggar i fart_logg', async () => {
    const f = vi.fn(async (url: string, _init?: RequestInit) => {
      if (String(url).startsWith('https://db.example')) return new Response(null, { status: 201 })
      throw fetchFailed('UND_ERR_CONNECT_TIMEOUT')
    })
    vi.stubGlobal('fetch', f)
    const r = await post(`${SGD}/computeStatisticsHistograms`)
    expect(r.status).toBe(502)
    expect(await r.json()).toEqual({ error: 'fetch failed', orsak: 'UND_ERR_CONNECT_TIMEOUT', vard: 'geodata.skogsstyrelsen.se' })
    const logg = f.mock.calls.find((c) => String(c[0]).endsWith('/rest/v1/fart_logg'))
    expect(logg).toBeTruthy()
    expect(JSON.parse(String((logg![1] as RequestInit).body))).toMatchObject({ namn: 'sks:wms-proxy-post', detalj: { orsak: 'UND_ERR_CONNECT_TIMEOUT', vard: 'geodata.skogsstyrelsen.se' } })
  })

  it('skickar Skogsstyrelsens egen status vidare som förut och loggar den', async () => {
    const f = vi.fn(async (url: string, _init?: RequestInit) => String(url).startsWith('https://db.example') ? new Response(null, { status: 201 }) : new Response('nej', { status: 403 }))
    vi.stubGlobal('fetch', f)
    const r = await post(`${SGD}/computeStatisticsHistograms`)
    expect(r.status).toBe(403)
    const logg = f.mock.calls.find((c) => String(c[0]).endsWith('/rest/v1/fart_logg'))
    expect(JSON.parse(String((logg![1] as RequestInit).body)).detalj).toMatchObject({ status: 403, orsak: null })
  })

  it('ändrar inget för ett nekat värdnamn', async () => {
    const f = vi.fn(); vi.stubGlobal('fetch', f)
    const r = await post('https://annan.example/x')
    expect(r.status).toBe(403)
    expect(f).not.toHaveBeenCalled()
  })
})

describe('wms-proxy GET', () => {
  it('svarar 502 med orsak och värd när anslutningen faller', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (String(url).startsWith('https://db.example')) return new Response(null, { status: 201 })
      throw fetchFailed('UND_ERR_CONNECT_TIMEOUT')
    }))
    const r = await GET(new NextRequest('http://x/api/wms-proxy?layer=sks_markfuktighet&bbox=1700000,8000000,1700100,8000100'))
    expect(r.status).toBe(502)
    expect(await r.json()).toMatchObject({ error: 'fetch failed', orsak: 'UND_ERR_CONNECT_TIMEOUT', vard: 'geodata.skogsstyrelsen.se' })
  })
})
