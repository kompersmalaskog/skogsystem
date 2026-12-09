// FOTO FÖRST (fotoflödet, 2026-12-03, Martin: "som Vida"): ta en bild, säg Bra eller Dåligt, välj vad det gäller, skriv en rad, spara.
// Det blir en vanlig observation (lib/egenkontrollObservation.ts) med fotot på — samma tabell, samma rapport, samma lista.
//
// RENT — ingen React, ingen databas. Sidan och arket frågar härifrån, kön skriver (lib/egenkontrollKo.ts, posten 'observation' + 'foto').
//
// EN KNAPP (2026-12-09, Martin): "Notera här" och "Foto" är en knapp, "Notera". Kameran öppnas i samma tryck; avbryts den kommer arket
// ändå, utan bild, så man kan notera något man inte fotograferat. Tre omdömen, kort: Bra · Bättre · Dåligt (= tonerna bra, battre,
// avvikelse — "Kan bli bättre" räknas i rapporten till Vida och får inte försvinna). Dåligt kräver ett foto, som förut.

import { sparaKrav, giltigPosition, type ObservationTon, type ObservationTyp, type SparKrav } from './egenkontrollObservation';

export const FOTO_OMDOMEN = [
  { ton: 'bra', etikett: 'Bra' },
  { ton: 'battre', etikett: 'Bättre' },
  { ton: 'avvikelse', etikett: 'Dåligt' },
] as const satisfies readonly { ton: ObservationTon; etikett: string }[];

export type FotoOmdome = (typeof FOTO_OMDOMEN)[number]['ton'];

/** Raden på bilden: en rad, högst så här lång. Längre text hör hemma i rundans kommentar. */
export const FOTO_TEXT_MAX = 120;

/** Det arket kan spara. Samma regel som observationen (sparaKrav): Dåligt kräver ett foto. */
export function fotoSparKrav(i: {
  ton: FotoOmdome | null; typ: ObservationTyp | null; position: { lat: number; lng: number } | null; harFoto: boolean;
}): SparKrav {
  if (!i.ton) return { kan: false, saknas: 'Välj Bra, Bättre eller Dåligt.' };
  const krav = sparaKrav({ ton: i.ton, typ: i.typ, antalFoton: i.harFoto ? 1 : 0, harPosition: !!i.position && giltigPosition(i.position.lat, i.position.lng) });
  if (!krav.kan && i.typ && i.ton === 'avvikelse' && !i.harFoto) return { kan: false, saknas: 'Dåligt kräver ett foto.' };
  return krav;
}

/** En rad, inga radbrytningar, kapad. */
export function rensaFotoText(t: string): string {
  return t.replace(/\s+/g, ' ').slice(0, FOTO_TEXT_MAX);
}

/**
 * FOTOT SVARAR PÅ BRICKAN (2026-12-03): ett foto av körspår ÄR ett svar på frågan "Körspår".
 * Kategorin pekar ut utförandepunkten med samma ämne; är den obesvarad får den fotots omdöme
 * (Bra → bra, Bättre och Dåligt → Kan bli bättre). Ett redan besvarat svar skrivs aldrig över — fotot blir då bara en observation.
 * Gränser, toppar och annat har ingen egen fråga.
 */
export const FOTO_TILL_PUNKT: Partial<Record<ObservationTyp, string>> = {
  korspar: 'korspar',
  stubbhojd: 'stubbhojder',
  upplagg: 'upplagg_avverkning',
  avlagg: 'avlagg',
  risning: 'risning_basvag',
  hansyn: 'naturhansyn_utforande',
};

export function fotoBesvarar(
  typ: ObservationTyp,
  ton: FotoOmdome,
  punkter: readonly { id: string; del: string; punkt_typ: string | null; status: string | null }[],
): { punktId: string; status: 'bra' | 'battre' } | null {
  const slug = FOTO_TILL_PUNKT[typ];
  if (!slug) return null;
  const p = punkter.find(x => x.del === 'utforande' && x.punkt_typ === slug);
  if (!p || p.status) return null;
  return { punktId: p.id, status: ton === 'bra' ? 'bra' : 'battre' };
}
