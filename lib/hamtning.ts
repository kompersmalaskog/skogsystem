// Hämtningar som aldrig får lämna föraren utan data tyst (2026-12-03, Martin: "utan markeringar ser föraren inga symboler och inget larmar").
//
// Orsaken som hittades: @supabase/auth-js serialiserar session/token via navigator.locks, och en fråga som inte får låset i tid avbryts med
// "AbortError: signal is aborted without reason" (lib/supabaseRetry). Det är övergående — men en hämtning som tog felet som ett vanligt fel gav upp
// efter ett försök, och markeringarna blev kvar tomma tills något annat råkade hämta om dem.
//
// hamtaMedBackoff gör två saker: (1) en abort tas om direkt (kort, `medAbortRetry`), (2) allt annat som felar tas om med växande väntetid
// (1, 2, 4, 8, 15, 30, 60 s, sedan var 60:e) TILLS det lyckas eller anroparen avbryter — och väcks av `online`. Varje misslyckat försök och varje
// återhämtning loggas tyst till fart_logg (namn `hamtning:<vad>:fel|ok-efter-retry|ok`), så att det syns i prod om en maskin någonsin fick tomt.

import { laggTill } from '@/lib/fart/fartLogg'
import { vyNamn } from '@/lib/fart/fartLogg'
import { arAbortFel, medAbortRetry } from '@/lib/supabaseRetry'

export const HAMTNING_BACKOFF_MS = [1000, 2000, 4000, 8000, 15000, 30000, 60000] as const
/** Väntetid efter försök nr `forsok` (1 = första misslyckade). */
export const hamtningBackoffMs = (forsok: number): number => HAMTNING_BACKOFF_MS[Math.min(Math.max(1, Math.floor(forsok)), HAMTNING_BACKOFF_MS.length) - 1]

/** Felet som text utan innehåll: "AbortError: signal is aborted without reason", "PGRST301: …". Högst 120 tecken. */
export function felText(error: unknown): string {
  if (!error) return ''
  const e = error as { name?: string; code?: string; message?: string }
  const delar = [e.name, e.code, e.message].filter((x) => typeof x === 'string' && x).join(': ')
  return (delar || String(error)).replace(/\s+/g, ' ').slice(0, 120)
}

type Detalj = Record<string, number | string | null>

/** En rad i den tysta loggen (fart_logg, slag 'anrop'). Ett fel här får aldrig röra hämtningen. */
export function loggaHamtning(namn: string, ms: number, detalj?: Detalj): void {
  try {
    laggTill({ slag: 'anrop', namn: `hamtning:${namn}`, ms: Math.max(0, Math.min(Number.isFinite(ms) ? ms : 0, 600_000)), vy: typeof window !== 'undefined' ? vyNamn(window.location?.pathname ?? '/') : '/', ...(detalj ? { detalj } : {}) })
  } catch { /* */ }
}

/** Väntar `ms`, men vaknar direkt när nätet kommer tillbaka. */
export function sovTillNatEllerTid(ms: number): Promise<void> {
  return new Promise((klar) => {
    let t: ReturnType<typeof setTimeout> | null = null
    const gor = () => { if (t) clearTimeout(t); try { window.removeEventListener('online', gor) } catch { /* */ } klar() }
    t = setTimeout(gor, ms)
    try { window.addEventListener('online', gor) } catch { /* */ }
  })
}

export interface HamtaOpt {
  /** true → sluta försöka (effekten städades, objektet byttes). */
  avbruten?: () => boolean
  /** Ersätt väntan (tester). Standard: tid eller `online`. */
  sov?: (ms: number) => Promise<void>
  nu?: () => number
  /** Högst så här många misslyckade försök (standard: oändligt). */
  maxForsok?: number
  /** Logga också en lyckad hämtning direkt (utan tidigare fel)? Standard nej — den som vill ha "ok-raden" loggar själv, med innehåll. */
  loggaOk?: boolean
  /** Extra uppgifter på raderna (t.ex. objektets antal). */
  detalj?: Detalj
  /** true = felet går aldrig över (saknad funktion/tabell): ge upp i stället för att försöka igen för evigt. */
  permanent?: (error: any) => boolean
}

/** Saknad RPC/tabell (migrationen ej körd) eller ingen behörighet: går inte över av att vänta. */
export const arPermanentDbFel = (error: any): boolean => {
  const kod = String(error?.code ?? '')
  return kod === 'PGRST202' || kod === 'PGRST205' || kod === '42883' || kod === '42P01' || kod === '42501'
}

export type HamtaSvar<T> = { data: T; error: null; forsok: number } | { data: null; error: unknown; forsok: number; avbruten: boolean }

/**
 * Kör `gor` (en supabase-fråga som ger { data, error }) tills den lyckas. Abort tas om direkt tre gånger; övriga fel och kvarstående abort väntar enligt
 * backoff och försöker igen. Returnerar först när det lyckats — eller när `avbruten`/`maxForsok` säger stopp.
 */
export async function hamtaMedBackoff<T>(namn: string, gor: () => PromiseLike<{ data: T; error: any }>, o: HamtaOpt = {}): Promise<HamtaSvar<T>> {
  const nu = o.nu ?? (() => Date.now())
  const sov = o.sov ?? sovTillNatEllerTid
  const forst = nu()
  let forsok = 0
  let senasteFel: unknown = null
  for (;;) {
    if (o.avbruten?.()) return { data: null, error: senasteFel, forsok, avbruten: true }
    let res: { data: T; error: any }
    try { res = await medAbortRetry(gor, 3) } catch (e) { res = { data: null as any, error: e } }
    if (o.avbruten?.()) return { data: null, error: senasteFel, forsok, avbruten: true }
    if (!res.error) {
      if (forsok > 0) loggaHamtning(`${namn}:ok-efter-retry`, nu() - forst, { forsok, ...o.detalj })
      else if (o.loggaOk) loggaHamtning(`${namn}:ok`, nu() - forst, { forsok: 0, ...o.detalj })
      return { data: res.data, error: null, forsok }
    }
    forsok++
    senasteFel = res.error
    loggaHamtning(`${namn}:fel`, nu() - forst, { fel: felText(res.error), forsok, abort: arAbortFel(res.error) ? 1 : 0, ...o.detalj })
    if ((o.maxForsok != null && forsok >= o.maxForsok) || o.permanent?.(res.error)) return { data: null, error: res.error, forsok, avbruten: false }
    await sov(hamtningBackoffMs(forsok))
  }
}

/** Raden i körvyn när serverns markeringar inte lästs efter 10 s. Med en sparad bild i enheten syns symbolerna men kan vara inaktuella; utan den är kartan tom. */
export const markeringarSaknasText = (harLokala: boolean): string =>
  harLokala ? 'Symbolerna kan vara inaktuella – kontrollera täckningen' : 'Symbolerna laddas inte – kontrollera täckningen'
