// Månadsplan (A4): modellen som sidan, PDF:en och bilden ritas ur. Allt är redan räknat (klar.ts) — här görs det till rader och text.
// Samma innehåll som sidans Klar-kort: svarsrad, mot beställning, maskiner med klar-datum, och vad som återstår att göra.
// Matas med SAMMA underlag som sidan (useKlar → medUppskattadPrognos → medFoljandePrognos), så A4:n säger aldrig något annat än skärmen.
import type { RutnatSegment } from '@/components/design/Rutnat'
import { TYP_NAMN } from './berakningar'
import { MANAD_NAMN, fmt, kortNamn } from './format'
import {
  bastaFlytt, bestamdNamn, dagarSaknas, flyttText, klarSvar, maskinHoger, raknaAlla, saknarPrognos, saknarTrakt,
  type KlarData, type KlarSvar,
} from './klar'
import { maskinSegment, rutnatDagar } from './klarRutnat'
import type { Typ } from './queries'
import type { Tidskrav } from '@/lib/tidskrav/tidskrav'
import { loftenForTrakt, rollForKrav, type TraktIPlan } from '@/lib/tidskrav/plan'

export type PlanTon = 'normal' | 'orange' | 'muted'

/** En rad under trakten: "saknar prognos", "Egen skotning", "Lovat 20 dec · 8 dagar sent" (orange = något att göra). */
export type PlanUnder = { text: string; orange: boolean }
export type PlanTrakt = { namn: string; volymText: string; saknarPrognos: boolean; under: PlanUnder[] }
export type PlanSpar = {
  typ: Typ
  namn: string
  /** "5 240 av 5 000" — eller bara talet när beställning saknas. */
  summaText: string
  /** 0–1; null = ingen mätare (ingen beställning). */
  andel: number | null
  orange: boolean
  trakter: PlanTrakt[]
  /** "380 m³fub saknar trakt" — sista raden när trakterna inte täcker beställningen. */
  saknasText: string | null
}
export type PlanMaskin = { id: string; namn: string; klar: { text: string; ton: PlanTon }; segment: RutnatSegment[] }

export type PlanModell = {
  ar: number
  manad: number
  /** "November 2026" */
  rubrik: string
  /** "Plan · 17 oktober · Kompersmåla Skog" */
  undertitel: string
  filnamn: string
  svar: Pick<KlarSvar, 'rubrik' | 'rad' | 'avvikelse'>
  spar: PlanSpar[]
  dagar: string[]
  idagIso: string
  sistaArbetsdag: string
  maskiner: PlanMaskin[]
  attGora: string[]
  sidfot: string
}

const sistaIManad = (forsta: string) => { const [a, m] = forsta.split('-').map(Number); return `${forsta.slice(0, 8)}${String(new Date(Date.UTC(a, m, 0)).getUTCDate()).padStart(2, '0')}` }
const capital = (s: string) => `${s.charAt(0).toUpperCase()}${s.slice(1)}`

/** "2026-10-17" → "17 oktober". */
export function datumLang(iso: string): string {
  const [, m, d] = iso.split('-').map(Number)
  return `${d} ${MANAD_NAMN[m - 1] ?? ''}`
}

/** Sidfoten: var talen kommer ifrån; "ca" förklaras bara när det finns. */
export function sidfot(maskiner: PlanMaskin[]): string {
  const delar = ['Prognos per trakt ur planeringen', 'dagar = uppmätt G15 per arbetsdag, 12 mån', 'ledighet borträknad']
  if (maskiner.some(m => m.klar.text.startsWith('ca '))) delar.push('ca = räknat på liknande trakter')
  return delar.join(' · ')
}

/**
 * opt.tidskrav: markägarens krav (lib/tidskrav) — null = kunde inte läsas (sägs under Att göra), utelämnat = visas inte.
 * opt.egenSkotning: objekt.id med objekt.egen_skotning (markägaren skotar själv).
 */
export function planModell(d: KlarData, opt: { idag: string; tidskrav?: readonly Tidskrav[] | null; egenSkotning?: ReadonlySet<string> | null }): PlanModell {
  const planer = raknaAlla(d)
  // MARKÄGARENS LÖFTEN MOT PLANEN (Martin 2026-12-04): planens datum för trakten i den roll kravet gäller (lib/tidskrav/plan).
  const krav = opt.tidskrav ?? []
  const iPlan = (k: Tidskrav): TraktIPlan | null => {
    const roll = rollForKrav(k.vad)
    const rader = Object.values(planer).flatMap(p => p.rader.filter(r => r.trakt.objekt_id === k.objekt_id && (roll === 'alla' || r.trakt.roll === roll)).map(r => ({ p, r })))
    if (!rader.length) return null
    const tillar = rader.map(x => x.r.till)
    return {
      maskin: [...new Set(rader.map(x => x.p.maskin.namn))].join(' och '),
      fran: rader.map(x => x.r.fran).filter((x): x is string => !!x).sort()[0] ?? null,
      till: tillar.some(t => t == null) ? null : (tillar as string[]).sort().at(-1)!,
      ca: rader.some(x => x.r.trakt.uppskattad === true && !x.r.trakt.foljer),
    }
  }
  const loften = (objektId: string) => loftenForTrakt(krav, objektId, iPlan, opt.idag)
  // Sista lovade dagen per trakt och roll: blocken i maskinschemat blir orange efter den (som efter månadens sista arbetsdag).
  const sistaLovad = (objektId: string, roll: string): string | null => {
    const dl = krav.filter(k => k.objekt_id === objektId && !k.klar_at && k.nar_typ !== 'tidigast' && (rollForKrav(k.vad) === 'alla' || rollForKrav(k.vad) === roll))
      .map(k => (k.nar_typ === 'manad' ? sistaIManad(k.datum) : k.datum)).sort()
    return dl[0] ?? null
  }
  const svar = klarSvar(d, null)
  const manadNamn = MANAD_NAMN[d.manad - 1] ?? ''

  const spar: PlanSpar[] = d.spar.map(s => {
    const harBest = s.bestallt > 0
    const saknas = saknarTrakt(s)
    return {
      typ: s.typ,
      namn: TYP_NAMN[s.typ],
      summaText: harBest ? `${fmt(s.trakt_volym)} av ${fmt(s.bestallt)}` : fmt(s.trakt_volym),
      andel: harBest ? Math.min(s.trakt_volym / s.bestallt, 1) : null,
      orange: harBest && s.trakt_volym < s.bestallt,
      // Förra månadens trakt: volymen är det som är kvar att skörda (0 = skördad, skotningen återstår). Månadens egen utan volym: saknas.
      trakter: s.trakter.map(t => ({
        namn: kortNamn(t.namn), volymText: t.volym > 0 || t.forra_manaden ? fmt(t.volym) : 'volym saknas', saknarPrognos: t.saknar_prognos,
        under: [
          ...(t.saknar_prognos ? [{ text: 'saknar prognos', orange: true }] : []),
          ...(opt.egenSkotning?.has(t.objekt_id) ? [{ text: 'Egen skotning', orange: false }] : []),
          ...loften(t.objekt_id).map(l => ({ text: l.kort, orange: l.sent })),
        ],
      })),
      saknasText: harBest && saknas > 0 ? `${fmt(saknas)} m³fub saknar trakt` : null,
    }
  })

  const maskiner: PlanMaskin[] = d.maskiner.map(m => {
    const p = planer[m.maskin_id]
    const h = maskinHoger(p)
    // "ca" när datumet bygger på appens G15-förslag — samma ord som Klar-kortet på sidan (kort.ts klarRader).
    const text = p.uppskattad && h.ton !== 'muted' ? `ca ${h.text}` : h.text
    return { id: m.maskin_id, namn: m.namn, klar: { text, ton: h.ton }, segment: maskinSegment(m, p, d.sista_arbetsdag, undefined, krav.length ? sistaLovad : undefined) }
  })

  // ATT GÖRA — en kort rad vardera. Först löften som planen inte håller (det som syns för markägaren).
  const attGora: string[] = []
  const iPlanen = new Set(Object.values(planer).flatMap(p => p.rader.map(r => r.trakt.objekt_id)))
  for (const id of iPlanen) for (const l of loften(id)) if (l.lang) attGora.push(`${kortNamn(d.trakter.find(t => t.objekt_id === id)?.namn ?? '')}: ${l.lang}`)
  if (opt.tidskrav === null) attGora.push('Markägarnas löften kunde inte läsas – de syns inte i planen.')
  const flytt = bastaFlytt(d)
  if (flytt) attGora.push(flyttText(flytt))
  else {
    for (const p of Object.values(planer)) {
      if (p.efterManad) attGora.push(`${bestamdNamn(p.maskin.namn)}: ${dagarSaknas(p, d.sista_arbetsdag)} dagar saknas`)
    }
  }
  const utan = saknarPrognos(d)
  if (utan.length === 1) attGora.push(`${kortNamn(utan[0].namn)} saknar prognos`)
  else if (utan.length > 1) attGora.push(`${utan.length} trakter saknar prognos: ${utan.map(t => kortNamn(t.namn)).join(', ')}`)
  for (const s of spar) if (s.saknasText) attGora.push(`${s.namn}: ${s.saknasText}`)

  return {
    ar: d.ar,
    manad: d.manad,
    rubrik: `${capital(manadNamn)} ${d.ar}`,
    undertitel: `Plan · ${datumLang(opt.idag)} · Kompersmåla Skog`,
    filnamn: `manadsplan-${d.ar}-${String(d.manad).padStart(2, '0')}`,
    svar: { rubrik: svar.rubrik, rad: svar.rad, avvikelse: svar.avvikelse },
    spar,
    dagar: rutnatDagar(d, planer),
    idagIso: opt.idag,
    sistaArbetsdag: d.sista_arbetsdag,
    maskiner,
    attGora,
    sidfot: sidfot(maskiner),
  }
}


export function planHref(ar: number, manad: number): string {
  return `/helikopter/manadsplan?ar=${ar}&manad=${manad}`
}
