/**
 * Databasfel som appen får från PostgREST — så ett fel som en sida tyst sväljer blir synligt.
 *
 * Bakgrund (2026-12-21): beskeden till förarna lästes med en fråga som PostgREST inte kunde tolka (status 300, två
 * vägar till medarbetare). Sidan visade bara ingenting, och felet låg i tre veckor utan att någon märkte det.
 *
 * Både webbläsarens klient (lib/supabase) och serverns (lib/auth/admin) skickar varje svar med status 300, 400 eller 5xx
 * hit. Det sparas i tabellen db_fel, Datahälsa visar det och admin får en push. 401/403/404/406/409/416 är
 * vanliga svar (inte inloggad, nekad av RLS, ingen rad, redan finns) och räknas inte.
 *
 * Ren modul: ingen Supabase-import.
 */

export const DB_FEL_TABELL = 'db_fel'
/** Samma fel från samma ställe skickas högst så här ofta (per enhet/serverinstans). */
export const DB_FEL_STRYP_MS = 60 * 1000
/** Datahälsa: så många rader på 24 timmar gör det till ett fel nu. */
export const DB_FEL_DATAHALSA_MIN = 3
/** Push: så många rader de senaste DB_FEL_PUSH_TIMMAR timmarna ger EN push per dag och fel. */
export const DB_FEL_PUSH_MIN = 5
export const DB_FEL_PUSH_TIMMAR = 6
export const DB_FEL = 'db_fel'
export const arDbFelNotis = (typ: unknown): typ is typeof DB_FEL => typ === DB_FEL

export type DbFel = { tabell: string; status: number; kod: string | null; meddelande: string | null }

export function arDbFelStatus(status: number): boolean {
  return status === 300 || status === 400 || status >= 500
}

/** Tabellen (eller rpc/funktionen) ur en PostgREST-adress. null = inte en databasfråga. */
export function tabellUr(url: string): string | null {
  const i = url.indexOf('/rest/v1/')
  if (i < 0) return null
  const rest = url.slice(i + '/rest/v1/'.length).split(/[?#]/)[0].replace(/\/+$/, '')
  if (!rest || rest.length > 120 || !/^[a-zA-Z0-9_\-/%]+$/.test(rest)) return null
  try { return decodeURIComponent(rest) } catch { return rest }
}

const kapa = (s: unknown, n: number): string | null => (typeof s === 'string' && s.trim() ? s.trim().slice(0, n) : null)

export function dbFelUr(url: string, status: number, kropp: string | null): DbFel | null {
  if (!arDbFelStatus(status)) return null
  const tabell = tabellUr(url)
  if (!tabell || tabell === DB_FEL_TABELL) return null
  let kod: string | null = null, meddelande: string | null = null
  if (kropp) {
    try {
      const j = JSON.parse(kropp) as Record<string, unknown>
      kod = kapa(j.code, 40); meddelande = kapa(j.message ?? j.hint ?? j.details, 300)
    } catch { meddelande = kapa(kropp, 300) }
  }
  return { tabell, status, kod, meddelande }
}

/** Kontrollerar ett fel som kommer från webbläsaren innan det sparas. */
export function kontrolleraDbFel(b: unknown): DbFel | null {
  const o = (b ?? {}) as Record<string, unknown>
  const status = typeof o.status === 'number' ? o.status : NaN
  const tabell = typeof o.tabell === 'string' ? o.tabell : ''
  if (!Number.isInteger(status) || !arDbFelStatus(status) || status > 599) return null
  if (!tabell || tabell.length > 120 || tabell === DB_FEL_TABELL || !/^[a-zA-Z0-9_\-/]+$/.test(tabell)) return null
  return { tabell, status, kod: kapa(o.kod, 40), meddelande: kapa(o.meddelande, 300) }
}

export class Strypare {
  private senast = new Map<string, number>()
  constructor(private ms = DB_FEL_STRYP_MS) {}
  slapp(f: DbFel, nu = Date.now()): boolean {
    const k = `${f.tabell}|${f.status}|${f.kod ?? ''}`
    const s = this.senast.get(k)
    if (s != null && nu - s < this.ms) return false
    this.senast.set(k, nu)
    if (this.senast.size > 200) this.senast.clear()
    return true
  }
}

type Fetch = typeof fetch

/** Lägger en fetch runt den vanliga: svaret lämnas orört, ett databasfel rapporteras vid sidan av (aldrig ett fel i sig). */
export function medDbFelLogg(bas: Fetch, rapportera: (f: DbFel) => void): Fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const res = await bas(input, init)
    if (arDbFelStatus(res.status)) {
      try {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.href : (input as Request).url
        if (tabellUr(url)) {
          res.clone().text().then(t => { const f = dbFelUr(url, res.status, t); if (f) rapportera(f) }).catch(() => {})
        }
      } catch { /* mätningen får aldrig fälla frågan */ }
    }
    return res
  }) as Fetch
}

// ── Sammanställningen ──

export type DbFelGrupp = { tabell: string; status: number; kod: string | null; meddelande: string | null; antal: number; senast: string }

const STATUS_ORD = (s: number) => s === 300 ? 'fick inte ihop frågan' : s === 400 ? 'avvisade frågan' : s >= 500 ? 'gick inte att köra frågan' : 'svarade fel'

export function dbFelText(g: DbFelGrupp): string {
  return `Databasen ${STATUS_ORD(g.status)} mot ${g.tabell} · ${g.antal} ${g.antal === 1 ? 'gång' : 'gånger'}`
}

export function dbFelGor(g: DbFelGrupp): string {
  return `En sida i appen kan visa fel eller ingenting. Säg till Claude${g.kod ? ` (felkod ${g.kod})` : ''}${g.meddelande ? `: ${g.meddelande}` : '.'}`
}

/** Grupperna som är ett fel nu i Datahälsa (senaste dygnet). */
export function dbFelNu(grupper: readonly DbFelGrupp[]): DbFelGrupp[] {
  return grupper.filter(g => g.antal >= DB_FEL_DATAHALSA_MIN)
}

/** Rader de senaste timmarna → grupperna som ska ge en push. Nyckeln gör att samma fel ger en push per dag. */
export function dbFelPush(rader: readonly { tabell: string; status: number; kod: string | null; meddelande: string | null; skapad_at: string }[], datum: string): (DbFelGrupp & { nyckel: string })[] {
  const m = new Map<string, DbFelGrupp>()
  for (const r of rader) {
    const k = `${r.tabell}|${r.status}|${r.kod ?? ''}`
    const g = m.get(k)
    if (!g) m.set(k, { tabell: r.tabell, status: r.status, kod: r.kod, meddelande: r.meddelande, antal: 1, senast: r.skapad_at })
    else { g.antal++; if (r.skapad_at > g.senast) { g.senast = r.skapad_at; g.meddelande = r.meddelande ?? g.meddelande } }
  }
  return [...m.values()].filter(g => g.antal >= DB_FEL_PUSH_MIN)
    .sort((a, b) => b.antal - a.antal)
    .map(g => ({ ...g, nyckel: `dbfel:${g.tabell}:${g.status}:${g.kod ?? ''}:${datum}` }))
}

export type DbFelNotisUtfall =
  | { typ: 'skicka'; meddelande: { title: string; body: string; url: string; tag: string } }
  | { typ: 'hoppa_over'; orsak: string }

export function byggDbFelNotis(n: { payload?: Record<string, unknown> | null; skapad_at?: string | null }, nu = Date.now()): DbFelNotisUtfall {
  const koad = n.skapad_at ? Date.parse(n.skapad_at) : NaN
  if (Number.isFinite(koad) && nu - koad > 24 * 3600 * 1000) return { typ: 'hoppa_over', orsak: 'Ej skickad — för gammal (köad för mer än 24 timmar sedan)' }
  const p = n.payload ?? {}
  const tabell = typeof p.tabell === 'string' ? p.tabell : 'en tabell'
  return {
    typ: 'skicka',
    meddelande: {
      title: 'Databasen svarar fel',
      body: typeof p.text === 'string' && p.text ? p.text : `En sida i appen får fel från databasen (${tabell}). Se Datahälsa.`,
      url: '/datahalsa',
      tag: `db-fel-${tabell}`,
    },
  }
}
