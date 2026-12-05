// Raderingsloggen för föräldralösa kommentarer (server): markering_delete_logg läses bara med service-nyckeln (RLS på, inga policies) — vem som raderade är
// admin-information. Ren funktion mot en klient som skickas in, så den går att testa utan databas.

import type { RaderingsLogg } from './markeringSkydd';

/** Högst så många markeringar per anrop. */
export const LOGG_MAX_IDN = 200;

interface DbLike { from: (t: string) => any }

/** Senaste raderingen per markering för de givna id:n på ett objekt, med namnet på den som raderade. Äldre rader (före migrationen) saknar vem/maskin/vy → null. */
export async function lasRaderingsLogg(db: DbLike, objektId: string, markerIds: readonly string[]): Promise<{ ok: true; rader: RaderingsLogg[] } | { ok: false; fel: string }> {
  const ids = [...new Set(markerIds.map(String).filter((s) => /^[A-Za-z0-9_.-]{1,64}$/.test(s)))].slice(0, LOGG_MAX_IDN);
  if (ids.length === 0) return { ok: true, rader: [] };
  const fraga = (kolumner: string) => db.from('markering_delete_logg').select(kolumner).eq('objekt_id', objektId).in('marker_id', ids).order('raderad_at', { ascending: false });
  let { data, error } = await fraga('marker_id, typ, data, raderad_at, raderad_medarbetare, raderad_maskin, raderad_vy');
  let nyaKolumner = !error;
  if (error && (error.code === '42703' || /raderad_/.test(String(error.message ?? '')))) {   // migrationen inte körd: läs det som finns
    ({ data, error } = await fraga('marker_id, typ, data, raderad_at'));
    nyaKolumner = false;
  }
  if (error || !Array.isArray(data)) return { ok: false, fel: 'Kunde inte läsa raderingsloggen' };
  const senaste = new Map<string, any>();
  for (const r of data) if (!senaste.has(String(r.marker_id))) senaste.set(String(r.marker_id), r);   // nyast först (order desc)
  const medIds = nyaKolumner ? [...new Set([...senaste.values()].map((r) => r.raderad_medarbetare).filter(Boolean))] : [];
  const namn = new Map<string, string>();
  if (medIds.length) {
    const { data: med } = await db.from('medarbetare').select('id, namn').in('id', medIds);
    for (const m of med ?? []) namn.set(String(m.id), String(m.namn ?? ''));
  }
  return {
    ok: true,
    rader: [...senaste.values()].map((r) => ({
      marker_id: String(r.marker_id), typ: String(r.typ ?? ''), data: r.data ?? null, raderad_at: String(r.raderad_at),
      raderad_av_namn: r.raderad_medarbetare ? (namn.get(String(r.raderad_medarbetare)) || null) : null,
      raderad_maskin: r.raderad_maskin ?? null, raderad_vy: r.raderad_vy ?? null,
    })),
  };
}
