/**
 * Observatörer för H8-mätningen (2026-12-02, lib/fart/matt): databashämtningar och Long Animation Frames. Båda passiva (PerformanceObserver — inget lindas, ingen global ändras).
 *
 * LoAF (`long-animation-frame`, Chrome 123+) säger VILKET skript som tog tiden (källfil, funktion, teckenposition, vad som anropade det). Viktig begränsning: en bildruta
 * mäts bara när webbläsaren ritar — ett DOLT huvudfönster ritar inget, så LoAF kan vara tomt just då. Därför mäter vi också tiden per namngiven del (matt.mt/tid) som
 * fungerar oavsett synlighet. Läs båda: LoAF säger "vilken funktion", mt/tid säger "vilken del av appen".
 */
import { anropNamn } from './fartLogg';
import { rakna } from './matt';

/** Fil och teckenposition kortade så att en rad rymmer dem: ".../page-ab12cd.js:48213". Minifierad kod har inga bra funktionsnamn — positionen går att slå upp med källkartan. */
export function skriptNamn(s: { sourceURL?: string; sourceFunctionName?: string; sourceCharPosition?: number; invokerType?: string; invoker?: string }): string {
  let fil = '';
  try { const u = new URL(s.sourceURL || '', 'http://x'); fil = u.pathname.split('/').pop() || ''; } catch { fil = String(s.sourceURL || '').split('/').pop() || ''; }
  fil = fil.split('?')[0].slice(-34);
  const fn = (s.sourceFunctionName || '').slice(0, 30) || (s.invokerType === 'event-listener' ? `on:${String(s.invoker || '').slice(0, 20)}` : s.invokerType || '?');
  const pos = typeof s.sourceCharPosition === 'number' && s.sourceCharPosition >= 0 ? `:${s.sourceCharPosition}` : '';
  return `${fn}@${fil}${pos}`;
}

interface LoafSkript { duration: number; sourceURL?: string; sourceFunctionName?: string; sourceCharPosition?: number; invokerType?: string; invoker?: string }
interface LoafEntry { duration: number; blockingDuration?: number; startTime: number; renderStart?: number; styleAndLayoutStart?: number; scripts?: LoafSkript[] }

export interface LoafMinut { n: number; ms: number; blockMs: number; skriptMs: number; stilMs: number; maxMs: number; topp: string[] }

const KEY_MAX = 120;   // högst så många olika skript per minut (skräpskydd — minnet är begränsat av detta, inte av tiden)

export class LoafSamlare {
  private n = 0; private ms = 0; private blockMs = 0; private skriptMs = 0; private stilMs = 0; private maxMs = 0;
  private per = new Map<string, { ms: number; n: number }>();
  private obs: PerformanceObserver | null = null;

  /** Matar en post. Exponerad så att test kan mata utan webbläsare. */
  mata(e: LoafEntry): void {
    this.n++; this.ms += e.duration; this.blockMs += e.blockingDuration ?? 0;
    if (e.duration > this.maxMs) this.maxMs = e.duration;
    if (e.styleAndLayoutStart && e.styleAndLayoutStart > 0) this.stilMs += Math.max(0, e.startTime + e.duration - e.styleAndLayoutStart);
    for (const s of e.scripts ?? []) {
      this.skriptMs += s.duration;
      const k = skriptNamn(s);
      const f = this.per.get(k);
      if (f) { f.ms += s.duration; f.n++; } else if (this.per.size < KEY_MAX) this.per.set(k, { ms: s.duration, n: 1 });
    }
  }

  /** Startar observatören. false = webbläsaren saknar LoAF (då är `n` bara 0 och raden säger det). */
  start(): boolean {
    try {
      const stod = (PerformanceObserver as unknown as { supportedEntryTypes?: string[] }).supportedEntryTypes;
      if (!stod?.includes('long-animation-frame')) return false;
      this.obs = new PerformanceObserver((l) => { for (const e of l.getEntries()) { try { this.mata(e as unknown as LoafEntry); } catch { /* */ } } });
      this.obs.observe({ type: 'long-animation-frame', buffered: false } as PerformanceObserverInit);
      return true;
    } catch { return false; }
  }
  stop(): void { try { this.obs?.disconnect(); } catch { /* */ } this.obs = null; }

  /** Läs och nolla. De tre skript som tog mest tid, som "fn@fil:pos 412ms×9". */
  taMinut(topp = 3): LoafMinut {
    const t = Array.from(this.per.entries()).sort((a, b) => b[1].ms - a[1].ms).slice(0, topp).map(([k, v]) => `${k} ${Math.round(v.ms)}ms×${v.n}`);
    const ut: LoafMinut = { n: this.n, ms: Math.round(this.ms), blockMs: Math.round(this.blockMs), skriptMs: Math.round(this.skriptMs), stilMs: Math.round(this.stilMs), maxMs: Math.round(this.maxMs), topp: t };
    this.n = 0; this.ms = 0; this.blockMs = 0; this.skriptMs = 0; this.stilMs = 0; this.maxMs = 0; this.per.clear();
    return ut;
  }
}

/** Räknar databas-/serveranrop som SLUTAT (resource timing): `hamtDb` (tabeller + rpc), `hamtApi` (appens egna /api), `hamtLagring`, `hamtOvr`. Passivt. Returnerar städfunktionen. */
export function startaHamtningsRaknare(egen = typeof location !== 'undefined' ? location.origin : 'http://x'): () => void {
  try {
    const obs = new PerformanceObserver((l) => {
      for (const e of l.getEntries() as PerformanceResourceTiming[]) {
        if (e.initiatorType !== 'fetch' && e.initiatorType !== 'xmlhttprequest') continue;
        const namn = anropNamn(e.name, egen);
        if (!namn) continue;   // kartrutor, sidans egna filer och mätningens egen tabell räknas inte
        rakna(namn.startsWith('db:') || namn.startsWith('rpc:') ? 'hamtDb' : namn.startsWith('/api/') ? 'hamtApi' : namn === 'lagring' ? 'hamtLagring' : 'hamtOvr');
      }
    });
    obs.observe({ type: 'resource', buffered: false });
    return () => { try { obs.disconnect(); } catch { /* */ } };
  } catch { return () => { /* webbläsaren saknar mätningen */ }; }
}
