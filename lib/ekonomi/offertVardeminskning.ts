// Värdeminskning ur en offert vid maskinbyte (Martin 2026-12-13).
// (nypris − inbytespris) / inbytets timmar = vad samma modell tappar på de
// timmar vi kör den. Hela kronor; null när offerten inte räcker för ett tal.

export type MaskinOffert = {
  id: string;
  maskin_id: string;
  offert_datum: string | null;
  leverantor: string | null;
  nypris: number;
  inbyte_namn: string | null;
  inbytespris: number;
  inbyte_timmar: number | null;
  pdf_path: string | null;
  kommentar: string | null;
};

export function vardeminskningUrOffert(o: { nypris: number | string | null; inbytespris: number | string | null; inbyte_timmar: number | string | null }): number | null {
  const ny = Number(o.nypris), in_ = Number(o.inbytespris || 0), h = Number(o.inbyte_timmar);
  if (!(ny > 0) || !(h > 0) || !(in_ >= 0) || in_ >= ny) return null;
  return Math.round((ny - in_) / h);
}

const kr = (n: number) => Math.round(n).toLocaleString('sv-SE');

/** "4 780 000 − 2 400 000 kr, 7 600 timmar" — vad talet bygger på. */
export function offertGrund(o: Pick<MaskinOffert, 'nypris' | 'inbytespris' | 'inbyte_timmar'>): string {
  const h = o.inbyte_timmar ? `${kr(Number(o.inbyte_timmar))} timmar` : 'timmar saknas';
  return `${kr(Number(o.nypris))} − ${kr(Number(o.inbytespris || 0))} kr, ${h}`;
}
