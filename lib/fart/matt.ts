/**
 * H8-mätningen (2026-12-02): VAD tog tiden en minut när appen låste sig? Minikartans minutrad (lib/minikarta/pipKarta `minut`) visade BARA att det var segt (långa uppgifter,
 * timerglapp) — inte varför. Den här modulen samlar tre sorters siffror, billigt, och minutraden tömmer dem en gång per minut:
 *
 *   rakna(namn)     — hur många gånger något hände (kartbilder, React-renderingar av körvyn, GPS-fixar in/behandlade, databashämtningar …)
 *   tidtagning      — hur många millisekunder en namngiven del tog (mt(namn, fn) lindar en effekt; tid(namn, fn) en funktion)
 *   vaxer           — getters som svarar "hur stor är den här just nu" (spårpunkter i minnet, köer, källor, heap): går siffran uppåt över timmar växer något
 *
 * REGEL: allt är AV tills minikartans fönster öppnats (`sattMatt(true)`). Av = en enda boolesk kontroll per anrop, ingen Map, ingen tid. Mätningen får aldrig fälla något (try/catch överallt)
 * och aldrig loggas per händelse — bara summeras. Nycklarna är en fast lista (inga id:n, inga namn på människor): minnet är begränsat av antalet NAMN, inte av tiden.
 */

let pa = false;
const rak = new Map<string, number>();
interface Tid { n: number; ms: number; max: number }
const tider = new Map<string, Tid>();
const vaxande = new Map<string, VaxerHamta>();

/** Slå på/av mätningen. Av = allt töms och alla anrop är no-ops. */
export function sattMatt(pÅ: boolean): void { pa = pÅ; if (!pÅ) { rak.clear(); tider.clear(); } }
export function mattPa(): boolean { return pa; }

export function rakna(namn: string, d = 1): void {
  if (!pa) return;
  rak.set(namn, (rak.get(namn) ?? 0) + d);
}

const nuMs = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** Lägg till en redan mätt tid (för kod som mäter själv). */
export function tidKlar(namn: string, ms: number): void {
  if (!pa || !(ms >= 0)) return;
  const t = tider.get(namn);
  if (t) { t.n++; t.ms += ms; if (ms > t.max) t.max = ms; } else tider.set(namn, { n: 1, ms, max: ms });
}

/** Mät en funktion. Av = anropar den rakt av. Kastar den kastas felet vidare (tiden räknas ändå). */
export function tid<T>(namn: string, fn: () => T): T {
  if (!pa) return fn();
  const t0 = nuMs();
  try { return fn(); } finally { tidKlar(namn, nuMs() - t0); }
}

/** Linda en effekt: `useEffect(mt('larm', () => { … return () => … }), [deps])`. Städfunktionen rörs inte (bara uppsättningen mäts). */
export function mt<R>(namn: string, effekt: () => R): () => R {
  return () => tid(namn, effekt);
}

type VaxerVarde = number | string | null | undefined;
type VaxerHamta = () => VaxerVarde | Promise<VaxerVarde>;
type VaxerGrupp = () => Record<string, VaxerVarde> | Promise<Record<string, VaxerVarde>>;
const grupper = new Map<string, VaxerGrupp>();

/** Registrera en "hur stor är den nu"-räknare (får vara asynkron, t.ex. en IndexedDB-kö). Ger en funktion som tar bort den igen. Samma namn två gånger: den senaste gäller. */
export function registreraVaxer(namn: string, hamta: VaxerHamta): () => void {
  vaxande.set(namn, hamta);
  return () => { if (vaxande.get(namn) === hamta) vaxande.delete(namn); };
}

/** Som registreraVaxer men en funktion ger FLERA värden på en gång (en genomgång av kartans källor, lagringen …): nycklarna blir `prefix_nyckel`. */
export function registreraVaxerGrupp(prefix: string, hamta: VaxerGrupp): () => void {
  grupper.set(prefix, hamta);
  return () => { if (grupper.get(prefix) === hamta) grupper.delete(prefix); };
}

export interface MattMinut {
  n: Record<string, number>;
  /** namn → [antal, summa ms (avrundad), längsta ms (avrundad)] */
  tid: Record<string, [number, number, number]>;
  vaxer: Record<string, number | string>;
}

const GETTER_MAX_MS = 800;
const harRimligt = (v: VaxerVarde): v is number | string => (typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && v.length > 0);
const klipp = (v: number | string): number | string => (typeof v === 'number' ? Math.round(v) : v.slice(0, 80));
/** Väntar högst GETTER_MAX_MS på en asynkron getter: en kö som hänger (IndexedDB) får aldrig hålla kvar minutraden. */
const medTak = <T,>(p: T | Promise<T>): Promise<T | undefined> => Promise.race([Promise.resolve(p), new Promise<undefined>((r) => setTimeout(() => r(undefined), GETTER_MAX_MS))]).catch(() => undefined);

/** Läs och nolla räknare och tider; vaxer läses (nollas aldrig). Billigt: ett par tiotal nycklar. */
export async function taMinut(): Promise<MattMinut> {
  const n: Record<string, number> = {};
  rak.forEach((v, k) => { n[k] = v; });
  rak.clear();
  const t: Record<string, [number, number, number]> = {};
  tider.forEach((v, k) => { t[k] = [v.n, Math.round(v.ms), Math.round(v.max)]; });
  tider.clear();
  const vx: Record<string, number | string> = {};
  const jobb: Promise<void>[] = [];
  vaxande.forEach((hamta, k) => {
    let r: VaxerVarde | Promise<VaxerVarde>;
    try { r = hamta(); } catch { return; }
    jobb.push(medTak(r).then((v) => { if (v !== undefined && harRimligt(v)) vx[k] = klipp(v); }));
  });
  grupper.forEach((hamta, prefix) => {
    let r: Record<string, VaxerVarde> | Promise<Record<string, VaxerVarde>>;
    try { r = hamta(); } catch { return; }
    jobb.push(medTak(r).then((o) => { if (!o) return; for (const [k, v] of Object.entries(o)) if (harRimligt(v)) vx[`${prefix}_${k}`] = klipp(v); }));
  });
  await Promise.all(jobb);
  return { n, tid: t, vaxer: vx };
}

/** Tider sorterade efter summa, de `max` största, som kompakt text: "larm 412ms×58 (max 31)". */
export function tidsText(t: MattMinut['tid'], max = 6): string {
  return Object.entries(t).sort((a, b) => b[1][1] - a[1][1]).slice(0, max).map(([k, [n, ms, mx]]) => `${k} ${ms}ms×${n} (max ${mx})`).join(' · ');
}
