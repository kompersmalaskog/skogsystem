// Anrop från servern till Skogsstyrelsen (geodata.skogsstyrelsen.se, geodpags.skogsstyrelsen.se) som faller: VAD gick fel?
//
// Bakgrund (2026-01-02): Ritad, volymberäkningen och traktanalysen föll eller tog 10–13 s, men loggen sa bara "fetch failed" — Node
// lägger den riktiga orsaken i `error.cause.code` (t.ex. UND_ERR_CONNECT_TIMEOUT) och HTTP-status syntes ingenstans. Den här modulen
// plockar ut orsak, värd och status och sparar en rad i fart_logg per fel (server-skrivning med service-nyckeln, samma mönster som
// lib/dbFel/server.ts). BARA LOGGNING: inget anrop, ingen tidsgräns och inget svar ändras av den.
//
// Läs: select skapad, vy, namn, ms, detalj from fart_logg where namn like 'sks:%' order by skapad desc;
// Värden: bara värdnamnet (aldrig adress, parametrar eller inloggning) och högst 120 tecken text.

/** Samma fel från samma källa skickas högst så här ofta per serverinstans. */
export const SKS_FEL_STRYP_MS = 60_000
const TEXT_MAX = 120
const SKRIV_TIDSGRANS_MS = 2000

/** Orsaken till att ett anrop föll: Node/undici lägger koden i `cause.code`. Aldrig text som kan innehålla adresser. */
export function orsakUr(e: unknown): string {
  const err = e as { code?: unknown; name?: unknown; cause?: { code?: unknown; name?: unknown; errors?: { code?: unknown }[] } } | null | undefined
  const c = err?.cause
  const kand = [c?.code, c?.errors?.[0]?.code, err?.code, c?.name, err?.name].find((v) => typeof v === 'string' && v)
  const kod = typeof kand === 'string' ? kand : 'OKAND'
  return /^[A-Za-z0-9_.-]{1,60}$/.test(kod) ? kod : 'OKAND'
}

/** Värdnamnet ur en adress — inget annat. null om adressen inte går att läsa. */
export function vardUr(url: string): string | null {
  try { return new URL(url).hostname || null } catch { return null }
}

/** Orsak och värd för ett fel, i det format som läggs i svar ({ error, orsak, vard }) och i loggen. */
export function felInfo(e: unknown, url: string): { orsak: string; vard: string | null } {
  return { orsak: orsakUr(e), vard: vardUr(url) }
}

/** Felmeddelandet med orsaken efter: "fetch failed (UND_ERR_CONNECT_TIMEOUT)". Ändrar aldrig början av texten. */
export function medOrsak(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e)
  const orsak = orsakUr(e)
  return orsak === 'OKAND' || msg.includes(orsak) ? msg : `${msg} (${orsak})`
}

const senast = new Map<string, number>()
/** Nollställer strypningen (tester). */
export function nollstallStrypning() { senast.clear() }

export type SksFelRad = {
  /** Vilket anrop det gäller: 'ritad-laser', 'wms-proxy-post', 'traktanalys' … */
  kalla: string
  /** Routen eller jobbet (vy i fart_logg). */
  vy: string
  url: string
  /** Tid från att anropet startade tills det föll (ms). */
  ms: number
  status?: number | null
  orsak?: string | null
  text?: string | null
}

/** Raden som skrivs i fart_logg — eller null när samma fel redan loggats den senaste minuten. Ren (tiden in). */
export function byggRad(r: SksFelRad, nu: number): { rad: Record<string, unknown>; nyckel: string } | null {
  const vard = vardUr(r.url)
  const nyckel = `${r.kalla}|${vard ?? '-'}|${r.status ?? '-'}|${r.orsak ?? '-'}`
  const sist = senast.get(nyckel)
  if (sist !== undefined && nu - sist < SKS_FEL_STRYP_MS) return null
  return {
    nyckel,
    rad: {
      enhet: 'server',
      vy: r.vy.slice(0, 80),
      slag: 'anrop',
      namn: `sks:${r.kalla}`.slice(0, 80),
      ms: Math.max(0, Math.round(r.ms)),
      detalj: {
        kalla: r.kalla,
        vard,
        status: r.status ?? null,
        orsak: r.orsak ?? null,
        text: r.text ? r.text.replace(/\s+/g, ' ').trim().slice(0, TEXT_MAX) : null,
      },
    },
  }
}

/**
 * Loggar ett fel mot Skogsstyrelsen: en rad i konsolen (Vercel-loggen) och en rad i fart_logg. Kastar aldrig och ändrar inget i anropet;
 * kan skrivningen inte göras (saknad nyckel, nät) sker ingenting. Anropas med `await` på felvägen så att raden hinner skrivas innan
 * funktionen fryses (högst två sekunder).
 */
export async function loggaSksFel(r: SksFelRad): Promise<void> {
  try {
    const b = byggRad(r, Date.now())
    if (!b) return
    senast.set(b.nyckel, Date.now())
    const d = b.rad.detalj as { vard: string | null; status: number | null; orsak: string | null; text: string | null }
    console.error(`[sks-fel] ${r.kalla} vard=${d.vard ?? '-'} status=${d.status ?? '-'} orsak=${d.orsak ?? '-'} ms=${b.rad.ms}${d.text ? ` text=${d.text}` : ''}`)
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL
    const nyckel = process.env.SUPABASE_SERVICE_ROLE_KEY
    if (!url || !nyckel) return
    await fetch(`${url}/rest/v1/fart_logg`, {
      method: 'POST',
      headers: { apikey: nyckel, authorization: `Bearer ${nyckel}`, 'content-type': 'application/json', prefer: 'return=minimal' },
      body: JSON.stringify(b.rad),
      signal: AbortSignal.timeout(SKRIV_TIDSGRANS_MS),
    }).catch(() => {})
  } catch { /* loggning får aldrig fälla ett anrop */ }
}
