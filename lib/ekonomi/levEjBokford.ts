// Ej bokförda leverantörsfakturor per maskin — kostnader som finns i Fortnox men ännu inte i resultatet.
//
// Ren funktion. Raderna kommer ur fortnox_lev_faktura_rader (ögonblicksbilden av Fortnox "Ej bokförda"). Bara kostnadskonton
// 4000–7999 räknas: 2xxx är moms och leverantörsskuld, 1xxx är inköp av en tillgång (en maskin är ingen kostnad samma dag).
// Maskinen avgörs som i resultatet: kostnadsställe + fakturadatum (maskinForKostnadsstalleEntydig), så en återanvänd kod (M12)
// hamnar på den maskin som hade koden den dagen.
import { maskinForKostnadsstalleEntydig, type KostnadsstalleRad } from './kostnadsstalle';

export type LevFakturaRad = {
  given_number: number;
  leverantor: string | null;
  fakturadatum: string;
  account: string;
  debit: number;
  credit: number;
  costcenter: string | null;
};

export type LevEjBokford = {
  antal: number;
  /** Kostnad exkl. moms, hela kronor. Summan av perMaskin + utanMaskin (varje del avrundad först). */
  kr: number;
  perMaskin: { maskin_id: string; namn: string; kr: number }[];
  utanMaskin: number;
  aldsta: string | null;
};

const arKostnad = (konto: string) => {
  const n = Number(konto.slice(0, 1));
  return n >= 4 && n <= 7;
};

export function levEjBokford(
  rader: readonly LevFakturaRad[],
  mappningar: KostnadsstalleRad[],
  maskinNamn: Record<string, string>,
): LevEjBokford {
  const fakturor = new Set<number>();
  let aldsta: string | null = null;
  const perMaskin = new Map<string, number>();
  let utan = 0;
  for (const r of rader) {
    fakturor.add(r.given_number);
    if (!aldsta || r.fakturadatum < aldsta) aldsta = r.fakturadatum;
    if (!arKostnad(r.account)) continue;
    const belopp = (Number(r.debit) || 0) - (Number(r.credit) || 0);
    const maskin = r.costcenter ? maskinForKostnadsstalleEntydig(r.costcenter, r.fakturadatum, mappningar) : null;
    if (maskin) perMaskin.set(maskin, (perMaskin.get(maskin) || 0) + belopp);
    else utan += belopp;
  }
  // Avrunda varje del först, summera sedan — totalen ska gå att räkna ihop ur delarna.
  const lista = [...perMaskin.entries()]
    .map(([maskin_id, kr]) => ({ maskin_id, namn: maskinNamn[maskin_id] || maskin_id, kr: Math.round(kr) }))
    .filter(m => m.kr !== 0)
    .sort((a, b) => b.kr - a.kr);
  const utanMaskin = Math.round(utan);
  const kr = lista.reduce((s, m) => s + m.kr, 0) + utanMaskin;
  return { antal: fakturor.size, kr, perMaskin: lista, utanMaskin, aldsta };
}
