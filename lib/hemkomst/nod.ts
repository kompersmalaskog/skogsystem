// "Om något händer" på klockan: larmplatserna närmast där föraren är. Ren, testad i nod.test.ts.
// Klockan sparar svaret, så skärmen fungerar utan täckning (den visar när den senast hämtades).
import { fagelvagKm } from './regler';

export type KlockLarmplats = { namn: string; avlagg: string | null; lat: number; lng: number; avstand_m: number | null };

/** Står man längre bort än så här från alla larmplatser är man inte på någon trakt (samma gräns som lib/larmpunkter PA_TRAKTEN_M). */
export const PA_TRAKTEN_KM = 5;
/** Klockan visar högst så här många: den närmaste stort, resten som reserv. */
export const MAX_PLATSER = 3;

/**
 * De närmaste larmplatserna, närmast först. Utan position: inga (klockan gissar aldrig en larmplats — då står 112 ensamt).
 */
export function narmasteLarmplatser(
  alla: readonly { namn: string; lat: number; lng: number; beskrivning: string | null }[],
  ref: { lat: number; lng: number } | null,
): KlockLarmplats[] {
  if (!ref) return [];
  return alla
    .map((p) => ({ p, km: fagelvagKm(ref.lat, ref.lng, p.lat, p.lng) }))
    .filter((x) => x.km <= PA_TRAKTEN_KM)
    .sort((a, b) => a.km - b.km)
    .slice(0, MAX_PLATSER)
    .map(({ p, km }) => ({
      namn: p.namn,
      avlagg: p.beskrivning?.split('\n')[0] ?? null,
      lat: p.lat,
      lng: p.lng,
      avstand_m: Math.round(km * 1000),
    }));
}
