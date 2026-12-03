// Läs och skriv `markagare_tidskrav` — det enda stället i appen som pratar med tabellen.
// Varje skrivning läser tillbaka raden (select efter insert/update): noll rader är ett fel, aldrig "sparat".
// Saknas tabellen (migrationen inte körd) säger läsningen det, så vyn kan säga "inte aktiverat än" i stället för "inga krav".

import type { Tidskrav } from './tidskrav';

export const TIDSKRAV_TABELL = 'markagare_tidskrav';
export const TIDSKRAV_KOL = 'id, objekt_id, markagare, plats_text, lat, lng, vad, nar_typ, datum, anteckning, skapad_av, skapad_at, klar_at';

type Fel = { code?: string; message?: string } | null;
// Minsta möjliga form av supabase-klienten som behövs här (testerna skickar en fejk).
type Klient = { from: (t: string) => any };

export type TidskravLasning =
  | { typ: 'ok'; krav: Tidskrav[] }
  | { typ: 'saknas' }          // tabellen finns inte än
  | { typ: 'fel'; text: string };

const tabellSaknas = (e: Fel) => !!e && (e.code === 'PGRST205' || e.code === '42P01' || /markagare_tidskrav/.test(e.message ?? '') && /does not exist|schema cache/.test(e.message ?? ''));

/** Alla krav (de är få: ett par per trakt). Sorterade på datum. */
export async function lasTidskrav(sb: Klient): Promise<TidskravLasning> {
  const ut: Tidskrav[] = [];
  for (let fran = 0; ; fran += 1000) {
    const { data, error } = await sb.from(TIDSKRAV_TABELL).select(TIDSKRAV_KOL).order('datum').order('id').range(fran, fran + 999);
    if (error) return tabellSaknas(error) ? { typ: 'saknas' } : { typ: 'fel', text: 'Kunde inte läsa markägarnas krav.' };
    ut.push(...((data ?? []) as Tidskrav[]));
    if (!data || data.length < 1000) break;
  }
  return { typ: 'ok', krav: ut };
}

export type Skrivsvar = { ok: true; krav: Tidskrav } | { ok: false; text: string };

const skrivFel = (e: Fel): string =>
  tabellSaknas(e) ? 'Markägarnas krav är inte aktiverade än.'
    : e?.code === '42501' ? 'Bara admin kan lägga in markägarens krav.'
      : 'Kunde inte spara. Kolla nätet och försök igen.';

async function enRad(fraga: PromiseLike<{ data: unknown; error: Fel }>): Promise<Skrivsvar> {
  const { data, error } = await fraga;
  if (error) return { ok: false, text: skrivFel(error) };
  const rad = Array.isArray(data) ? data[0] : data;
  if (!rad) return { ok: false, text: 'Kunde inte spara. Försök igen.' }; // RLS kan ge noll rader utan fel
  return { ok: true, krav: rad as Tidskrav };
}

/** Lägg in ett nytt krav (raden ur `tillRad`). */
export const skapaTidskrav = (sb: Klient, rad: Record<string, unknown>) =>
  enRad(sb.from(TIDSKRAV_TABELL).insert(rad).select(TIDSKRAV_KOL));

/** Bocka av (klar = true) eller öppna igen. */
export const bockaTidskrav = (sb: Klient, id: string, klar: boolean) =>
  enRad(sb.from(TIDSKRAV_TABELL).update({ klar_at: klar ? new Date().toISOString() : null }).eq('id', id).select(TIDSKRAV_KOL));

/** Koppla ett krav till trakten när den finns. */
export const kopplaTidskrav = (sb: Klient, id: string, objektId: string) =>
  enRad(sb.from(TIDSKRAV_TABELL).update({ objekt_id: objektId }).eq('id', id).select(TIDSKRAV_KOL));

/** Ta bort ett krav som var fel inmatat. */
export async function taBortTidskrav(sb: Klient, id: string): Promise<{ ok: true } | { ok: false; text: string }> {
  const { data, error } = await sb.from(TIDSKRAV_TABELL).delete().eq('id', id).select('id');
  if (error) return { ok: false, text: skrivFel(error) };
  if (!data || !data.length) return { ok: false, text: 'Kunde inte ta bort. Försök igen.' };
  return { ok: true };
}

/** Ändra vad, när och anteckningen på ett krav (listan "Lovat markägarna"). Samma CHECK som när det lades in gäller. */
export const andraTidskrav = (sb: Klient, id: string, patch: { vad: string; nar_typ: string; datum: string; anteckning: string | null }) =>
  enRad(sb.from(TIDSKRAV_TABELL).update(patch).eq('id', id).select(TIDSKRAV_KOL));
