// Läser underlaget till "Så kördes trakten". Varje källa för sig (aldrig en
// join), alla sidor (hamtaAlla), och ett läsfel är ett fel - aldrig en halv
// lista som ser ut som "skotaren körde bara två dagar".

import type { SupabaseClient } from '@supabase/supabase-js';
import { hamtaAlla } from '@/lib/supabaseAlla';
import { objektIds, type AltRad, type DimRad } from '@/lib/objektoversikt/berakna';
import type { KorningDygn } from './egenkontrollKorning';

export type KorningUnderlag = {
  skordat: KorningDygn[];
  skotat: KorningDygn[];
  namn: Map<string, string>;
};

const SIFFROR = /^\d+$/;

export async function lasKorning(sb: SupabaseClient, objektId: string): Promise<KorningUnderlag> {
  const { data: objekt, error: oFel } = await sb
    .from('objekt')
    .select('id, vo_nummer, dim_objekt_id')
    .eq('id', objektId)
    .maybeSingle();
  if (oFel) throw new Error(`Kunde inte läsa objektet: ${oFel.message}`);
  if (!objekt) throw new Error('Objektet finns inte.');
  const o = objekt as { id: string; vo_nummer: string | null; dim_objekt_id: string | null };

  const { data: alt, error: aFel } = await sb
    .from('objekt_alt_nummer')
    .select('objekt_id, nummer, maskin_id')
    .eq('objekt_id', o.id);
  if (aFel) throw new Error(`Kunde inte läsa objektets nummer: ${aFel.message}`);
  const altRader = (alt ?? []) as AltRad[];

  const vo = o.vo_nummer?.trim() || null;
  const voSet = [vo, ...altRader.filter((a) => SIFFROR.test(a.nummer)).map((a) => a.nummer)].filter((v): v is string => !!v);
  let dimRader: DimRad[] = [];
  if (voSet.length) {
    const { data: dim, error: dFel } = await sb.from('dim_objekt').select('objekt_id, vo_nummer').in('vo_nummer', voSet);
    if (dFel) throw new Error(`Kunde inte läsa maskinobjekten: ${dFel.message}`);
    dimRader = (dim ?? []) as DimRad[];
  }

  const ids = [...objektIds(o, dimRader, altRader)];
  if (ids.length === 0) return { skordat: [], skotat: [], namn: new Map() };

  const [prod, lass] = await Promise.all([
    hamtaAlla<{ datum: string; maskin_id: string; volym_m3sub: number | null }>(
      () => sb.from('fakt_produktion').select('id, datum, maskin_id, volym_m3sub').in('objekt_id', ids) as never,
      'id',
    ),
    hamtaAlla<{ datum: string; maskin_id: string; volym_m3sub: number | null }>(
      () => sb.from('helikopter_lass').select('datum, maskin_id, objekt_id, volym_m3sub, skapad_tid').in('objekt_id', ids) as never,
      ['datum', 'maskin_id', 'objekt_id', 'skapad_tid'],
    ),
  ]);
  if (prod.error) throw new Error(`Kunde inte läsa skördarens produktion: ${prod.error.message ?? prod.error}`);
  if (lass.error) throw new Error(`Kunde inte läsa skotarens lass: ${lass.error.message ?? lass.error}`);

  const till = (r: { datum: string; maskin_id: string; volym_m3sub: number | null }): KorningDygn => ({
    datum: String(r.datum).slice(0, 10),
    maskin_id: r.maskin_id,
    volym: Number(r.volym_m3sub ?? 0),
  });
  const skordat = prod.data.map(till);
  const skotat = lass.data.map(till);

  const maskinIdn = [...new Set([...skordat, ...skotat].map((r) => r.maskin_id))];
  const namn = new Map<string, string>();
  if (maskinIdn.length) {
    const { data: dm } = await sb.from('dim_maskin').select('maskin_id, visningsnamn').in('maskin_id', maskinIdn);
    for (const d of (dm ?? []) as { maskin_id: string; visningsnamn: string | null }[]) {
      if (d.visningsnamn) namn.set(d.maskin_id, d.visningsnamn);
    }
  }
  return { skordat, skotat, namn };
}
