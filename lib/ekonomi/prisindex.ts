// Prisindex — priset mot kund följer Skogsmaskinindex (Martin 2026-12-14:
// "så inköparna kan se det också så ingen känner sig lurad").
//
// nytt pris = baspris × (indexvärde nu / indexvärde basmånaden)
//
// Indexvärdena skrivs in för hand en gång i månaden ur prenumerationen på
// transportindex.se (SBIX tar fram serierna sedan 2026, SCB t.o.m. 2025).
// Appen hittar aldrig på ett värde: saknas basmånadens eller en senare månads
// värde står det så, och inget nytt pris räknas.

import type { Dokument } from '@/lib/arbetsmiljo/dokument';

// T23 = maskin + lön, alltså hela timpriset. T14 (utan lön) används bara med
// separat lönereglering — läggs till den dag ett avtal behöver det.
export const SERIER = [
  { id: 'T23_skordare', namn: 'Skördare med lön (T23)' },
  { id: 'T23_skotare', namn: 'Skotare med lön (T23)' },
] as const;
export type SerieId = (typeof SERIER)[number]['id'];
export const serieNamn = (id: string) => SERIER.find(s => s.id === id)?.namn ?? id;

export type IndexVarde = { serie: string; manad: string; varde: number }; // manad = 'YYYY-MM-01'
export type IndexAvtal = {
  id: string;
  namn: string;
  kund: string | null;
  serie: string;
  enhet: string;          // "kr per timme" | "kr per m³fub"
  baspris: number;
  basmanad: string;       // 'YYYY-MM-01'
};

export type Justering =
  | { status: 'ok'; basVarde: number; nuVarde: number; nuManad: string; forandringProcent: number; nyttPris: number }
  | { status: 'saknar_bas' }
  | { status: 'saknar_nu' };

const MANADER = ['januari', 'februari', 'mars', 'april', 'maj', 'juni', 'juli', 'augusti', 'september', 'oktober', 'november', 'december'];
export const manadText = (iso: string) => { const [a, m] = iso.split('-').map(Number); return `${MANADER[m - 1]} ${a}`; };

/** Pris med två decimaler när det är under 1 000 kr (kr per m³), annars hela kronor. */
export const avrundaPris = (p: number) => (p < 1000 ? Math.round(p * 100) / 100 : Math.round(p));

/** Det senaste indexvärdet i serien (efter basmånaden) mot basmånadens. */
export function justering(avtal: IndexAvtal, varden: IndexVarde[]): Justering {
  const serie = varden.filter(v => v.serie === avtal.serie && Number(v.varde) > 0);
  const bas = serie.find(v => v.manad.slice(0, 7) === avtal.basmanad.slice(0, 7));
  if (!bas) return { status: 'saknar_bas' };
  const senare = serie.filter(v => v.manad.slice(0, 7) > avtal.basmanad.slice(0, 7)).sort((a, b) => b.manad.localeCompare(a.manad));
  if (!senare.length) return { status: 'saknar_nu' };
  const nu = senare[0];
  const kvot = Number(nu.varde) / Number(bas.varde);
  return {
    status: 'ok',
    basVarde: Number(bas.varde),
    nuVarde: Number(nu.varde),
    nuManad: nu.manad,
    forandringProcent: Math.round((kvot - 1) * 1000) / 10,
    nyttPris: avrundaPris(Number(avtal.baspris) * kvot),
  };
}

const kr = (n: number) => n.toLocaleString('sv-SE', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
const tal = (n: number) => n.toLocaleString('sv-SE', { maximumFractionDigits: 2 });
const procent = (p: number) => `${p > 0 ? '+' : p < 0 ? '−' : '±'}${tal(Math.abs(p))} %`;

/** Raden i appen: "1 275 → 1 323 kr per timme (+3,8 %)". */
export function justeringText(avtal: IndexAvtal, j: Justering): string {
  if (j.status === 'saknar_bas') return `Indexvärdet för ${manadText(avtal.basmanad)} saknas`;
  if (j.status === 'saknar_nu') return `Inget indexvärde efter ${manadText(avtal.basmanad)} än`;
  return `${kr(Number(avtal.baspris))} → ${kr(j.nyttPris)} ${avtal.enhet} (${procent(j.forandringProcent)})`;
}

/** A4:n till inköparen — samma tal och samma formel som appen, steg för steg. */
export function prisjusteringDokument(avtal: IndexAvtal, j: Extract<Justering, { status: 'ok' }>, giltigFran: string): Dokument {
  return {
    titel: 'Prisjustering enligt index',
    filnamn: `prisjustering-${avtal.namn.toLowerCase().replace(/[^a-z0-9åäö]+/g, '-')}-${j.nuManad.slice(0, 7)}`,
    fakta: [
      ...(avtal.kund ? [{ etikett: 'Kund', varde: avtal.kund }] : []),
      { etikett: 'Avtal', varde: avtal.namn },
      { etikett: 'Index', varde: `Skogsmaskinindex, ${serieNamn(avtal.serie)}` },
      { etikett: 'Gäller från', varde: giltigFran },
    ],
    svar: `Nytt pris: ${kr(j.nyttPris)} ${avtal.enhet} (${procent(j.forandringProcent)})`,
    sektioner: [{
      rubrik: 'Så är priset räknat',
      under: 'Nytt pris = baspris × (indexvärde nu ÷ indexvärde basmånaden)',
      rader: [
        { titel: 'Baspris', status: `${kr(Number(avtal.baspris))} ${avtal.enhet}`, text: `Avtalat pris i ${manadText(avtal.basmanad)}` },
        { titel: `Index ${manadText(avtal.basmanad)}`, status: tal(j.basVarde), text: 'Basmånaden' },
        { titel: `Index ${manadText(j.nuManad)}`, status: tal(j.nuVarde), text: 'Senast publicerade värdet' },
        { titel: 'Förändring', status: procent(j.forandringProcent), text: `${tal(j.nuVarde)} ÷ ${tal(j.basVarde)}` },
        { titel: 'Nytt pris', status: `${kr(j.nyttPris)} ${avtal.enhet}`, text: `${kr(Number(avtal.baspris))} × ${tal(j.nuVarde)} ÷ ${tal(j.basVarde)}` },
      ],
    }],
    not: 'Indexvärdena kommer från Skogsmaskinindex (Skogsentreprenörerna, transportindex.se) och kan kontrolleras där. Justeringen gäller åt båda hållen.',
  };
}
