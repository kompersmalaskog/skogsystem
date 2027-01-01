// Flyttad ur components/planering/PlannerKarna.tsx (uppdelningen, steg 2B) — ordagrant, ingen ändring av innehållet.
import type { DimMaskin } from './objektTyper';

// Roll -> vilken maskin_typ som gäller
export const ROLL_MASKINTYP: Record<'skordare' | 'skotare', string> = { skordare: 'Harvester', skotare: 'Forwarder' };

// Aktiv (ej såld) idag? aktiv_till NULL eller >= idag.
export function maskinAktiv(m: DimMaskin, idagISO: string): boolean {
  return !m.aktiv_till || m.aktiv_till >= idagISO;
}

// Klarar maskinen objektets typ? NULL klarar_typ = okänt -> göm ALDRIG tyst (true).
// 'bada' klarar allt. Objektets typ okänd -> filtrera inte. Annars exakt match.
export function maskinKlararTyp(klararTyp: string | null, objektTyp: string | null | undefined): boolean {
  if (!klararTyp) return true;
  if (klararTyp === 'bada') return true;
  if (!objektTyp) return true;
  return klararTyp === objektTyp;
}

export function maskinModell(m: DimMaskin | undefined | null): string {
  return (m?.visningsnamn && m.visningsnamn.trim()) || m?.modell || m?.maskin_id || '';
}
