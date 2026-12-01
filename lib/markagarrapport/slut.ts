// Slutrapportens data (Martin 2026-12-01) — det som inte är virket: när, hur grovt, mättes det rätt, vad sparades,
// var ligger virket och vem man frågar. Rena funktioner först (testade), läsningarna sist.
//
// Regel: ett läsfel eller något som saknas blir null/tomt — vyn skriver då ingen rad. Inget gissas.
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Slutdata } from './types';
import { arOvrigYta } from '@/lib/vidaYtaTyp';

/** Ett uppehåll på mer än så här många dagar mellan två fällningsdagar delar avverkningen i omgångar. */
export const OMGANG_UPPEHALL_DAGAR = 7;
/** Grovleksklasserna, cm i brösthöjd: under 20, 20–30, 30–40, 40–50, 50 och grövre. */
export const GROVLEK_GRANSER_CM = [20, 30, 40, 50];
/** "Grova" barrträd i raden om timmer: från 30 cm. */
export const GROV_CM = 30;

function dagNr(iso: string): number {
  const [a, m, d] = iso.split('-').map(Number);
  return Date.UTC(a, m - 1, d) / 86_400_000;
}

/** Delar stammarna i omgångar efter fällningsdag. Stammar utan dag räknas inte. Ordnat på tid. */
export function delaOmgangar(
  stammar: { dag: string | null; lat: number | null; lng: number | null }[],
  uppehall = OMGANG_UPPEHALL_DAGAR,
): Slutdata['omgangar'] {
  const perDag = new Map<string, { n: number; lat: number; lng: number; np: number }>();
  for (const s of stammar) {
    if (!s.dag) continue;
    const a = perDag.get(s.dag) ?? { n: 0, lat: 0, lng: 0, np: 0 };
    a.n += 1;
    if (s.lat != null && s.lng != null && Number.isFinite(s.lat) && Number.isFinite(s.lng)) { a.lat += s.lat; a.lng += s.lng; a.np += 1; }
    perDag.set(s.dag, a);
  }
  const dagar = [...perDag.keys()].sort();
  const ut: Slutdata['omgangar'] = [];
  let cur: { fran: string; till: string; n: number; lat: number; lng: number; np: number } | null = null;
  for (const d of dagar) {
    const a = perDag.get(d)!;
    if (cur && dagNr(d) - dagNr(cur.till) <= uppehall) {
      cur.till = d; cur.n += a.n; cur.lat += a.lat; cur.lng += a.lng; cur.np += a.np;
    } else {
      if (cur) ut.push(avsluta(cur));
      cur = { fran: d, till: d, n: a.n, lat: a.lat, lng: a.lng, np: a.np };
    }
  }
  if (cur) ut.push(avsluta(cur));
  return ut;
}

function avsluta(c: { fran: string; till: string; n: number; lat: number; lng: number; np: number }) {
  return { fran: c.fran, till: c.till, stammar: c.n, lat: c.np > 0 ? c.lat / c.np : null, lng: c.np > 0 ? c.lng / c.np : null };
}

/** Antal träd per grovleksklass. Träd utan diameter räknas inte. Tomma klasser i ändarna tas bort, inte i mitten. */
export function grovleksklasser(dbhMm: (number | null)[]): Slutdata['grovlek'] {
  const g = GROVLEK_GRANSER_CM;
  const klasser = [{ fran_cm: 0, till_cm: g[0] as number | null, stammar: 0 }];
  for (let i = 0; i < g.length; i++) klasser.push({ fran_cm: g[i], till_cm: i + 1 < g.length ? g[i + 1] : null, stammar: 0 });
  for (const v of dbhMm) {
    if (v == null || !(v > 0)) continue;
    const cm = v / 10;
    let i = klasser.length - 1;
    while (i > 0 && cm < klasser[i].fran_cm) i--;
    klasser[i].stammar += 1;
  }
  let a = 0, b = klasser.length;
  while (a < b && klasser[a].stammar === 0) a++;
  while (b > a && klasser[b - 1].stammar === 0) b--;
  return klasser.slice(a, b);
}

// ── Läsningar ───────────────────────────────────────────────────────────────

const HANSYN_SYMBOL: Record<string, string> = {
  culturemonument: 'Kulturlämning',
  culturestump: 'Kulturstubbe',
  odlingsrose: 'Odlingsröse',
  eternitytree: 'Evighetsträd',
  naturecorner: 'Naturhörna',
  highstump: 'Högstubbe',
};
const HANSYN_YTA: Record<string, string> = {
  protected: 'Naturhänsyn',
  culture: 'Kulturmiljö',
  fornlamning: 'Fornlämning',
};
const HANSYN_ORDNING = ['Kulturlämning', 'Kulturstubbe', 'Fornlämning', 'Kulturmiljö', 'Odlingsröse', 'Naturhänsyn', 'Evighetsträd', 'Naturhörna', 'Högstubbe'];
const FOTO_MAX = 6;

/** Hänsyn ur planerarens markeringar: antal per sort och fotona. Ren — läsningen ger raderna. */
export function hansynUrMarkeringar(rader: { data: Record<string, unknown> | null }[]): {
  hansyn: Slutdata['hansyn']; avlagg: number; foton: { sokvag: string; typ: string; kommentar: string | null }[];
} {
  const antal = new Map<string, number>();
  const foton: { sokvag: string; typ: string; kommentar: string | null }[] = [];
  let avlagg = 0;
  for (const r of rader) {
    const d = r.data ?? {};
    const symbol = typeof d.type === 'string' ? d.type : null;
    const zon = typeof d.zoneType === 'string' ? d.zoneType : null;
    if (symbol === 'landing') { avlagg += 1; continue; }
    const typ = (symbol && HANSYN_SYMBOL[symbol]) || (zon && HANSYN_YTA[zon]) || null;
    if (!typ) continue;
    antal.set(typ, (antal.get(typ) ?? 0) + 1);
    const sokvag = typeof d.photoPath === 'string' && d.photoPath ? d.photoPath : null;
    if (sokvag && foton.length < FOTO_MAX) {
      const k = typeof d.comment === 'string' ? d.comment.trim() : '';
      foton.push({ sokvag, typ, kommentar: k || null });
    }
  }
  const hansyn = [...antal.entries()]
    .sort((a, b) => HANSYN_ORDNING.indexOf(a[0]) - HANSYN_ORDNING.indexOf(b[0]))
    .map(([typ, n]) => ({ typ, antal: n }));
  return { hansyn, avlagg, foton };
}

/** Stockarnas längd mot apteringsfönstret. Stockar utan fönster för sitt sortiment räknas inte. */
export function langdMotFonster(
  stockar: { sortiment_id: string | null; langd_cm: number | null }[],
  fonster: { sortiment_id: string; langd_min_cm: number | null; langd_max_cm: number | null }[],
): Slutdata['langder'] {
  const f = new Map(fonster.map(x => [x.sortiment_id, x]));
  let bedomda = 0, utanfor = 0;
  for (const s of stockar) {
    if (!s.sortiment_id || s.langd_cm == null) continue;
    const g = f.get(s.sortiment_id);
    if (!g || (g.langd_min_cm == null && g.langd_max_cm == null)) continue;
    bedomda += 1;
    if ((g.langd_min_cm != null && s.langd_cm < g.langd_min_cm) || (g.langd_max_cm != null && s.langd_cm > g.langd_max_cm)) utanfor += 1;
  }
  return bedomda > 0 ? { bedomda, utanfor } : null;
}

const MARKERING_FOTO_BUCKET = 'markering-foton';
const FOTO_GILTIG_S = 60 * 60;

/** Läser allt utom virket. Varje del faller för sig: ett läsfel ger null/tomt i just den delen. */
export async function lasSlutdata(supabase: SupabaseClient, a: {
  objektIdText: string;
  objektUuid: string | null;
  objektNamn: string | null;
  maskinIds: string[];
  stockar: { sortiment_id: string | null; langd_cm: number | null }[];
}): Promise<Omit<Slutdata, 'omgangar' | 'grovlek' | 'grova_barr' | 'bjork'>> {
  const sakert = async <T,>(f: () => PromiseLike<T>, reserv: T): Promise<T> => {
    try { return await f(); } catch (e) { console.error('[markagarrapport] slutdata', e); return reserv; }
  };

  // dim_objekt: framkört, skördat, GROT (alla rader med objektets nummer — skördarens och skotarens).
  const dims = await sakert(async () => {
    const { data, error } = await supabase.from('dim_objekt')
      .select('skordning_avslutad, skotning_avslutad, grot_anpassad, grot_hamtad, egen_skotning')
      .or(`objekt_id.eq.${a.objektIdText},vo_nummer.eq.${a.objektIdText}`);
    if (error) throw error;
    return (data ?? []) as { skordning_avslutad: string | null; skotning_avslutad: string | null; grot_anpassad: boolean | null; grot_hamtad: string | null; egen_skotning: boolean | null }[];
  }, []);
  const max = (v: (string | null)[]) => v.filter((x): x is string => !!x).sort().pop() ?? null;
  // Framkört först när ALLA rader säger det (en rad utan datum = en maskin som inte är klar).
  const skotning_klar = dims.length > 0 && dims.every(d => d.skotning_avslutad) ? max(dims.map(d => d.skotning_avslutad)) : null;
  const skordning_klar = max(dims.map(d => d.skordning_avslutad));
  const grot = { anpassad: dims.some(d => d.grot_anpassad === true), hamtad: max(dims.map(d => d.grot_hamtad)) };

  // Objektet: bolag och Vidas inköpare.
  const obj = a.objektUuid ? await sakert(async () => {
    const { data, error } = await supabase.from('objekt').select('bolag, inkopare, inkopare_tel').eq('id', a.objektUuid!).maybeSingle();
    if (error) throw error;
    return data as { bolag: string | null; inkopare: string | null; inkopare_tel: string | null } | null;
  }, null) : null;

  // Den inloggade (rapporten skapas av admin): kontakt hos Kompersmåla Skog.
  const kontakt = await sakert(async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user?.email) return null;
    const { data } = await supabase.from('medarbetare').select('namn, telefon').eq('epost', user.email).maybeSingle();
    const m = data as { namn: string | null; telefon: string | null } | null;
    return m?.namn ? { namn: m.namn, tel: m.telefon?.trim() || null } : null;
  }, null);

  // Kontrollmätningar av skördarens mätning på just det här objektet (en kontroll med egna stockar = en mätning).
  const kontroller = a.objektNamn && a.maskinIds.length > 0 ? await sakert(async () => {
    const { data, error } = await supabase.rpc('kalibrering_kontroller')
      .in('maskin_id', a.maskinIds).eq('object_name', a.objektNamn!);
    if (error) throw error;
    return Array.isArray(data) ? data.length : 0;
  }, null as number | null) : null;

  // Längderna mot apteringsfönstret.
  const langder = await sakert(async () => {
    const { data, error } = await supabase.from('dim_objekt_sortiment_fonster')
      .select('sortiment_id, langd_min_cm, langd_max_cm').eq('objekt_id', a.objektIdText);
    if (error) throw error;
    return langdMotFonster(a.stockar, (data ?? []) as { sortiment_id: string; langd_min_cm: number | null; langd_max_cm: number | null }[]);
  }, null as Slutdata['langder']);

  // Hänsyn och avlägg ur planeringen + Vidas avlägg och hänsynsytor.
  let hansyn: Slutdata['hansyn'] = [];
  let avlagg = 0;
  let foton: Slutdata['foton'] = [];
  let egenkontroll: Slutdata['egenkontroll'] = null;
  if (a.objektUuid) {
    const rader = await sakert(async () => {
      const { data, error } = await supabase.from('planering_markeringar').select('data').eq('objekt_id', a.objektUuid!);
      if (error) throw error;
      return (data ?? []) as { data: Record<string, unknown> | null }[];
    }, [] as { data: Record<string, unknown> | null }[]);
    const h = hansynUrMarkeringar(rader);
    hansyn = h.hansyn;
    avlagg = h.avlagg;
    const vida = await sakert(async () => {
      const { data, error } = await supabase.from('objekt_geometri').select('geometri').eq('objekt_id', a.objektUuid!).maybeSingle();
      if (error) throw error;
      const features = ((data as { geometri?: { features?: { properties?: Record<string, unknown> }[] } } | null)?.geometri?.features) ?? [];
      let av = 0, hy = 0;
      for (const f of features) {
        const p = f.properties ?? {};
        if (p._lager === 'L_TILLAGGSPUNKTER' && String(p.FLBESKR ?? '').toLowerCase().includes('virkesavl')) av += 1;
        if (p._lager === 'L_TILLAGGSYTOR' && !arOvrigYta(p)) hy += 1;
      }
      return { av, hy };
    }, { av: 0, hy: 0 });
    avlagg += vida.av;
    if (vida.hy > 0) {
      const i = hansyn.findIndex(x => x.typ === 'Naturhänsyn');
      if (i >= 0) hansyn[i] = { ...hansyn[i], antal: hansyn[i].antal + vida.hy };
      else hansyn = [...hansyn, { typ: 'Naturhänsyn', antal: vida.hy }];
    }
    foton = (await Promise.all(h.foton.map(f => sakert(async () => {
      const { data, error } = await supabase.storage.from(MARKERING_FOTO_BUCKET).createSignedUrl(f.sokvag, FOTO_GILTIG_S);
      if (error || !data?.signedUrl) return null;
      return { url: data.signedUrl, typ: f.typ, kommentar: f.kommentar };
    }, null)))).filter((x): x is Slutdata['foton'][number] => !!x);
    egenkontroll = await sakert(async () => {
      const { data, error } = await supabase.from('egenkontroll').select('status').eq('objekt_id', a.objektUuid!);
      if (error) throw error;
      const r = (data ?? []) as { status: string | null }[];
      if (r.length === 0) return 'saknas' as const;
      return r.some(x => x.status === 'klar') ? 'klar' as const : 'pagaende' as const;
    }, null as Slutdata['egenkontroll']);
  }

  return {
    kontroller, langder, grot, hansyn, foton, avlagg, skotning_klar, skordning_klar,
    bolag: obj?.bolag?.trim() || null,
    inkopare: obj?.inkopare?.trim() ? { namn: obj.inkopare.trim(), tel: obj.inkopare_tel?.trim() || null } : null,
    kontakt,
    egenkontroll,
  };
}
