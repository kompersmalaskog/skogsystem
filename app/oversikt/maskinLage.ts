// Översiktskartan, enklare (Martin 2026-12-06: "så enkelt att ett barn förstår direkt").
// All text om maskinerna bor här, ren och testad; sidan ritar bara.
//
// EN regel för om en maskin "kör nu": positionen är färsk (lib/maskinerNu narText, under en timme). En maskin som inte
// hörts av sedan en tidigare dag påstås aldrig stå någonstans "nu" — den står "senast här" med datumet.

import { narText } from '@/lib/maskinerNu';
import { kortNamn } from './kortNamn';

export type MaskinStatus = 'kor' | 'idag' | 'tyst' | 'ingen';

export interface MaskinIn {
  id: string;
  namn: string;
  typ: 'skordare' | 'skotare';
  /** positionens tid: ISO-tid eller YYYY-MM-DD; null = okänd tid */
  tidpunkt: string | null;
  harPosition: boolean;
  /** namnet på trakten maskinen står på, om någon */
  trakt: string | null;
}

export interface MaskinRad {
  id: string;
  namn: string;
  status: MaskinStatus;
  /** raden under namnet */
  under: string;
  orange: boolean;
  /** "08:15", "igår", "26 nov" — tom när färsk */
  nar: string;
}

/** Färsk · samma dag · tidigare · ingen position. Tid utan klockslag (bara datum) i dag räknas som "idag". */
export function maskinStatus(m: Pick<MaskinIn, 'tidpunkt' | 'harPosition'>, nu: Date): { status: MaskinStatus; nar: string } {
  if (!m.harPosition) return { status: 'ingen', nar: '' };
  const tp = m.tidpunkt;
  const { farsk, nar } = tp ? narText(tp.length > 10 ? tp : null, tp.length <= 10 ? tp : null, nu) : { farsk: false, nar: 'tid okänd' };
  if (farsk) return { status: 'kor', nar: '' };
  if (nar === 'idag' || /^\d{1,2}:\d{2}$/.test(nar)) return { status: 'idag', nar };
  return { status: 'tyst', nar };
}

export function maskinRad(m: MaskinIn, nu: Date): MaskinRad {
  const { status, nar } = maskinStatus(m, nu);
  const trakt = m.trakt ? kortNamn(m.trakt) : null;
  let under: string; let orange = false;
  if (status === 'kor') under = trakt ? `${trakt} · nu` : 'Kör nu · inte på någon trakt';
  else if (status === 'idag') under = trakt ? `${trakt} · ${nar}` : `Senast ${nar}`;
  else if (status === 'tyst') { under = nar === 'tid okänd' ? 'Ingen kontakt – tid okänd' : `Ingen kontakt sedan ${nar}`; orange = true; }
  else { under = 'Ingen position'; orange = true; }
  return { id: m.id, namn: m.namn, status, under, orange, nar };
}

/** Kör nu först, sedan i dag, sedan de som inte hörts av; inom varje i namnordning. */
export function maskinRader(maskiner: MaskinIn[], nu: Date): MaskinRad[] {
  const ordning: Record<MaskinStatus, number> = { kor: 0, idag: 1, tyst: 2, ingen: 3 };
  return maskiner.map((m) => maskinRad(m, nu)).sort((a, b) => ordning[a.status] - ordning[b.status] || a.namn.localeCompare(b.namn, 'sv'));
}

/** Den hopfällda raden: "Maskiner · 2 kör nu" + i orange " · 1 har inte hörts av". Allt väl: "Maskiner · 3 kör". */
export function sammanfattning(rader: MaskinRad[]): { text: string; orange: string | null } {
  const kor = rader.filter((r) => r.status === 'kor').length;
  const tysta = rader.filter((r) => r.status === 'tyst' || r.status === 'ingen').length;
  const idag = rader.filter((r) => r.status === 'idag').length;
  if (!rader.length) return { text: 'Maskiner', orange: null };
  const orange = tysta > 0 ? `${tysta} har inte hörts av` : null;
  if (!tysta && !idag) return { text: `Maskiner · ${kor} kör`, orange: null };
  return { text: kor > 0 ? `Maskiner · ${kor} kör nu` : 'Maskiner · ingen kör nu', orange };
}

/** Skylten på kartan: namnet, och datumet/klockslaget när positionen inte är färsk. */
export function skyltText(namn: string, status: MaskinStatus, nar: string): string {
  return status === 'kor' || !nar ? namn : `${namn} · ${nar}`;
}

// ── Kortet: ETT kort för trakten maskinen står på, maskinen överst ─────────────────────────────

export interface KortIn {
  maskin: MaskinIn;
  /** volym på trakten (m³fub), null = okänd */
  volym: number | null;
  /** skördat/skotat på trakten, null = inte läst / finns inte */
  skord: { skordat: number; skotat: number | null; egenSkotning: boolean } | null;
  /** nästa trakt i kön (namn), null = ingen */
  nasta: string | null;
}

export interface MaskinKortVy {
  titel: string;
  /** "H8E -26 skördar här · nu" · "810E · senast här 26 nov" */
  maskinRad: string;
  maskinOrange: boolean;
  framsteg: string | null;
  nasta: string | null;
}

const procent = (a: number, b: number) => `${Math.min(100, Math.round((a / b) * 100))} %`;
const m3 = (n: number) => `${Math.round(n).toLocaleString('sv-SE').replace(/\s/g, ' ')} m³`;

export function maskinKort(k: KortIn, nu: Date): MaskinKortVy {
  const { status, nar } = maskinStatus(k.maskin, nu);
  const verb = k.maskin.typ === 'skotare' ? 'skotar' : 'skördar';
  const harTrakt = !!k.maskin.trakt;
  let maskinRadText: string; let maskinOrange = false;
  if (status === 'kor') maskinRadText = harTrakt ? `${k.maskin.namn} ${verb} här · nu` : `${k.maskin.namn} kör nu · inte på någon trakt`;
  else if (status === 'ingen') { maskinRadText = `${k.maskin.namn} · ingen position`; maskinOrange = true; }
  else {
    const dar = harTrakt ? 'senast här' : 'senast hörd';
    maskinRadText = nar === 'tid okänd' ? `${k.maskin.namn} · ${dar}, tid okänd` : `${k.maskin.namn} · ${dar} ${nar}`;
    maskinOrange = status === 'tyst';
  }
  let framsteg: string | null = null;
  if (harTrakt && k.skord && k.skord.skordat > 0) {
    const delar = [k.volym && k.volym > 0 ? `Skördat ${procent(k.skord.skordat, k.volym)}` : `Skördat ${m3(k.skord.skordat)}`];
    if (!k.skord.egenSkotning) delar.push(`skotat ${procent(k.skord.skotat ?? 0, k.skord.skordat)}`);
    framsteg = delar.join(' · ');
  }
  return {
    titel: harTrakt ? (k.maskin.trakt as string) : k.maskin.namn,
    maskinRad: maskinRadText, maskinOrange, framsteg,
    nasta: k.nasta ? `Nästa: ${kortNamn(k.nasta)}` : null,
  };
}
