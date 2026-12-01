// PLANERARENS KOMMENTARER PÅ EGENKONTROLLENS KARTA (2026-12-01, Martin: "allt ska vara med från vida och våra egna och
// kommentaren också allt hur ska vi annars kunna kolla så det stämmer").
//
// Rundvyn ritade planens markeringar men inte ett tecken på att någon skrivit något på dem — besiktaren kunde alltså inte se
// VAD planeraren bad om på just den hänsynen han står vid. Samma tecken som i planeringsvyn och körvyn (lib/kommentarTecken):
// en liten pratbubbla i symbolens övre högra hörn, en kamera när den har foto, ORANGE bubbla när någon kommentar har en
// Viktigt-rad; linjer och ytor får bubblan mitt på linjen respektive över ytans namn, med en osynlig 44 px träffyta.
//
// TEXTEN SKRIVS ALDRIG PÅ KARTAN (regeln: bara ytnamn och avläggsnummer som fast text) — bubblan säger "tryck här".
//
// TVÅ HÖRNLAGER, ett per källa: rundvyn ritar sina symboler ur kontexten (`ek-kontext`) OCH ur kontrollpunkterna
// (`ek-punkter`), eftersom en markering som ÄR en kontrollpunkt dras bort ur kontexten (kontextUtanKontrollpunkter). Uppmätt i
// prod 2026-12-01: 87 av 102 kommentarer ligger på `marker:`-nycklar och 50 av dem på SYMBOLER — ett lager på bara en av
// källorna hade därför tappat hälften.
import {
  TECKEN_SLAG, kommentarTecken, teckenFriLager, teckenHornLager, teckenTraffLager,
  type TeckenKalla, type TeckenSlag,
} from './kommentarTecken';
import { IKON_STORLEK, zoomKurva } from './kartstil';
import { KONTEXT_KALLA, KONTROLL_KALLA, type Feature } from './egenkontrollkarta';
import { LINJE_NAMN, SYMBOL_NAMN, YTA } from './larm/grupper';
import { VIDA_ETIKETT } from './ytaStil';
import { rensaViktigt } from './kartkommentar';

/** Den fristående bubblans källa (linjer, ytor, traktdelar, Vidas objekt). Egen källa — planeringsvyns heter `kommentar-fri-source`. */
export const KOMMENTAR_KALLA = 'ek-kommentar';
export const KOMMENTAR_HORN_KONTEXT = 'ek-k-kommentar';
export const KOMMENTAR_HORN_KONTROLL = 'ek-p-kommentar';
export const KOMMENTAR_FRI_LAGER = 'ek-kommentar-fri';
export const KOMMENTAR_TRAFF_LAGER = 'ek-kommentar-traff';
export const KOMMENTAR_TRAFF_OVAN_LAGER = 'ek-kommentar-traff-ovan';
/** Träffytorna, i klickordningen: en bubbla går FÖRE det den ligger på (den står ofta utanför ytan, 22 px över namnet). */
export const KOMMENTAR_TRAFF_LAGERLISTA: readonly string[] = [KOMMENTAR_TRAFF_LAGER, KOMMENTAR_TRAFF_OVAN_LAGER];

/**
 * Kommentarens nyckel för en markering. EN funktion för hörnbubblan, den fristående bubblan och uppslaget när man trycker —
 * annars kan tecknet stå på en nyckel som kortet inte läser. Samma regel som planeringsvyn: ett eget område och en egen
 * traktgräns (`boundary`) bär sin kommentar under `omrade:<id>`, allt annat under `marker:<id>`.
 */
export function kommentarNyckel(data: unknown, markerId: string | number | null | undefined): string | null {
  if (markerId == null || String(markerId) === '') return null;
  const d = (data ?? {}) as Record<string, unknown>;
  return `${d.lineType === 'boundary' ? 'omrade' : 'marker'}:${markerId}`;
}

/** Tecknet för en nyckel: bubbla när någon skrivit (kartkommentar eller markeringens gamla `comment`), kamera för foto, orange för Viktigt. */
export function teckenForNyckel(
  nyckel: string | null,
  i: { nycklar: ReadonlySet<string>; viktigt?: ReadonlySet<string>; harText?: boolean; harFoto?: boolean },
): TeckenSlag | null {
  if (!nyckel) return null;
  return kommentarTecken(!!i.harText || i.nycklar.has(nyckel), !!i.harFoto, !!i.viktigt?.has(nyckel));
}

/** Markeringens gamla kommentarfält (`comment` i planering_markeringar) — en äldre kommentar utan författare räknas också. */
export const harGammalText = (data: unknown): boolean =>
  !!String(((data ?? {}) as Record<string, unknown>).comment ?? '').trim();

/** Har markeringen ett foto? (`photoPath` i planering_markeringar; rundvyn laddar inga väntande foton.) */
export const harFoto = (data: unknown): boolean =>
  !!String(((data ?? {}) as Record<string, unknown>).photoPath ?? '').trim();

/**
 * Linjer och ytor som ska få en fristående bubbla, byggda ur de FÄRDIGA featurerna (kontextFeature / kontrollFeatures) —
 * koordinaterna är då redan i lng/lat med sidans beslutade origo, och ingen ny omräkning kan glida mot det som ritas.
 * Symboler hör inte hit: de får bubblan i sitt hörn.
 */
export function teckenEgna(
  poster: ReadonlyArray<{ nyckel: string | null; feature: Feature | null; harText?: boolean; harFoto?: boolean }>,
): TeckenKalla['egna'] {
  const ut: Array<{ id: string; nyckel: string; slag: 'linje' | 'yta'; coords: [number, number][]; harText: boolean; harFoto: boolean }> = [];
  for (const p of poster) {
    if (!p.nyckel || !p.feature) continue;
    const kind = p.feature.properties?.kind;
    if (kind !== 'linje' && kind !== 'zon') continue;
    const g = p.feature.geometry;
    const coords: [number, number][] = kind === 'zon' ? (g?.coordinates?.[0] ?? []) : (g?.coordinates ?? []);
    if (coords.length < 2) continue;
    ut.push({ id: p.nyckel, nyckel: p.nyckel, slag: kind === 'zon' ? 'yta' : 'linje', coords, harText: !!p.harText, harFoto: !!p.harFoto });
  }
  return ut;
}

/** Hörnbubblan: ett lager per symbolkälla, i symbolens egen storlek (samma `IKON_STORLEK` som symbolLager). */
export function kommentarHornLager(): any[] {
  const storlek = zoomKurva(IKON_STORLEK, 1);
  return [
    teckenHornLager(storlek, KONTEXT_KALLA, KOMMENTAR_HORN_KONTEXT),
    teckenHornLager(storlek, KONTROLL_KALLA, KOMMENTAR_HORN_KONTROLL),
  ];
}

/** Den fristående bubblan + dess träffytor. */
export function kommentarFriLager(): any[] {
  return [teckenFriLager(KOMMENTAR_KALLA, KOMMENTAR_FRI_LAGER), ...teckenTraffLager(KOMMENTAR_KALLA, KOMMENTAR_TRAFF_LAGERLISTA)];
}

export function kommentarLagerIdn(): string[] {
  return [KOMMENTAR_HORN_KONTEXT, KOMMENTAR_HORN_KONTROLL, KOMMENTAR_FRI_LAGER, ...KOMMENTAR_TRAFF_LAGERLISTA];
}

/** Bildnamnen rundvyn måste ha registrerade (lib/kommentarTecken `laggTillTeckenBilder` gör det) — listan finns för testet. */
export const KOMMENTAR_BILDER: readonly string[] = TECKEN_SLAG.flatMap((s) => [`kommentar-${s}`, `kommentar-fri-${s}`]);

// ── Kortet: vad bubblan sitter på och vad som står där ────────────────────────────────────────────────────────────────
// Besiktaren trycker på bubblan och ska KUNNA LÄSA texten — "hur ska vi annars kunna kolla så det stämmer" (Martin
// 2026-12-01). Modellen är ren: rubriken (vad kommentaren sitter på), raderna i tidsordning, markeringens äldre
// kommentarfält och ett eventuellt foto. Rundvyn ritar bara; ingenting räknas i komponenten.

/** En rad i kortet. `aldre` = markeringens gamla `comment`-fält, som saknar både författare och tid. */
export interface KortRad {
  id: string;
  text: string;
  viktigt: string | null;
  /** "Martin · i går 16:20", eller null för en äldre kommentar utan författare. */
  forfattare: string | null;
  aldre: boolean;
}

export interface KommentarKortVy {
  nyckel: string;
  /** Vad kommentaren sitter på, i ord: "Evighetsträd", "Hänsyn 3", "Traktdel", "Basväg". */
  rubrik: string;
  rader: KortRad[];
  /** Markeringens foto (Storage-sökväg) — visas i kortet, inte på kartan. */
  photoPath: string | null;
}

/** Vad en nyckel sitter på, i ord. Vidas nycklar bär sitt eget namn; en markering slås upp i samma tre tabeller som `markeringNamn`. */
export function kommentarRubrik(nyckel: string, data: unknown): string {
  if (nyckel.startsWith('hansyn:')) return `${VIDA_ETIKETT.hansynsyta} ${nyckel.slice('hansyn:'.length)}`;
  if (nyckel.startsWith('traktdel:')) return 'Traktdel';
  if (nyckel.startsWith('linje:')) return 'Linje från Vida';
  if (nyckel.startsWith('punkt:')) return 'Avlägg från Vida';
  if (nyckel.startsWith('omrade:')) return 'Eget område';
  const d = (data ?? {}) as Record<string, unknown>;
  const slag = (tabell: Readonly<Record<string, string>>, v: unknown): string | null =>
    typeof v === 'string' && v !== '' ? (tabell[v] ?? null) : null;
  // SAMMA tre tabeller som `markeringNamn` (Översikten, prickarna) — ytans NAMN, inte kartans etikett ("Blött", inte "RISA").
  return (
    slag(SYMBOL_NAMN, d.type)
    ?? slag(YTA_NAMN, d.zoneType)
    ?? slag(LINJE_NAMN, d.lineType)
    ?? (typeof d.lineType === 'string' && d.lineType !== '' ? OVRIGA_LINJER[d.lineType] ?? 'Linje' : null)
    ?? 'Markering'
  );
}

const YTA_NAMN: Readonly<Record<string, string>> = Object.fromEntries(Object.entries(YTA).map(([k, v]) => [k, v.namn]));

/** Linjetyper utan eget namn i `LINJE_NAMN` (de ritas av planeringsvyn men har sitt namn i menyn). */
const OVRIGA_LINJER: Readonly<Record<string, string>> = {
  mainRoad: 'Basväg', sideRoadRed: 'Stickväg', sideRoadYellow: 'Stickväg', sideRoadBlue: 'Stickväg',
  boundary: 'Traktgräns', ditch: 'Dike', nature: 'Naturvård', trail: 'Stig',
};

/**
 * Kortet för en nyckel. `kommentarer` är ALLA objektets rader (de filtreras här), `markering` är den markering nyckeln
 * pekar på när den är vår egen — null för Vidas objekt. Ger null när det inte finns något att läsa: ett tomt kort är värre
 * än inget kort.
 */
export function kommentarKortVy(i: {
  nyckel: string;
  kommentarer: readonly { id: string; yta_nyckel: string; text: string; viktigt?: string | null; namn?: string | null; skapad_at: string | null; aldre?: boolean }[];
  markering?: { data: unknown } | null;
  /** Formaterar "Namn · i går 16:20" (lib/kartkommentar `forfattarText`) — skickas in så modellen är ren. */
  forfattare: (namn: string | null | undefined, iso: string | null | undefined) => string;
}): KommentarKortVy | null {
  const data = i.markering?.data ?? null;
  const rader: KortRad[] = i.kommentarer
    .filter((r) => r.yta_nyckel === i.nyckel)
    .map((r) => ({
      id: r.id,
      text: String(r.text ?? ''),
      viktigt: rensaViktigt(r.viktigt),
      forfattare: r.aldre ? null : i.forfattare(r.namn, r.skapad_at),
      aldre: !!r.aldre,
    }))
    .filter((r) => !!r.text.trim() || !!r.viktigt);
  // Markeringens gamla kommentarfält: ingen författare, ingen tid — visas som "Äldre kommentar", sist.
  const gammal = String(((data ?? {}) as Record<string, unknown>).comment ?? '').trim();
  if (gammal) rader.push({ id: `aldre:${i.nyckel}`, text: gammal, viktigt: null, forfattare: null, aldre: true });
  const photoPath = String(((data ?? {}) as Record<string, unknown>).photoPath ?? '').trim() || null;
  if (rader.length === 0 && !photoPath) return null;
  return { nyckel: i.nyckel, rubrik: kommentarRubrik(i.nyckel, data), rader, photoPath };
}
