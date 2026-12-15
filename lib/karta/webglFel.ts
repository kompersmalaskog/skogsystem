/**
 * WebGL-fel i kartan (2026-12-15, Martin). Maskindatorn (H8) kan tappa grafiken — då blir kartan svart eller frusen utan att något
 * säger varför. Här finns det rena: vad som räknas som ett WebGL-fel, vad förarens skärm säger, och raden som loggas tyst i fart_logg
 * så att nästa fall går att läsa i efterhand (`select * from fart_logg where namn like 'karta:webgl%'`).
 *
 * Loggen innehåller bara felets sort och en kort text (aldrig ett namn, en position eller ett objekt).
 */
import { laggTill, vyNamn } from '@/lib/fart/fartLogg'

/** init = kartan kunde inte skapas, forlorad = grafiken tappades under körning, render = kartan rapporterade ett grafikfel. */
export type WebglOrsak = 'init' | 'forlorad' | 'render'

/** Så länge en tappad grafik får försöka komma tillbaka av sig själv innan skärmen visas. */
export const WEBGL_ATERVAND_MS = 3000

/** Texten på felmeddelandet innehåller ordet WebGL (eller grafikkontexten) — då är det grafiken, inte kartans stil eller nätet. */
export function arWebglFel(fel: unknown): boolean {
  const e: any = fel
  const text = `${e?.name ?? ''} ${e?.message ?? (typeof fel === 'string' ? fel : '')}`
  return /webgl|rendering context|graphics context|context lost|kunde inte skapa grafik/i.test(text)
}

/** Rubrik, förklaring och knapp för förarens skärm. Säger vad man ska göra — inte vad som gick sönder. */
export function webglSkarmText(orsak: WebglOrsak): { rubrik: string; text: string; knapp: string } {
  return {
    rubrik: 'Kartan kan inte visas',
    text: orsak === 'forlorad'
      ? 'Grafiken i webbläsaren tappades. Ladda om sidan. Hjälper det inte: stäng webbläsaren helt och öppna appen igen.'
      : 'Grafiken i webbläsaren startar inte. Ladda om sidan. Hjälper det inte: stäng webbläsaren helt och öppna appen igen.',
    knapp: 'Ladda om sidan',
  }
}

/** Radens detalj: felets namn och en kort text, ingenting annat. */
export function webglDetalj(fel: unknown, extra: Record<string, number | string | null> = {}): Record<string, number | string | null> {
  const e: any = fel
  const namn = typeof e?.name === 'string' ? e.name : null
  const text = String(e?.message ?? (typeof fel === 'string' ? fel : '')).replace(/\s+/g, ' ').slice(0, 120)
  return { fel: namn, text: text || null, ...extra }
}

/** Tyst rad i fart_logg: `karta:webgl-<orsak>`. Ett fel här får aldrig röra kartan. */
export function loggaWebglFel(orsak: WebglOrsak | 'atervand', ms: number, detalj?: Record<string, number | string | null>): void {
  try {
    laggTill({
      slag: 'anrop', namn: `karta:webgl-${orsak}`, ms: Math.max(0, Math.min(ms, 600_000)),
      vy: typeof window !== 'undefined' ? vyNamn(window.location?.pathname ?? '/') : '/',
      ...(detalj ? { detalj } : {}),
    })
  } catch { /* loggen får aldrig stoppa kartan */ }
}
