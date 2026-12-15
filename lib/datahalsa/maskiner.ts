// "Skickar maskinerna?" — Datahälsa steg 2 (Martin 2026-12-09: "tänk SpaceX, larma bara när någon behöver göra något").
//
// Läget per maskin räknas i databasen (RPC maskin_leverans): varje maskin mot sin EGEN rytm de senaste fyra veckorna.
// Här bor bara orden. Rena funktioner: tiden kommer in som argument.
//
//   skickar      skickar i dag som vanligt                     grön, inget att göra
//   klar         förbi sin vanliga sista fil                   grön
//   inte_borjat  vanlig dag, men före sin vanliga start (+2 h) grön
//   vilar        ingen vanlig dag (helg, maskin som skickar sällan)  grå, aldrig ett fel
//   tyst         borde skicka men gör det inte                 FEL: säg vad man gör
//   ingen_data   ingen fil på fyra veckor                      grå (ny maskin eller stilla länge)
import { narText } from './status'

export type MaskinLage = 'skickar' | 'klar' | 'inte_borjat' | 'vilar' | 'tyst' | 'ingen_data'

export type MaskinLeverans = {
  maskinId: string
  namn: string
  lage: MaskinLage
  senasteFil: string | null      // ISO
  filerIdag: number
  vanligDag: boolean
  brukarBorja: string | null     // 'HH:MM:SS'
  langstaPausDygn: number | null
  dygnSedan: number | null
}

const LAGEN: readonly MaskinLage[] = ['skickar', 'klar', 'inte_borjat', 'vilar', 'tyst', 'ingen_data']

/** En rad från RPC:n. Ett okänt läge blir 'ingen_data' (hellre grått än ett påhittat grönt). */
export function franRpc(r: any): MaskinLeverans {
  const lage = LAGEN.includes(r?.lage) ? (r.lage as MaskinLage) : 'ingen_data'
  const tal = (v: unknown) => (v == null || !Number.isFinite(Number(v)) ? null : Number(v))
  return {
    maskinId: String(r?.maskin_id ?? ''), namn: String(r?.namn ?? r?.maskin_id ?? ''), lage,
    senasteFil: r?.senaste_fil ?? null, filerIdag: tal(r?.filer_idag) ?? 0, vanligDag: r?.vanlig_dag === true,
    brukarBorja: r?.brukar_borja ?? null, langstaPausDygn: tal(r?.langsta_paus_dygn), dygnSedan: tal(r?.dygn_sedan),
  }
}

const kl = (tid: string | null) => (tid ? tid.slice(0, 5) : null)

/** Raden i kortet: en kort mening, aldrig ett id. `fel` = raden hör till ett problem. */
export function maskinRad(m: MaskinLeverans, nu: number): { text: string; fel: boolean; dampad: boolean } {
  const senast = narText(m.senasteFil, nu)
  switch (m.lage) {
    case 'skickar': return { text: `Skickar · senast ${senast}`, fel: false, dampad: false }
    case 'klar': return { text: `Klar för dagen · senast ${senast}`, fel: false, dampad: false }
    case 'inte_borjat': return { text: `Brukar börja ${kl(m.brukarBorja) ?? 'senare'}`, fel: false, dampad: true }
    case 'vilar': return { text: senast ? `Vilar i dag · senast ${senast}` : 'Vilar i dag', fel: false, dampad: true }
    case 'tyst': return { text: tystText(m, nu), fel: true, dampad: false }
    case 'ingen_data': return { text: 'Ingen fil på fyra veckor', fel: false, dampad: true }
  }
}

function tystText(m: MaskinLeverans, nu: number): string {
  if (!m.vanligDag && m.dygnSedan != null) return `Inget på ${Math.floor(m.dygnSedan)} dygn`
  if (m.filerIdag === 0) return `Inget i dag · brukar börja ${kl(m.brukarBorja) ?? 'tidigare'}`
  return `Inget sedan ${narText(m.senasteFil, nu)}`
}

/** Problemet i svaret för en tyst maskin: vad, och vad man gör. Bara 'tyst' är ett fel. */
export function maskinProblem(m: MaskinLeverans, nu: number): { text: string; gor: string } | null {
  if (m.lage !== 'tyst') return null
  const vad = !m.vanligDag && m.dygnSedan != null
    ? `${m.namn} har inte skickat på ${Math.floor(m.dygnSedan)} dygn`
    : m.filerIdag === 0
      ? `${m.namn} har inte skickat något i dag`
      : `${m.namn} har inte skickat sedan ${narText(m.senasteFil, nu)}`
  return { text: vad, gor: 'Ring föraren. Går maskinen: be hen starta om datorn i hytten.' }
}
