// Läsningen för Admin › Larm visade (tabellen larm_visat läses bara av admin — RLS; sidan kräver dessutom admin på servern). Ett läsfel är ett fel, aldrig "inga larm".
import { hamtaVisningsnamn } from '@/lib/medarbetarNamn';
import { DIM_MASKIN_NAMN_KOLUMNER, maskinNamnMap } from '@/lib/maskinNamn';
import { byggTrakter, type LarmTrakt, type LarmTraktRad, type LarmVisadRad } from './larmVisade';

interface Db { from: (t: string) => any; rpc?: (fn: string, a: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }> }

const SIDA = 1000;
/** Skyddsgräns: en läsning som aldrig tar slut är ett fel i sig. */
const MAX_RADER = 50_000;

async function allaSidor<T>(bygg: (fran: number, till: number) => PromiseLike<{ data: T[] | null; error: any }>): Promise<T[]> {
  const ut: T[] = [];
  for (let fran = 0; fran < MAX_RADER; fran += SIDA) {
    const { data, error } = await bygg(fran, fran + SIDA - 1);
    if (error) throw error;
    ut.push(...(data ?? []));
    if (!data || data.length < SIDA) return ut;
  }
  throw new Error('för många rader');
}

/** Trakterna som har visade larm (en rad per trakt). */
export async function lasTrakter(db: Db): Promise<{ trakter: LarmTrakt[]; fel: string | null }> {
  try {
    const rader = await allaSidor<LarmTraktRad>((a, b) => db.from('larm_visat').select('objekt_id, visad_at, sett_at').order('visad_at', { ascending: false }).order('id').range(a, b));
    const ids = Array.from(new Set(rader.map((r) => r.objekt_id)));
    const namn = new Map<string, string>();
    for (let i = 0; i < ids.length; i += 100) {
      const { data, error } = await db.from('objekt').select('id, namn').in('id', ids.slice(i, i + 100));
      if (error) throw error;
      for (const o of (data ?? []) as { id: string; namn: string | null }[]) if (o.namn) namn.set(o.id, o.namn);
    }
    return { trakter: byggTrakter(rader, namn), fel: null };
  } catch (e) {
    console.error('[admin larm visade] trakter', e);
    return { trakter: [], fel: 'Kunde inte läsa larmen' };
  }
}

const KOLUMNER = 'id, visad_at, sett_at, forare_id, forare_namn, utford_av, maskin_id, marker_type, marker_name, grupp, avstand_m';

/** Alla visade larm på en trakt, med förarnamn (personens id → namn) och maskinnamn. */
export async function lasTraktRader(db: Db, objektId: string): Promise<{ rader: LarmVisadRad[]; objektNamn: string | null; namn: Map<string, string>; maskiner: Record<string, string>; fel: string | null }> {
  try {
    const rader = await allaSidor<LarmVisadRad>((a, b) => db.from('larm_visat').select(KOLUMNER).eq('objekt_id', objektId).order('visad_at', { ascending: false }).order('id').range(a, b));
    const o = await db.from('objekt').select('namn').eq('id', objektId).limit(1);
    if (o.error) throw o.error;
    const [namn, maskiner] = await Promise.all([
      hamtaVisningsnamn(rader.flatMap((r) => [r.utford_av, r.forare_id]), db as any),
      db.from('dim_maskin').select(DIM_MASKIN_NAMN_KOLUMNER),
    ]);
    return { rader, objektNamn: (o.data?.[0]?.namn as string | undefined) ?? null, namn, maskiner: maskinNamnMap((maskiner.data ?? []) as any), fel: null };
  } catch (e) {
    console.error('[admin larm visade] rader', e);
    return { rader: [], objektNamn: null, namn: new Map(), maskiner: {}, fel: 'Kunde inte läsa larmen' };
  }
}
