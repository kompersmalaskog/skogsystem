// FOTO FÖRST (fotoflödet, 2026-12-03, Martin: "som Vida"): ta en bild, säg Bra eller Dåligt, välj vad det gäller, skriv en rad, spara.
// Det blir en vanlig observation (lib/egenkontrollObservation.ts) med fotot på — samma tabell, samma rapport, samma lista.
//
// RENT — ingen React, ingen databas. Sidan och arket frågar härifrån, kön skriver (lib/egenkontrollKo.ts, posten 'observation' + 'foto').
//
// Två omdömen, inte tre: ute med kameran i handen är frågan "är det här bra eller dåligt?". "Kan bli bättre" finns kvar i Notera här.
// Dåligt sparas som tonen 'avvikelse' — fotot finns alltid här, så avvikelsens fotokrav är redan uppfyllt.

import { sparaKrav, giltigPosition, type ObservationTon, type ObservationTyp, type SparKrav } from './egenkontrollObservation';

export const FOTO_OMDOMEN = [
  { ton: 'bra', etikett: 'Bra' },
  { ton: 'avvikelse', etikett: 'Dåligt' },
] as const satisfies readonly { ton: ObservationTon; etikett: string }[];

export type FotoOmdome = (typeof FOTO_OMDOMEN)[number]['ton'];

/** Raden på bilden: en rad, högst så här lång. Längre text hör hemma i rundans kommentar. */
export const FOTO_TEXT_MAX = 120;

/** Det sidan kan spara. Samma regel som Notera här (sparaKrav), med fotot som alltid finns. */
export function fotoSparKrav(i: { ton: FotoOmdome | null; typ: ObservationTyp | null; position: { lat: number; lng: number } | null }): SparKrav {
  if (!i.ton) return { kan: false, saknas: 'Välj Bra eller Dåligt.' };
  return sparaKrav({ ton: i.ton, typ: i.typ, antalFoton: 1, harPosition: !!i.position && giltigPosition(i.position.lat, i.position.lng) });
}

/** En rad, inga radbrytningar, kapad. */
export function rensaFotoText(t: string): string {
  return t.replace(/\s+/g, ' ').slice(0, FOTO_TEXT_MAX);
}
