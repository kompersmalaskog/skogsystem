// "LARM VISADE" per trakt och förare (tabellen larm_visat, migration 20261201175817): varje larmkort som visades i körvyn — med eller utan Sett.
// Ren vymodell: raderna in, svenska ord ut. Föraren är den som KÖRDE (utford_av: Opti-passet eller skördarfilerna), maskinen står som källa bredvid.
// Fara har ingen Sett (en knapp som inte tar bort faran lär föraren att Sett inte fungerar), så "kvitterade" räknar bara Sett som faktiskt trycktes.

export interface LarmVisadRad {
  id: string; visad_at: string; sett_at: string | null;
  forare_id: string; forare_namn: string | null; utford_av: string | null; maskin_id: string | null;
  marker_type: string | null; marker_name: string | null; grupp: string | null; avstand_m: number | null;
}

export interface LarmVisadPost { id: string; tid: string; vad: string; avstand: string | null; sett: string }
export interface LarmVisadForare { nyckel: string; namn: string; maskin: string | null; visade: number; kvitterade: number; poster: LarmVisadPost[] }
export interface LarmVisadVy { visade: number; kvitterade: number; forare: LarmVisadForare[]; text: string }

const TZ = 'Europe/Stockholm';
const dag = new Intl.DateTimeFormat('sv-SE', { timeZone: TZ, day: 'numeric', month: 'short' });
const kl = new Intl.DateTimeFormat('sv-SE', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
/** "1 dec 08:12" i svensk tid. */
export const tidText = (iso: string): string => { const d = new Date(iso); return `${dag.format(d).replace('.', '')} ${kl.format(d)}`; };
const klText = (iso: string): string => kl.format(new Date(iso));

/** Visningsnamnet på det som larmade: markeringens namn, annars typen, annars "Okänt". */
export const vadText = (r: Pick<LarmVisadRad, 'marker_name' | 'marker_type'>): string => (r.marker_name?.trim() || r.marker_type?.trim() || 'Okänt');

/** Sett-kolumnen: klockslaget Sett trycktes, "Fara – ingen Sett" för en Röd, annars "Inte sett". */
export function settText(r: Pick<LarmVisadRad, 'sett_at' | 'grupp'>): string {
  if (r.sett_at) return `Sett ${klText(r.sett_at)}`;
  return r.grupp === 'fara' ? 'Fara – ingen Sett' : 'Inte sett';
}

/** Raderna per förare (den som körde), nyast först. `namn`: personens id → namn (medarbetare_visning), `maskiner`: maskin_id → maskinens namn. */
export function byggLarmVisade(rader: readonly LarmVisadRad[], namn: ReadonlyMap<string, string>, maskiner: Readonly<Record<string, string>>): LarmVisadVy {
  const per = new Map<string, LarmVisadForare>();
  const sorterade = [...rader].sort((a, b) => Date.parse(b.visad_at) - Date.parse(a.visad_at));
  for (const r of sorterade) {
    const person = r.utford_av ?? r.forare_id;
    const n = namn.get(person) ?? (person === r.forare_id ? r.forare_namn : null) ?? r.forare_namn ?? 'Okänd förare';
    const maskin = r.maskin_id ? (maskiner[r.maskin_id] ?? null) : null;
    const f = per.get(person) ?? { nyckel: person, namn: n, maskin, visade: 0, kvitterade: 0, poster: [] };
    f.visade += 1;
    if (r.sett_at) f.kvitterade += 1;
    if (!f.maskin && maskin) f.maskin = maskin;
    f.poster.push({ id: r.id, tid: tidText(r.visad_at), vad: vadText(r), avstand: r.avstand_m != null ? `${r.avstand_m} m` : null, sett: settText(r) });
    per.set(person, f);
  }
  const forare = Array.from(per.values()).sort((a, b) => b.visade - a.visade || a.namn.localeCompare(b.namn, 'sv'));
  const visade = forare.reduce((s, f) => s + f.visade, 0);
  const kvitterade = forare.reduce((s, f) => s + f.kvitterade, 0);
  return { visade, kvitterade, forare, text: `Larm visade ${visade} · kvitterade ${kvitterade}` };
}

// ── Admin: välj trakt och förare ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────

export interface LarmTraktRad { objekt_id: string; visad_at: string; sett_at: string | null }
export interface LarmTrakt { objekt_id: string; namn: string; visade: number; kvitterade: number; senast: string }

/** Trakterna som har visade larm, den senaste först. Namn ur `namn` (objekt_id → traktens namn); okänt namn står som "Okänd trakt", aldrig ett id. */
export function byggTrakter(rader: readonly LarmTraktRad[], namn: ReadonlyMap<string, string>): LarmTrakt[] {
  const per = new Map<string, LarmTrakt>();
  for (const r of rader) {
    const t = per.get(r.objekt_id) ?? { objekt_id: r.objekt_id, namn: namn.get(r.objekt_id) ?? 'Okänd trakt', visade: 0, kvitterade: 0, senast: r.visad_at };
    t.visade += 1;
    if (r.sett_at) t.kvitterade += 1;
    if (Date.parse(r.visad_at) > Date.parse(t.senast)) t.senast = r.visad_at;
    per.set(r.objekt_id, t);
  }
  return Array.from(per.values()).sort((a, b) => Date.parse(b.senast) - Date.parse(a.senast));
}

/** Raderna för EN förare (den som körde: utford_av, annars den som var inloggad). Utan val: alla. */
export function raderForForare(rader: readonly LarmVisadRad[], forareId: string | null): LarmVisadRad[] {
  return forareId ? rader.filter((r) => (r.utford_av ?? r.forare_id) === forareId) : [...rader];
}
