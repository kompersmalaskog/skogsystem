// HUGGAREN I MASKINEN (Martin 2026-12-18/21): under Farligt jobb eller Motorsåg skickar huggarens klocka sin position var 15:e
// sekund. Alla maskiner i trakten ser huggaren i körvyn, och huggarens klocka ser maskinerna. Närmare än 70 m = röd ram och
// "Huggare 45 m" i maskinen, "Maskinen 45 m" på klockan. Beslut Martin 2026-12-21: 70 m, och ALLA maskiner i trakten.
//
// "I trakten" = inom HUGGARE_SYNS_M (1 km). Det räcker för en trakt och tar också med en granne som kör över gränsen.
// Ärligt: en position som inte kommit på en stund visas som "hörs inte · senast 10:38" — aldrig som om huggaren stod still där.
// Ren logik, testad i huggare.test.ts. Rutterna: /api/hemkomst/plats (klockan) och /api/hemkomst/huggare (körvyn).
import { avstandKm } from './trakter';

export const HUGGARE_NARA_M = 70;
export const HUGGARE_SYNS_M = 1000;
/** Klockan skickar var 15:e sekund. Inget på 2 minuter = huggaren hörs inte (täckning, batteri, klockan av). */
export const HUGGARE_FARSK_SEK = 120;
/** Efter så här lång tystnad visas huggaren inte alls längre (passet kan ha slutat utan att klockan hörts). */
export const HUGGARE_GLOM_SEK = 30 * 60;
/** Maskinens position (hyttspåret sparas var 20:e sekund) räknas bara om den är färsk. */
export const MASKIN_FARSK_SEK = 120;
/** Orsakerna som betyder att någon går till fots med motorsåg eller i ett farligt moment. */
export const HUGGARE_ORSAKER = ['riskjobb', 'motorsag'] as const;

export type Pos = { lat: number; lng: number };

export type HuggareRad = { lat: number | null; lng: number | null; senaste_pos_tid: string | null; kontroll_orsak: string | null };
export type Huggare = { lat: number; lng: number; avstand_m: number; alder_s: number; hors: boolean; senast: string };

export type MaskinSignal = { maskin_id: string; namn: string; lat: number; lng: number; tid: string };
export type MaskinNara = { maskin_id: string; namn: string; avstand_m: number };

const meter = (a: Pos, b: Pos) => Math.round(avstandKm(a, b) * 1000);

/** Huggarna som maskinen ska se: Farligt jobb/Motorsåg, position inte äldre än 30 min, inom 1 km. Närmast först. */
export function huggareForMaskin(maskin: Pos, rader: HuggareRad[], nu: number): Huggare[] {
  const ut: Huggare[] = [];
  for (const r of rader) {
    if (!r.kontroll_orsak || !(HUGGARE_ORSAKER as readonly string[]).includes(r.kontroll_orsak)) continue;
    if (r.lat == null || r.lng == null || !r.senaste_pos_tid) continue;
    const t = Date.parse(r.senaste_pos_tid);
    if (!Number.isFinite(t)) continue;
    const alder = Math.max(0, Math.round((nu - t) / 1000));
    if (alder > HUGGARE_GLOM_SEK) continue;
    const avstand = meter(maskin, { lat: r.lat, lng: r.lng });
    if (avstand > HUGGARE_SYNS_M) continue;
    ut.push({ lat: r.lat, lng: r.lng, avstand_m: avstand, alder_s: alder, hors: alder <= HUGGARE_FARSK_SEK, senast: r.senaste_pos_tid });
  }
  return ut.sort((a, b) => a.avstand_m - b.avstand_m);
}

/** Den huggare som ska varnas för: närmast av dem som HÖRS och är inom 70 m. En som inte hörs varnar aldrig (vi vet inte var hen är). */
export function huggareNara(lista: Huggare[]): Huggare | null {
  return lista.find((h) => h.hors && h.avstand_m <= HUGGARE_NARA_M) ?? null;
}

/** En huggare som inte hörts på 2 min och senast var inom så här många meter: körvyn säger "hörs inte" (grå), aldrig rött. */
export const HUGGARE_TYST_VISA_M = 200;

/** Den närmaste huggaren som inte hörs men senast var nära. Visas bara när ingen som hörs är inom 70 m (den går före). */
export function huggareTyst(lista: Huggare[]): Huggare | null {
  if (huggareNara(lista)) return null;
  return lista.find((h) => !h.hors && h.avstand_m <= HUGGARE_TYST_VISA_M) ?? null;
}

/** Maskinerna huggarens klocka ska se: färsk position (2 min), inom 1 km. Närmast först. */
export function maskinerForHuggare(huggare: Pos, signaler: MaskinSignal[], nu: number): MaskinNara[] {
  return signaler
    .filter((s) => { const t = Date.parse(s.tid); return Number.isFinite(t) && nu - t <= MASKIN_FARSK_SEK * 1000; })
    .map((s) => ({ maskin_id: s.maskin_id, namn: s.namn, avstand_m: meter(huggare, s) }))
    .filter((m) => m.avstand_m <= HUGGARE_SYNS_M)
    .sort((a, b) => a.avstand_m - b.avstand_m);
}

/** Texten i körvyn: "Huggare 45 m". Avståndet avrundas till 5 m — GPS:en är inte noggrannare än så. */
export function huggareText(avstandM: number): string {
  return `Huggare ${Math.max(5, Math.round(avstandM / 5) * 5)} m`;
}
