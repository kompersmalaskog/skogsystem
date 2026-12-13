// STARTA JOBB — ta bort ett jobb som startats av misstag (Martin 2026-12-13: Jönsamåla 1:1). Bara admin (RLS objekt_admin).
//
// Att ta bort ett objekt TAR MED SIG allt som hänger på det (markeringar, körspår, lass, kommentarer, kö … — on delete cascade).
// Därför får ett jobb bara tas bort när inget sådant finns. Kontrollen görs här, precis före borttagningen, mot databasen —
// aldrig bara på det listan visade. Finns något sägs vad, och ingenting tas bort.

import type { SupabaseClient } from '@supabase/supabase-js';

/** Tabeller som försvinner med jobbet (cascade) och som en människa har lagt arbete i. Namnet är det som sägs i felet. */
export const HANGER_PA: readonly { tabell: string; ord: (n: number) => string }[] = [
  { tabell: 'planering_markeringar', ord: (n) => `${n} ${n === 1 ? 'markering' : 'markeringar'} på kartan` },
  { tabell: 'hyttspar', ord: (n) => `körspår från ${n === 1 ? 'en dag' : `${n} dagar`}` },
  { tabell: 'skotar_lass', ord: (n) => `${n} lass` },
  { tabell: 'kartkommentar', ord: (n) => `${n} ${n === 1 ? 'kommentar' : 'kommentarer'}` },
  { tabell: 'maskin_ko', ord: () => 'en plats i en maskins kö' },
  { tabell: 'egenkontroll', ord: () => 'en egenkontroll' },
  { tabell: 'objekt_besok', ord: (n) => `${n} ${n === 1 ? 'besök' : 'besök'}` },
];

export interface TaBortMal {
  jobbId: string;
  /** maskinobjekt som hör till numret — finns det maskindata tas jobbet aldrig bort */
  dimIds: readonly string[];
}

export type TaBortSvar = { ok: true } | { ok: false; fel: string };

/** Får jobbet visas med "Ta bort jobbet"? Bara admin, bara en planeringsrad, och ingen maskin har skickat data. */
export function kanTaBort(j: { jobbId: string | null; dimIds: readonly string[]; maskiner: readonly unknown[] }, arAdmin: boolean): boolean {
  return arAdmin && !!j.jobbId && j.dimIds.length === 0 && j.maskiner.length === 0;
}

export async function taBortJobb(supabase: SupabaseClient, mal: TaBortMal): Promise<TaBortSvar> {
  if (mal.dimIds.length > 0) return { ok: false, fel: 'En maskin har skickat data på jobbet. Det går inte att ta bort.' };

  const hittat: string[] = [];
  for (const h of HANGER_PA) {
    const r = await supabase.from(h.tabell).select('*', { count: 'exact', head: true }).eq('objekt_id', mal.jobbId);
    if (r.error) return { ok: false, fel: `Kunde inte kontrollera jobbet (${r.error.message}). Ingenting togs bort.` };
    const n = r.count ?? 0;
    if (n > 0) hittat.push(h.ord(n));
  }
  if (hittat.length) return { ok: false, fel: `Jobbet har ${hittat.join(', ')}. Ta bort det först, eller låt jobbet vara kvar.` };

  const d = await supabase.from('objekt').delete().eq('id', mal.jobbId).select('id');
  if (d.error) {
    if (d.error.code === '23503') return { ok: false, fel: 'Något annat i appen hänger på jobbet. Det går inte att ta bort.' };
    return { ok: false, fel: `Jobbet kunde inte tas bort: ${d.error.message}` };
  }
  if (!d.data || d.data.length !== 1) return { ok: false, fel: 'Jobbet togs inte bort. Bara admin kan ta bort jobb.' };
  return { ok: true };
}
