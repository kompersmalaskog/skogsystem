// Skotarens lassrader i uppföljningens detaljvy — en rad = ett lass.
//
// Volymen per maskin och dag kommer ur helikopter_lass (Opti + appen + den
// manuella totalen från november, aldrig dubbelt). Transformen räknar LASS,
// så raderna återskapas per dag:
//  • opti  → Optis egna fakt_lass-rader (riktiga lass, med körsträcka).
//  • app   → en rad per lass föraren tryckt Klar på den dagen (lossningsdagen,
//            svensk tid — samma dag som helikopter_lass räknar på), dagens
//            volym jämnt delad.
//  • manuell → antalet lass ur appen (annars Opti) den dagen, med den manuella
//            dagsvolymen jämnt delad — den manuella totalen ändrar volymen, inte
//            hur många lass som kördes.
//  • en dag där lassen inte går att hitta → EN rad med dagens volym och
//            `utanAntal: true`. Den bär volym men räknas ALDRIG som ett
//            lass. Förut blev den "1 lass", och då stod 159 m³ på ett lass.

export type LassRad = {
  objekt_id: string;
  maskin_id: string | null;
  datum: string | null;
  volym_m3sub: number;
  korstracka_m: number | null;
  /** Raden bär bara volym — antalet lass den dagen är okänt. */
  utanAntal?: true;
};

export type HeliLassRad = {
  objekt_id: string;
  maskin_id: string;
  datum: string;
  volym_m3sub: number | string | null;
  kalla: string | null;
};

export const nyckel = (maskin: string, datum: string) => `${maskin}|${datum}`;

/** Svensk dag (YYYY-MM-DD) för en tidpunkt. */
export function svenskDag(iso: string): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
}

/**
 * Antal lass per maskin och lossningsdag ur appens lass — samma urval som
 * helikopter_lass: bara Klar (status bekraftat, inte auto), dagen = svensk dag
 * för lossningen. Ett lass räknas en gång per dag det lossades på.
 */
export function appLassPerDag(rader: {
  id: string;
  maskin_id: string | null;
  status: string | null;
  bekraftad_av: string | null;
  skotar_lass_del?: { lossad_tid: string | null }[] | null;
}[]): Map<string, number> {
  const sett = new Map<string, Set<string>>();
  for (const l of rader) {
    if (l.status !== 'bekraftat' || l.bekraftad_av === 'auto' || !l.maskin_id) continue;
    for (const d of l.skotar_lass_del || []) {
      if (!d.lossad_tid) continue;
      const k = nyckel(l.maskin_id, svenskDag(d.lossad_tid));
      (sett.get(k) ?? sett.set(k, new Set()).get(k)!).add(l.id);
    }
  }
  const ut = new Map<string, number>();
  sett.forEach((s, k) => ut.set(k, s.size));
  return ut;
}

/** Bygger lassraderna. `appAntal` null = appens lass gick inte att läsa. */
export function byggLassRader(hl: HeliLassRad[], opti: LassRad[], appAntal: Map<string, number> | null): LassRad[] {
  const optiPerNyckel = new Map<string, LassRad[]>();
  for (const r of opti) {
    if (r.maskin_id && r.datum) (optiPerNyckel.get(nyckel(r.maskin_id, r.datum)) ?? optiPerNyckel.set(nyckel(r.maskin_id, r.datum), []).get(nyckel(r.maskin_id, r.datum))!).push(r);
  }
  const hlNycklar = new Set<string>();
  const rader: LassRad[] = [];
  for (const d of hl) {
    const k = nyckel(d.maskin_id, d.datum);
    hlNycklar.add(k);
    const vol = Number(d.volym_m3sub) || 0;
    const bara = (): LassRad => ({ objekt_id: d.objekt_id, maskin_id: d.maskin_id, datum: d.datum, volym_m3sub: vol, korstracka_m: null, utanAntal: true });
    const optiRader = optiPerNyckel.get(k) || [];
    if (d.kalla === 'opti' && optiRader.length) { rader.push(...optiRader); continue; }
    // app och manuell: antalet lass är förarens Klar-lass den dagen (manuell:
    // annars Optis). Volymen är helikopterns för dagen, jämnt delad. Den manuella
    // totalen (från november) ändrar volymen per dag, aldrig hur många lass som kördes.
    const app = appAntal?.get(k) || 0;
    const n = app > 0 ? app : d.kalla === 'manuell' ? optiRader.length : 0;
    if (n <= 0) { rader.push(bara()); continue; }
    for (let i = 0; i < n; i++) rader.push({ objekt_id: d.objekt_id, maskin_id: d.maskin_id, datum: d.datum, volym_m3sub: vol / n, korstracka_m: app > 0 ? null : (optiRader[i]?.korstracka_m ?? null) });
  }
  // Opti-rader helikoptern inte känner (grot utan maskin/dag) behålls.
  for (const r of opti) {
    if (!(r.maskin_id && r.datum) || !hlNycklar.has(nyckel(r.maskin_id, r.datum))) rader.push(r);
  }
  return rader;
}

/** Är raden ett riktigt lass? (En rad med bara volym är det inte.) */
export const arLass = (l: { utanAntal?: boolean }) => !l.utanAntal;
