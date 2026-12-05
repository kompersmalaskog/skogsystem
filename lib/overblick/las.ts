// Läser hur långt de pågående trakterna kommit: skördat (vy_uppf_prod_per_objekt) och skotat (helikopter_lass = Opti + appens lass,
// aldrig dubbelt). En trakts data ligger under flera nummer: VO, extra nummer (objekt_alt_nummer), dim_objekt_id och maskinobjekt
// med samma VO — samma regel som produktionshögarna. Skördat och skotat läses VAR FÖR SIG och slås ihop här (aldrig en join).
// Ett läsfel är null (Överblicken säger det), aldrig en halv summa.

import type { SupabaseClient } from '@supabase/supabase-js';
import { hamtaAlla } from '@/lib/supabaseAlla';
import { hogarObjektIds, type AltNummerRad } from '@/lib/objektNummer';
import type { Framsteg } from './vy';

export interface FramstegObjekt { id: string; vo_nummer: string | null; dim_objekt_id?: string | null; status: string | null }

const PAGAR = new Set(['pagaende', 'skotning']);
const SIFFROR = /^\d+$/;

/** Alla nummer en trakts maskindata kan ligga under. */
export function traktIds(o: FramstegObjekt, alt: readonly AltNummerRad[], dim: readonly { objekt_id: string; vo_nummer: string | null }[]): string[] {
  const vo = String(o.vo_nummer ?? '').trim();
  const egna = alt.filter((a) => a.objekt_id === o.id);
  const ut = new Set<string>(vo ? hogarObjektIds(vo, egna) : []);
  if (o.dim_objekt_id) ut.add(o.dim_objekt_id);
  const kontrakt = new Set([vo, ...egna.filter((a) => SIFFROR.test(a.nummer)).map((a) => a.nummer)].filter(Boolean));
  for (const d of dim) if (d.vo_nummer && kontrakt.has(String(d.vo_nummer).trim())) ut.add(d.objekt_id);
  return [...ut];
}

/** Ren sammanställning: skördat och skotat per trakt. Ett nummer som två trakter delar räknas på båda (sällsynt, och då sägs det inte). */
export function sammanstallFramsteg(
  objekt: readonly FramstegObjekt[], alt: readonly AltNummerRad[], dim: readonly { objekt_id: string; vo_nummer: string | null }[],
  prod: readonly { objekt_id: string; volym_m3sub: number | null }[], lass: readonly { objekt_id: string | null; volym_m3sub: number | null }[],
): Map<string, Framsteg> {
  const skord = new Map<string, number>(); for (const p of prod) skord.set(p.objekt_id, (skord.get(p.objekt_id) ?? 0) + (Number(p.volym_m3sub) || 0));
  const skot = new Map<string, number>(); for (const l of lass) if (l.objekt_id) skot.set(l.objekt_id, (skot.get(l.objekt_id) ?? 0) + (Number(l.volym_m3sub) || 0));
  const ut = new Map<string, Framsteg>();
  for (const o of objekt) {
    if (!PAGAR.has(o.status ?? '')) continue;
    const ids = traktIds(o, alt, dim);
    ut.set(o.id, { skordat: ids.reduce((s, id) => s + (skord.get(id) ?? 0), 0), skotat: ids.reduce((s, id) => s + (skot.get(id) ?? 0), 0) });
  }
  return ut;
}

export async function lasFramsteg(supabase: SupabaseClient, objekt: readonly FramstegObjekt[]): Promise<Map<string, Framsteg> | null> {
  try {
    const pagar = objekt.filter((o) => PAGAR.has(o.status ?? ''));
    if (!pagar.length) return new Map();
    const altSvar = await supabase.from('objekt_alt_nummer').select('objekt_id, nummer, maskin_id').in('objekt_id', pagar.map((o) => o.id));
    if (altSvar.error) throw altSvar.error;
    const alt = (altSvar.data ?? []) as AltNummerRad[];
    const kontrakt = [...new Set(pagar.flatMap((o) => [String(o.vo_nummer ?? '').trim(), ...alt.filter((a) => a.objekt_id === o.id && SIFFROR.test(a.nummer)).map((a) => a.nummer)]).filter(Boolean))];
    const dimSvar = kontrakt.length ? await supabase.from('dim_objekt').select('objekt_id, vo_nummer').in('vo_nummer', kontrakt) : { data: [], error: null };
    if (dimSvar.error) throw dimSvar.error;
    const dim = (dimSvar.data ?? []) as { objekt_id: string; vo_nummer: string | null }[];
    const ids = [...new Set(pagar.flatMap((o) => traktIds(o, alt, dim)))];
    const [prod, lass] = await Promise.all([
      supabase.from('vy_uppf_prod_per_objekt').select('objekt_id, volym_m3sub').in('objekt_id', ids),
      hamtaAlla<{ objekt_id: string; volym_m3sub: number | null }>(
        () => supabase.from('helikopter_lass').select('objekt_id, volym_m3sub, maskin_id, datum, skapad_tid').in('objekt_id', ids) as any,
        ['objekt_id', 'maskin_id', 'datum', 'skapad_tid', 'volym_m3sub']),
    ]);
    if (prod.error) throw prod.error;
    if (lass.error) throw lass.error;
    return sammanstallFramsteg(objekt, alt, dim, (prod.data ?? []) as any, lass.data);
  } catch (e) {
    console.warn('Överblick – framsteg:', e);
    return null;
  }
}
