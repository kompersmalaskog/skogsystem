// SYMBOLER OCH KOMMENTARER FÖRSVINNER ALDRIG OCH DUBBLERAS ALDRIG (Martin 2026-12-05) — ren logik.
//
//  1. Dubbeltryck: samma symboltyp på samma punkt inom 3 s är EN symbol (`finnDubblett`). Santhe: sex högstubbar låg dubbelt eller tredubbelt på exakt samma punkt,
//     satta med sekunders mellanrum från H8 — tryck som registrerades flera gånger när appen frös. Markeringens id är `Date.now()` när den sattes, så "när" läses ur id:t.
//  2. Föräldralösa kommentarer: en kommentar på `marker:<id>` / `omrade:<id>` vars markering inte finns längre (`foraldralosaKommentarer`). Visas som listan
//     "Kommentarer utan symbol" med vad raderingsloggen vet om symbolen (typ, var, vem, när, från vilken vy).
//  3. Raderingens sammanhang (vem/vilken vy) — `raderingsVy`.

import { SYMBOL_NAMN } from './larm/grupper';
import type { KommentarVy } from './kartkommentar';
import { tidText } from './kartkommentar';

/** Två tryck på samma symboltyp inom så här lång tid ... */
export const DUBBEL_MS = 3000;
/** ... och så här nära varandra (meter) är samma tryck. */
export const DUBBEL_M = 2;

export interface LatLon { lat: number; lon: number }

/** Meter mellan två punkter (små avstånd: platt jord räcker). */
export function avstandM(a: LatLon, b: LatLon): number {
  const dLat = (a.lat - b.lat) * 111_320;
  const dLon = (a.lon - b.lon) * 111_320 * Math.cos(((a.lat + b.lat) / 2) * Math.PI / 180);
  return Math.hypot(dLat, dLon);
}

export interface MarkorUtanPlats { id: unknown; type?: string | null; isMarker?: boolean }

/**
 * Finns redan en symbol av samma typ på samma punkt som sattes för mindre än `DUBBEL_MS` sedan? Markeringens id är tidpunkten den sattes (Date.now());
 * en markering med ett id som inte är en rimlig tid (äldre, importerad) räknas aldrig som dubblett. `tillLatLon` översätter markeringens x/y till en punkt.
 */
export function finnDubblett<M extends MarkorUtanPlats>(markers: readonly M[], ny: { typ: string; lat: number; lon: number }, nuMs: number, tillLatLon: (m: M) => LatLon | null): M | null {
  for (const m of markers) {
    if (!m || m.type !== ny.typ) continue;
    const t = Number(m.id);
    if (!Number.isFinite(t) || t < 1e12) continue;   // inte en tidpunkt
    if (Math.abs(nuMs - t) > DUBBEL_MS) continue;
    const p = tillLatLon(m);
    if (!p) continue;
    if (avstandM(p, { lat: ny.lat, lon: ny.lon }) <= DUBBEL_M) return m;
  }
  return null;
}

// ── Föräldralösa kommentarer ────────────────────────────────────────────────────────────────────────────────

export interface ForaldralosKommentar {
  /** `marker:<id>` eller `omrade:<id>`. */
  nyckel: string;
  /** Markeringens id (utan prefix). */
  markerId: string;
  kommentarer: KommentarVy[];
}

const EGEN_NYCKEL = /^(marker|omrade):(.+)$/;

/**
 * Kommentarerna vars markering inte finns i `markerIds`, grupperade per nyckel (äldsta kommentaren först). Vidas nycklar (hansyn:, linje:, traktdel: …) har ingen egen
 * markering och är aldrig föräldralösa. Anropas bara när markeringarna är lästa — annars är allt "föräldralöst" medan de laddas.
 */
export function foraldralosaKommentarer(rader: readonly KommentarVy[], markerIds: ReadonlySet<string>): ForaldralosKommentar[] {
  const perNyckel = new Map<string, KommentarVy[]>();
  for (const r of rader) {
    const m = EGEN_NYCKEL.exec(r.yta_nyckel);
    if (!m) continue;
    if (markerIds.has(m[2])) continue;
    const lista = perNyckel.get(r.yta_nyckel) ?? [];
    lista.push(r);
    perNyckel.set(r.yta_nyckel, lista);
  }
  return [...perNyckel.entries()].map(([nyckel, kommentarer]) => ({
    nyckel,
    markerId: EGEN_NYCKEL.exec(nyckel)![2],
    kommentarer: [...kommentarer].sort((a, b) => a.skapad_at.localeCompare(b.skapad_at)),
  })).sort((a, b) => (a.kommentarer[0]?.skapad_at ?? '').localeCompare(b.kommentarer[0]?.skapad_at ?? ''));
}

/** Raden ur raderingsloggen (markering_delete_logg) som servern lämnar ut för en föräldralös kommentar. */
export interface RaderingsLogg {
  marker_id: string;
  typ: string;
  /** Markeringens data som den såg ut när den raderades (kan läggas tillbaka som den var). */
  data: Record<string, any> | null;
  raderad_at: string;
  raderad_av_namn: string | null;
  raderad_maskin: string | null;
  raderad_vy: string | null;
}

/** Vilken vy raderingen gjordes i, på svenska ("körvyn", "planeringen"). */
export const VY_NAMN: Readonly<Record<string, string>> = {
  planering: 'planeringen', korvy: 'körvyn', 'maskin-skordare': 'skördarens maskinläge', 'maskin-skotare': 'skotarens maskinläge', test: 'testläget',
};

export interface RaderingsKontext { vy: string; maskin: string | null }

/** Vyn en radering görs från. Testläget först (där raderar admin som en maskin), sedan maskinläget, körvyn, annars planeringen. */
export function raderingsVy(i: { testlage: boolean; maskinlage: boolean; korvyActive: boolean; skotarKorvy: boolean }): string {
  if (i.testlage) return 'test';
  if (i.maskinlage) return i.skotarKorvy ? 'maskin-skotare' : 'maskin-skordare';
  if (i.korvyActive) return 'korvy';
  return 'planering';
}

/** "Högstubbe", "Linje", "Område" — vad den raderade markeringen var. */
export function raderadTypNamn(logg: Pick<RaderingsLogg, 'typ' | 'data'> | null | undefined): string {
  if (!logg) return 'Symbol';
  const d = logg.data ?? {};
  if (logg.typ === 'symbol' && typeof d.type === 'string') return (SYMBOL_NAMN as Record<string, string>)[d.type] ?? 'Symbol';
  if (logg.typ === 'linje') return d.lineType === 'boundary' ? 'Område' : 'Linje';
  if (logg.typ === 'zon') return 'Yta';
  if (logg.typ === 'pil') return 'Pil';
  return 'Symbol';
}

/** "Raderad i går 19:48 av Martin · från körvyn · H8E -26". Okänd vem/vy (äldre rader) utelämnas, aldrig gissas. */
export function raderadText(logg: RaderingsLogg | null | undefined, nu: Date = new Date()): string {
  if (!logg) return 'Raderingen finns inte i loggen';
  const delar = [`Raderad ${tidText(logg.raderad_at, nu)}${logg.raderad_av_namn ? ` av ${logg.raderad_av_namn}` : ''}`];
  if (logg.raderad_vy) delar.push(`från ${VY_NAMN[logg.raderad_vy] ?? logg.raderad_vy}`);
  if (logg.raderad_maskin) delar.push(logg.raderad_maskin);
  return delar.join(' · ');
}

/**
 * Återställer en raderad markering ur loggen: samma id, samma plats, samma data. Null när loggen inte har datan (då går den inte att lägga tillbaka).
 * `id` ska vara markeringens ursprungliga id (talet om det var ett tal) så att kommentarens nyckel `marker:<id>` hittar sin markering igen.
 */
export function markeringUrLogg(logg: Pick<RaderingsLogg, 'marker_id' | 'data'> | null | undefined): Record<string, any> | null {
  if (!logg?.data || typeof logg.data !== 'object') return null;
  const d = logg.data as Record<string, any>;
  const id = /^\d+$/.test(logg.marker_id) ? Number(logg.marker_id) : logg.marker_id;
  const { andradTs: _bort, ...resten } = d;
  return { ...resten, id };
}
