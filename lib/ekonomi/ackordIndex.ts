// Ackordslistan (slutavverkning) räknad upp med Skogsmaskinindex — Martin 2026-12-14: "vissa den nya prislistan på
// slutavverkning med index så man kan skicka den också".
//
// Skördarens del följer skördarindexet och skotarens del skotarindexet (T23 inklusive diesel). Dieselklausulens
// 19,50 kr/l var bara dieselpriset när ackordet sattes — ingen dieselersättning har betalats, så dieseln ingår i
// indexet och klausulen läggs aldrig ovanpå (Martin 2026-12-14).
//
// Basmånad = månaden då prislistan började gälla (acord_priser.giltig_fran). Appen hittar aldrig på ett indexvärde:
// saknas basmånaden eller en senare månad räknas ingen lista.

import type { Dokument } from '@/lib/arbetsmiljo/dokument';
import {
  justering, manadText, dyrareSektion, krText, procentText,
  type IndexVarde, type IndexDel, type IndexAvtal,
} from './prisindex';

export type AckordPris = { medelstam: number; pris_skordare: number; pris_skotare: number; giltig_fran: string };
export type AckordTillagg = {
  /** Skotarens tillägg per 100 m över grundavståndet. */
  avstand?: { grundavstand_m: number; kr_per_100m: number } | null;
  traktstorlek?: { fran_m3fub: number; till_m3fub: number | null; tillagg_kr_per_m3fub: number }[];
  terrang?: { namn: string; tillagg_kr_per_m3fub: number }[];
  sortiment?: { grundantal: number; kr_per_extra_sortiment: number } | null;
  /** 3 m massaved, tillägg skotning (kr/m³fub). */
  massa3m?: number | null;
};

const SKORDARE = 'T23_skordare';
const SKOTARE = 'T23_skotare';

type Kvot = { kvot: number; procent: number; basVarde: number; nuVarde: number; nuManad: string };

/** Indexkvoten för en serie från basmånaden — samma uträkning som timpengen (justering). null = värde saknas. */
export function ackordKvot(serie: string, basmanad: string, varden: IndexVarde[]): Kvot | null {
  const avtal: IndexAvtal = { id: '', namn: '', kund: null, serie, enhet: '', baspris: 1, basmanad };
  const j = justering(avtal, varden);
  if (j.status !== 'ok') return null;
  return { kvot: j.nuVarde / j.basVarde, procent: j.forandringProcent, basVarde: j.basVarde, nuVarde: j.nuVarde, nuManad: j.nuManad };
}

/** Basmånaden ur prislistans giltig_fran: 'YYYY-MM-01'. */
export const basmanadFor = (priser: AckordPris[]) => {
  const tidigast = priser.map(p => p.giltig_fran).sort()[0];
  return tidigast ? `${tidigast.slice(0, 7)}-01` : null;
};

/** Medelstamsdelarna i hela kronor; totalen = summan av de två visade delarna (aldrig avrundad för sig). */
export const heltal = (x: number) => Math.round(x);
/** Små tillägg med två decimaler — 5 kr × 1,163 är 5,81, inte 6. */
export const tvaDec = (x: number) => Math.round(x * 100) / 100;

export type AckordRad = { medelstam: number; skordare: number; skotare: number; total: number; nySkordare: number; nySkotare: number; nyTotal: number };

export function nyAckordslista(priser: AckordPris[], skordare: Kvot, skotare: Kvot): AckordRad[] {
  return [...priser].sort((a, b) => a.medelstam - b.medelstam).map(p => {
    const nySkordare = heltal(Number(p.pris_skordare) * skordare.kvot);
    const nySkotare = heltal(Number(p.pris_skotare) * skotare.kvot);
    return {
      medelstam: Number(p.medelstam),
      skordare: Number(p.pris_skordare), skotare: Number(p.pris_skotare), total: Number(p.pris_skordare) + Number(p.pris_skotare),
      nySkordare, nySkotare, nyTotal: nySkordare + nySkotare,
    };
  });
}

const ms = (m: number) => m.toLocaleString('sv-SE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const krDec = (n: number) => n.toLocaleString('sv-SE', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
const tecken = (n: number) => (n < 0 ? `−${krDec(Math.abs(n))}` : krDec(n));

export function ackordDokument(priser: AckordPris[], tillagg: AckordTillagg, varden: IndexVarde[], delar: IndexDel[], giltigFran: string): Dokument | null {
  const bas = basmanadFor(priser);
  if (!bas) return null;
  const sk = ackordKvot(SKORDARE, bas, varden), so = ackordKvot(SKOTARE, bas, varden);
  if (!sk || !so) return null;
  const rader = nyAckordslista(priser, sk, so);
  const nu = [sk.nuManad, so.nuManad].sort().pop()!;

  // Tillägg: skotarens (avstånd, massa 3 m) följer skotarindexet; traktstorlek, terräng och sortiment gäller hela
  // priset och följer snittet av de två delarna viktat med listans skördare/skotare-fördelning.
  const sumSk = rader.reduce((a, r) => a + r.skordare, 0), sumSo = rader.reduce((a, r) => a + r.skotare, 0);
  const helKvot = (sumSk * sk.kvot + sumSo * so.kvot) / (sumSk + sumSo || 1);
  const t: Dokument['sektioner'][number]['rader'] = [];
  if (tillagg.avstand) t.push({ titel: `Skotningsavstånd över ${tillagg.avstand.grundavstand_m} m`, text: `Idag ${krDec(tillagg.avstand.kr_per_100m)} kr per 100 m · skotarens index`, status: `${krDec(tvaDec(tillagg.avstand.kr_per_100m * so.kvot))} kr per 100 m` });
  if (tillagg.massa3m) t.push({ titel: 'Massaved 3 m, skotning', text: `Idag ${krDec(tillagg.massa3m)} kr per m³fub · skotarens index`, status: `${krDec(tvaDec(tillagg.massa3m * so.kvot))} kr` });
  for (const ts of tillagg.traktstorlek ?? []) {
    if (!Number(ts.tillagg_kr_per_m3fub)) continue;
    const span = ts.till_m3fub == null ? `över ${krDec(ts.fran_m3fub)} m³fub` : `${krDec(ts.fran_m3fub)}–${krDec(ts.till_m3fub)} m³fub`;
    t.push({ titel: `Traktstorlek ${span}`, text: `Idag ${tecken(ts.tillagg_kr_per_m3fub)} kr per m³fub`, status: `${tecken(tvaDec(ts.tillagg_kr_per_m3fub * helKvot))} kr` });
  }
  for (const te of tillagg.terrang ?? []) {
    if (!Number(te.tillagg_kr_per_m3fub)) continue;
    t.push({ titel: `Terräng: ${te.namn.toLowerCase()}`, text: `Idag ${krDec(te.tillagg_kr_per_m3fub)} kr per m³fub`, status: `${krDec(tvaDec(te.tillagg_kr_per_m3fub * helKvot))} kr` });
  }
  if (tillagg.sortiment) t.push({ titel: `Fler än ${tillagg.sortiment.grundantal} sortiment`, text: `Idag ${krDec(tillagg.sortiment.kr_per_extra_sortiment)} kr per m³fub och extra sortiment`, status: `${krDec(tvaDec(tillagg.sortiment.kr_per_extra_sortiment * helKvot))} kr` });

  const sektioner: Dokument['sektioner'] = [
    {
      rubrik: 'Ny prislista per medelstam',
      under: 'Kr per m³fub. Skördarens och skotarens del räknas upp var för sig med sitt index.',
      rader: rader.map(r => ({
        titel: `Medelstam ${ms(r.medelstam)}`,
        text: `Idag ${krText(r.total)} kr · ny skördare ${krText(r.nySkordare)} + skotare ${krText(r.nySkotare)}`,
        status: `${krText(r.nyTotal)} kr`,
      })),
    },
  ];
  if (t.length) sektioner.push({ rubrik: 'Tillägg', under: 'Räknas upp med samma index.', rader: t, hall: true });
  sektioner.push(dyrareSektion(SKORDARE, bas, sk.nuManad, sk.procent, delar));
  sektioner.push(dyrareSektion(SKOTARE, bas, so.nuManad, so.procent, delar));

  return {
    titel: 'Ny ackordsprislista – slutavverkning',
    filnamn: `ackordsprislista-${nu.slice(0, 7)}`,
    fakta: [
      { etikett: 'Index', varde: 'Skogsmaskinindex T23 inklusive diesel' },
      { etikett: 'Jämfört', varde: `${manadText(bas)} till ${manadText(nu)}` },
      { etikett: 'Gäller från', varde: giltigFran },
    ],
    svar: `Skördarens del ${procentText(sk.procent)}, skotarens del ${procentText(so.procent)}`,
    sektioner,
    not: `Nytt pris = pris i ${manadText(bas)} × (index nu ÷ index ${manadText(bas)}). Dieseln ingår i indexet, därför används ingen dieselklausul ovanpå. Indexvärdena kommer från Skogsmaskinindex (Skogsentreprenörerna, transportindex.se) och kan kontrolleras där. Justeringen gäller åt båda hållen.`,
  };
}
