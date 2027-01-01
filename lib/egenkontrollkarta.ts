// Egenkontrollens karta: fran punkter och kontextmarkeringar till features.
//
// RENA FUNKTIONER, ingen DOM och ingen MapLibre - sa att allt har gar att
// testa i vitest. RundKarta.tsx limmar bara ihop resultatet med kartan.
//
// KONTROLLPUNKTERNA lases ur geometri_snapshot + punkt_typ, aldrig ur
// planering_markeringar. Snapshotten ar dokumentets sanning och overlever att
// markeringen raderas.
//
// KONTEXTLAGRET lases ur planering_markeringar och ar orientering, inte
// innehall: nedtonat och aldrig tryckbart.

import { pathTillGeoJson, svgTillGeoJson, type Origo } from './kartkoordinater';
import {
  IKON_STORLEK, LINJE_KANT_BREDD, LINJE_STIL, PIL_STIL,
  ikonRadie, linjeLager, nummerLager, pilLager, statusLinjeLager, statusRingLager,
  symbolLager, zonFyllLager, zonKantLager, zonSnedstreckLager, zoomKurva,
} from './kartstil';
import { markerIconDefs } from './marker-icons';
import { arBasvagFarg } from './basvag';
import { backvagFeature, VAG_LINJETYPER } from './backvag';
import { type SparRoll } from './sparStil';
import { korsparKallor, korsparLager, korsparLagerId } from './korsparLager';
import { backvagStreckLager } from './kartstil';
import { ZONE_COLORS } from './zone-colors';
import { avstandM, provytaStatus, type ProvytaStatus } from './provytor';
import { provytaBildNamn } from './provytaIkon';
import { observationBildNamn } from './observationIkon';
import { arObservationTon, arObservationTyp, giltigPosition } from './egenkontrollObservation';

export type Kind = 'symbol' | 'linje' | 'zon' | 'pil';

export type Klass = {
  kind: 'symbol' | 'linje' | 'zon';
  /** Symbol-, linje- eller zontyp: det som valjer utseende. */
  typ: string;
  /** Finns typen i stilen? Annars ritas en neutral fallback i stallet for att forsvinna. */
  kand: boolean;
};

type Koord = [number, number];
type SvgPunkt = { x?: number | null; y?: number | null };

const SYMBOL_IDN = new Set(markerIconDefs.map((d) => d.id));
const LINJE_IDN = new Set(LINJE_STIL.map((l) => l.id));
const ZON_IDN = new Set(Object.keys(ZONE_COLORS));
const PIL_IDN = new Set(PIL_STIL.map((p) => p.id));

function ar(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null;
}

function giltigPath(path: unknown): SvgPunkt[] {
  if (!Array.isArray(path)) return [];
  return path.filter((p): p is SvgPunkt => ar(p) && typeof p.x === 'number' && typeof p.y === 'number');
}

/**
 * Vilken sorts utseende en kontrollpunkt ska ha.
 *
 * TYPEN RACKER INTE, FORMEN MASTE MED. `wet` finns bade som symbol ("Blot
 * flack", x/y) och som zon ("Blot zon", path) - verifierat pa Ulfsnas. Formen
 * avgor: x/y ar en symbol, path ar en linje eller zon.
 *
 * Mellan linje och zon avgor typen. Linjetyperna och zontyperna har inga
 * gemensamma id (testas), sa det ar entydigt.
 *
 * null = ingen plats alls (kalla='fast', eller geometri saknas). Okand typ
 * ger en neutral fallback med kand=false, aldrig en tyst forsvunnen punkt.
 */
export function klassaPunkt(punktTyp: string | null | undefined, geometri: unknown): Klass | null {
  if (!ar(geometri)) return null;
  const typ = typeof punktTyp === 'string' ? punktTyp : '';

  if (Array.isArray(geometri.path)) {
    if (giltigPath(geometri.path).length < 2) return null;
    if (LINJE_IDN.has(typ)) return { kind: 'linje', typ, kand: true };
    if (ZON_IDN.has(typ)) return { kind: 'zon', typ, kand: true };
    return { kind: 'linje', typ, kand: false };
  }
  if (typeof geometri.x === 'number' && typeof geometri.y === 'number') {
    return { kind: 'symbol', typ, kand: SYMBOL_IDN.has(typ) };
  }
  return null;
}

/**
 * Basvagens nummer ur rubriken ("Basvag 4" -> 4). KASTAR ALDRIG: matchar den
 * inte blir det en linje utan siffra, aldrig en krasch.
 *
 * Numret finns inte som falt i snapshotten, bara inbakat i rubriken. Pa
 * Ulfsnas stammer det: Basvag 1-4 ar markorernas nummer 1-4. Rubrikens nummer
 * ar planeringens bara nar markoren hade ett - annars ar det ett lopnummer
 * fran egenkontrollen. Det ar OKEJ, och det ar det ratta: siffran pa kartan
 * ska vara samma som rubriken pa kortet man trycker pa.
 */
export function basvagsNummer(rubrik: unknown): number | null {
  if (typeof rubrik !== 'string') return null;
  const m = /^\s*Basväg\s+(\d{1,3})(?=\s*(?:,|$))/i.exec(rubrik.normalize('NFC'));
  if (!m) return null;
  const n = Number.parseInt(m[1], 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Punkten halvvags langs linjen, raknat pa LANGD - inte pa antal brytpunkter. */
export function mittpunktPaLinje(koord: Koord[]): Koord | null {
  if (koord.length < 2) return null;
  const langder: number[] = [];
  let total = 0;
  for (let i = 1; i < koord.length; i++) {
    const l = avstandM(
      { lat: koord[i - 1][1], lng: koord[i - 1][0] },
      { lat: koord[i][1], lng: koord[i][0] },
    );
    langder.push(l);
    total += l;
  }
  if (!(total > 0)) return koord[0];
  let kvar = total / 2;
  for (let i = 0; i < langder.length; i++) {
    if (kvar <= langder[i] || i === langder.length - 1) {
      const t = langder[i] > 0 ? Math.min(1, kvar / langder[i]) : 0;
      return [
        koord[i][0] + (koord[i + 1][0] - koord[i][0]) * t,
        koord[i][1] + (koord[i + 1][1] - koord[i][1]) * t,
      ];
    }
    kvar -= langder[i];
  }
  return koord[0];
}

/** Alla koordinater i en geometri, platt - for fitBounds. */
export function geometriKoordinater(g: { type: string; coordinates: any } | null | undefined): Koord[] {
  if (!g) return [];
  if (g.type === 'Point') return [g.coordinates as Koord];
  if (g.type === 'LineString') return g.coordinates as Koord[];
  if (g.type === 'Polygon') return (g.coordinates as Koord[][]).flat();
  return [];
}

/** Zoner ar ytor: stang ringen. Mindre an tre punkter ar ingen yta - da en linje. */
function zonGeometri(koord: Koord[]) {
  if (koord.length < 3) return { type: 'LineString', coordinates: koord };
  const f = koord[0], s = koord[koord.length - 1];
  const stangd = f[0] === s[0] && f[1] === s[1] ? koord : [...koord, f];
  return { type: 'Polygon', coordinates: [stangd] };
}

export type KartPunkt = {
  id: string;
  punkt_typ: string | null;
  rubrik: string | null;
  status: string | null;
  geometri_snapshot: unknown;
};

export type Feature = { type: 'Feature'; properties: Record<string, unknown>; geometry: any };

/**
 * En kontrollpunkt -> en feature, och for en numrerad basvag ocksa en
 * nummerfeature mitt pa vagen.
 */
export function kontrollFeatures(
  p: KartPunkt,
  origo: Origo,
): { feature: Feature | null; nummer: Feature | null } {
  const klass = klassaPunkt(p.punkt_typ, p.geometri_snapshot);
  if (!klass) return { feature: null, nummer: null };
  const g = p.geometri_snapshot as { x?: number; y?: number; path?: SvgPunkt[] };
  const props: Record<string, unknown> = {
    id: p.id, kind: klass.kind, typ: klass.typ, status: p.status ?? 'obesvarad',
  };
  const farg = (g as { farg?: unknown }).farg;
  if (klass.kind === 'linje' && klass.typ === 'mainRoad' && arBasvagFarg(farg)) props.farg = farg;   // basvägens färg (röd/gul/blå)

  if (klass.kind === 'symbol') {
    props.ikon = klass.kand ? klass.typ : 'default';
    return {
      feature: {
        type: 'Feature', properties: props,
        geometry: { type: 'Point', coordinates: svgTillGeoJson(g.x as number, g.y as number, origo) },
      },
      nummer: null,
    };
  }

  const koord = pathTillGeoJson(giltigPath(g.path), origo) as Koord[];
  if (koord.length < 2) return { feature: null, nummer: null };
  const feature: Feature = {
    type: 'Feature', properties: props,
    geometry: klass.kind === 'zon' ? zonGeometri(koord) : { type: 'LineString', coordinates: koord },
  };

  let nummer: Feature | null = null;
  if (klass.kind === 'linje' && klass.typ === 'mainRoad') {
    const nr = basvagsNummer(p.rubrik);
    const mitt = nr !== null ? mittpunktPaLinje(koord) : null;
    if (nr !== null && mitt) {
      nummer = { type: 'Feature', properties: { id: p.id, nr }, geometry: { type: 'Point', coordinates: mitt } };
    }
  }
  return { feature, nummer };
}

/** Pilens riktning. angle vinner over rotation - aven nar angle ar 0 (nya pilar har angle:0). */
export function pilVinkel(d: Record<string, unknown>): number {
  const v = d.angle ?? d.rotation ?? 0;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
}

/**
 * En kontextmarkering (raden ur planering_markeringar) -> en feature.
 * null for det som inte gar att placera, eller en pil av okand typ - hellre
 * ingenting an en gissad pil.
 */
export function kontextFeature(data: unknown, origo: Origo): Feature | null {
  if (!ar(data)) return null;

  if (typeof data.arrowType === 'string') {
    if (!PIL_IDN.has(data.arrowType)) return null;
    if (typeof data.x !== 'number' || typeof data.y !== 'number') return null;
    return {
      type: 'Feature',
      properties: { kind: 'pil', typ: data.arrowType, rotation: pilVinkel(data) },
      geometry: { type: 'Point', coordinates: svgTillGeoJson(data.x, data.y, origo) },
    };
  }

  if (Array.isArray(data.path)) {
    const koord = pathTillGeoJson(giltigPath(data.path), origo) as Koord[];
    if (koord.length < 2) return null;
    if (typeof data.zoneType === 'string') {
      return {
        type: 'Feature', properties: { kind: 'zon', typ: data.zoneType },
        geometry: zonGeometri(koord),
      };
    }
    return {
      type: 'Feature',
      properties: { kind: 'linje', typ: typeof data.lineType === 'string' ? data.lineType : '', ...(data.lineType === 'mainRoad' && arBasvagFarg(data.farg) ? { farg: data.farg } : {}) },
      geometry: { type: 'LineString', coordinates: koord },
    };
  }

  if (typeof data.x === 'number' && typeof data.y === 'number') {
    const typ = typeof data.type === 'string' ? data.type : '';
    return {
      type: 'Feature',
      properties: { kind: 'symbol', typ, ikon: SYMBOL_IDN.has(typ) ? typ : 'default' },
      geometry: { type: 'Point', coordinates: svgTillGeoJson(data.x, data.y, origo) },
    };
  }
  return null;
}

/**
 * Kontextmarkeringarna UTAN dem som redan ar kontrollpunkter.
 *
 * hamtaKontextmarkeringar returnerar ALLA markeringar, aven de som blivit
 * kontrollpunkter - som kontext ritades de darfor under sig sjalva, som en
 * vit kontur under den fargade punkten. Med riktiga symboler hade varje
 * evighetstrad blivit tva. En markering som raderats efter genereringen har
 * ingen kontextrad, sa inget dubblerades dar.
 */
export function kontextUtanKontrollpunkter<T extends { marker_id?: string | null }>(
  kontext: T[],
  punkter: { markering_marker_id: string | null }[],
): T[] {
  const kontroll = new Set(
    punkter.map((p) => p.markering_marker_id).filter((m): m is string => m != null).map(String),
  );
  return kontext.filter((m) => m.marker_id == null || !kontroll.has(String(m.marker_id)));
}

// ---------------------------------------------------------------------------
// Lagren - EN definition som bade RundKarta och testet anvander
// ---------------------------------------------------------------------------

export const KONTEXT_KALLA = 'ek-kontext';
export const KONTROLL_KALLA = 'ek-punkter';
export const NUMMER_KALLA = 'ek-nummer';
export const VALD_LINJE_ID = 'ek-vald-linje';
export const VALD_SYMBOL_ID = 'ek-vald-symbol';

/** Filter for den valda punktens gloria. id '' = ingen vald. */
export function valdLinjeFilter(id: string): any[] {
  return ['all', ['!=', ['get', 'kind'], 'symbol'], ['==', ['get', 'id'], id]];
}
export function valdSymbolFilter(id: string): any[] {
  return ['all', ['==', ['get', 'kind'], 'symbol'], ['==', ['get', 'id'], id]];
}

/**
 * Linjetypen som INTE tonas ner i kontextlagret: traktgransen. Planeringsvyn
 * tonar aldrig ner den (dimmableLineTypes i components/planering/PlannerKarna.tsx tar bort
 * 'boundary'), och den ska se ut som dar - rod med gul streckning, svart kant,
 * full opacitet och bredd. Nedtonad (40 % opacitet, 0,6 i bredd, utan kant)
 * blev rod + gul till en tunn orange strimma pa kartbilden.
 */
export const TRAKTGRANS_TYP = 'boundary';

/**
 * KONTEXTLAGRET: planerarens markeringar, utan nummer och utan tryckytor.
 *
 * RITAS SOM I PLANERINGSVYN - full farg, full bredd, med kant (Martin
 * 2026-12-01: "det ska se ut som det gor i planeringsvyn inget annat").
 *
 * Till 2026-12-01 var det nedtonat (opacitet 0,4 / 0,45, bredd 0,6 / 0,7, utan
 * kant) for att inte konkurrera med kontrollpunkterna. Det var fel avvagning:
 * en hansynsyta i 40 % pa ett flygfoto ar nastan ingenting, och foraren ska se
 * TRAKTEN - samma bild som planeraren lade ut. Kontrollpunkterna sticker ut pa
 * sitt nummer och sin statusring (ek-p-*), inte pa att allt annat ar blekt.
 */
export function kontextLager(): any[] {
  return [
    ...zonFyllLager(KONTEXT_KALLA, 'ek-k', null),
    ...zonSnedstreckLager(KONTEXT_KALLA, 'ek-k', null),
    ...zonKantLager(KONTEXT_KALLA, 'ek-k', null),
    // Vagarna ritas av planVagLager (raden "Basvag och stickvagar" i lagermenyn) - en vag far EN uppsattning lager, annars
    // hade menyraden inte gjort nagonting synligt nar kontexten ocksa ritade den i full styrka.
    ...linjeLager(KONTEXT_KALLA, 'ek-k', null, undefined, { utom: VAG_LINJETYPER }),
    pilLager(KONTEXT_KALLA, 'ek-k', { opacitet: 1, breddFaktor: 1 }),
    symbolLager(KONTEXT_KALLA, 'ek-k', null),
  ];
}

/**
 * KONTROLLPUNKTERNA, nerifran och upp:
 *   zonfyllning
 *   den valda punktens gloria            (under allt annat - syns som en vit kant)
 *   statusband for linjer och zoner      (UNDER typens egen linje)
 *   zonkant, linjetyper
 *   basvagsnummer
 *   statusring for symboler
 *   symbolerna
 */
export function kontrollLager(): any[] {
  return [
    ...zonFyllLager(KONTROLL_KALLA, 'ek-p', null),
    ...zonSnedstreckLager(KONTROLL_KALLA, 'ek-p', null),
    {
      id: VALD_LINJE_ID, type: 'line', source: KONTROLL_KALLA,
      filter: valdLinjeFilter(''),
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': '#fff', 'line-width': zoomKurva(LINJE_KANT_BREDD, 1, 14), 'line-opacity': 0.9 },
    },
    // NÄRMASTE PUNKT MAN INTE VARIT VID (lib/egenkontrollSett): en vit STILLA linje under linjen/zonens kant.
    // Stilla med flit — puls betyder larm i appen.
    {
      id: 'ek-p-nara-linje', type: 'line', source: KONTROLL_KALLA,
      filter: ['all', ['!=', ['get', 'kind'], 'symbol'], ['==', ['get', 'nara'], true]],
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': '#fff', 'line-width': zoomKurva(LINJE_KANT_BREDD, 1, 10), 'line-opacity': 0.85 },
    },
    ...statusLinjeLager(KONTROLL_KALLA, 'ek-p'),
    ...zonKantLager(KONTROLL_KALLA, 'ek-p', null),
    ...linjeLager(KONTROLL_KALLA, 'ek-p', null),
    nummerLager(NUMMER_KALLA, 'ek-p'),
    ...statusRingLager(KONTROLL_KALLA, 'ek-p'),
    // BESÖKT MEN OBESVARAD: en tunn grå ring ("du har varit här"). Besvarade punkter har redan sin statusring.
    {
      id: 'ek-p-sett', type: 'circle', source: KONTROLL_KALLA,
      filter: ['all', ['==', ['get', 'kind'], 'symbol'], ['==', ['get', 'status'], 'obesvarad'], ['==', ['get', 'sett'], true]],
      paint: {
        'circle-radius': zoomKurva(IKON_STORLEK.map(([z, st]) => [z, ikonRadie(st) + 3] as const)),
        'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': '#8e8e93', 'circle-stroke-width': 3,
        'circle-pitch-alignment': 'viewport',
      },
    },
    // NÄRMASTE PUNKT MAN INTE VARIT VID: en tunn vit stilla ring.
    {
      id: 'ek-p-nara', type: 'circle', source: KONTROLL_KALLA,
      filter: ['all', ['==', ['get', 'kind'], 'symbol'], ['==', ['get', 'nara'], true]],
      paint: {
        'circle-radius': zoomKurva(IKON_STORLEK.map(([z, st]) => [z, ikonRadie(st) + 8] as const)),
        'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': '#fff', 'circle-stroke-width': 3,
        'circle-pitch-alignment': 'viewport',
      },
    },
    {
      id: VALD_SYMBOL_ID, type: 'circle', source: KONTROLL_KALLA,
      filter: valdSymbolFilter(''),
      paint: {
        // Utanfor den tjockaste statusringen (ikonradie + 6), sa gloria syns runt allt.
        'circle-radius': zoomKurva(IKON_STORLEK.map(([z, st]) => [z, ikonRadie(st) + 10] as const)),
        'circle-color': '#fff', 'circle-opacity': 0.9,
        'circle-pitch-alignment': 'viewport',
      },
    },
    symbolLager(KONTROLL_KALLA, 'ek-p', null),
  ];
}

/**
 * Lager som slacks och tands med "Kontrollpunkter" i lagermenyn. Som GRUPP:
 * en punkt far aldrig kunna vara tand i ett lager och slackt i ett annat.
 */
export function kontrollLagerIdn(): string[] {
  return kontrollLager().map((l) => l.id as string);
}

// ---------------------------------------------------------------------------
// Provytorna
// ---------------------------------------------------------------------------

export const PROVYTA_KALLA = 'ek-provytor';
/** Lagrens id:n ar kontrakt mot tryckhanteraren i RundKarta och lagermenyn - byt dem aldrig utan att soka efter dem. */
export const PROVYTA_MATT_ID = 'ek-provyta-matt';
export const PROVYTA_OMATT_ID = 'ek-provyta-omatt';

/** Tands och slacks som en grupp med "Provytor" i lagermenyn. */
export function provytaLagerIdn(): string[] {
  return [PROVYTA_MATT_ID, PROVYTA_OMATT_ID];
}

type YtaPlats = {
  nummer: number;
  lat: number | null;
  lng: number | null;
  matt: string | null;
  overhoppad: boolean;
};

/**
 * Provytorna som features. Status ligger som EGENSKAP och styr bade ikon och lager.
 * Ytor utan plats ritas inte - de gissas aldrig in.
 *
 * Egenskapen heter status och inte matt: matt ar tidsstampeln for "avklarad" och
 * sattes ocksa nar en yta hoppades over. Se provytaStatus.
 */
export function provytaFeatures(ytor: YtaPlats[]): Feature[] {
  return ytor
    .filter((y) => y.lat != null && y.lng != null)
    .map((y) => ({
      type: 'Feature' as const,
      properties: { nummer: y.nummer, status: provytaStatus(y) },
      geometry: { type: 'Point', coordinates: [y.lng as number, y.lat as number] },
    }));
}

/**
 * Provytornas lager: symboler, en ikon per tillstand (lib/provytaIkon.ts).
 *
 * TVA LAGER MED OFORANDRADE ID:N. Matt ar ett eget lager, och omatt + overhoppad
 * delar det andra (ikonen vaxlar pa status). Tryckhanteraren i RundKarta fragar
 * bada lagren efter id - med samma id:n fortsatter en overhoppad yta att ga att
 * trycka pa. icon-allow-overlap ar kravet for att en yta alltid ritas och alltid
 * traffas, aven bredvid en kontrollpunkt.
 */
export function provytaLager(): any[] {
  const gemensamt = {
    'icon-allow-overlap': true,
    'icon-ignore-placement': true,
  };
  const MATT: ProvytaStatus = 'matt';
  const OVERHOPPAD: ProvytaStatus = 'overhoppad';
  const OMATT: ProvytaStatus = 'omatt';
  return [
    {
      id: PROVYTA_MATT_ID, type: 'symbol', source: PROVYTA_KALLA,
      filter: ['==', ['get', 'status'], MATT],
      layout: { ...gemensamt, 'icon-image': provytaBildNamn(MATT) },
    },
    {
      id: PROVYTA_OMATT_ID, type: 'symbol', source: PROVYTA_KALLA,
      filter: ['!=', ['get', 'status'], MATT],
      layout: {
        ...gemensamt,
        'icon-image': [
          'match', ['get', 'status'],
          OVERHOPPAD, provytaBildNamn(OVERHOPPAD),
          provytaBildNamn(OMATT),
        ],
      },
    },
  ];
}

// ---------------------------------------------------------------------------
// Observationerna
// ---------------------------------------------------------------------------

export const OBSERVATION_KALLA = 'ek-observationer';

// BACKVAG: tvarstreck (⊣) i hinderanden av en vag (lib/backvag). Egen kalla (punkter), egen ikon, samma utseende som i planeringen. Kontextens
// vagar ar nedtonade (opacitet 0.4) - deras streck ar det ocksa, annars star ett fullstarkt streck pa en blek vag.
export const BACKVAG_KALLA = 'ek-backvag';

/**
 * Tvarstrecket for en vag ur dess markering (kontext: raden ur planering_markeringar, kontrollpunkt: geometri_snapshot). `typ` = vagens linjetyp
 * (kontrollpunkten har den som punkt_typ). Ingen backvag, ingen vag eller ingen giltig geometri -> null.
 */
export function backvagFeatureUrData(data: unknown, origo: Origo, typ?: string, dim = false): Feature | null {
  if (!ar(data) || !Array.isArray(data.path)) return null;
  const lineType = typ ?? (typeof data.lineType === 'string' ? data.lineType : '');
  const koord = pathTillGeoJson(giltigPath(data.path), origo) as Koord[];
  if (koord.length < 2) return null;
  const f = backvagFeature({ id: data.id, lineType, farg: data.farg, backvag: data.backvag }, koord as [number, number][]);
  return f ? { ...f, properties: { ...f.properties, dim } } : null;
}

/** Tvarstrecken: kontrollpunkternas fullstarka, kontextens nedtonade. Nar planens vagar lyfts (PLAN_VAG) lyfts strecken med (opacitet 1). */
export const BACKVAG_OPACITET: any[] = ['case', ['==', ['get', 'dim'], true], 0.45, 1];
export const BACKVAG_LAGER_ID = 'ek-backvag';

/** Lagret: kontrollpunkternas streck fullstarka, kontextens nedtonade. Ligger over linjerna. */
export function backvagLager(): any[] {
  return [backvagStreckLager(BACKVAG_KALLA, 'ek', null, BACKVAG_OPACITET)];
}
/** Lagrets id ar kontrakt mot tryckhanteraren i RundKarta och lagermenyn - byt det aldrig utan att soka efter det. */
export const OBSERVATION_LAGER_ID = 'ek-observation';

/** Tands och slacks som en grupp med "Observationer" i lagermenyn. */
export function observationLagerIdn(): string[] {
  return [OBSERVATION_LAGER_ID];
}

type ObsPlats = {
  id: string;
  status: string | null;
  avvikelse_typ: string | null;
  lat: number | null;
  lng: number | null;
};

/**
 * Observationerna som features, ritade DAR DE GJORDES (deras egna WGS84-position - ingen konvertering,
 * inget origo, ingen kartbild som maste finnas). Tonen ar en egenskap och styr ikonen; typen foljer med
 * for den som vill se den. En observation vars ton inte ar en av de tre, eller som saknar en riktig
 * position, ritas inte - hellre ingen ikon an en pa fel plats (CHECK:en hindrar bada, men en gammal
 * eller handskriven rad ska aldrig fa falla kartan).
 */
export function observationFeatures(obs: ObsPlats[]): Feature[] {
  return obs
    .filter((o) => arObservationTon(o.status) && giltigPosition(o.lat, o.lng))
    .map((o) => ({
      type: 'Feature' as const,
      properties: {
        id: o.id,
        kind: 'observation',
        ton: o.status as string,
        typ: arObservationTyp(o.avvikelse_typ) ? o.avvikelse_typ : 'annat',
      },
      geometry: { type: 'Point', coordinates: [o.lng as number, o.lat as number] },
    }));
}

/**
 * Observationernas lager: EN symbol per ton, ur en bild per ton (lib/observationIkon.ts). Formen skiljer
 * tonerna at - cirkel, triangel, romb - sa farg aldrig ar ensam bärare.
 * allow-overlap: en observation ritas alltid och traffas alltid, aven bredvid en kontrollpunkt.
 */
export function observationLager(): any[] {
  return [
    {
      id: OBSERVATION_LAGER_ID, type: 'symbol', source: OBSERVATION_KALLA,
      layout: {
        'icon-image': ['concat', 'observation-', ['get', 'ton']],
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
      },
    },
  ];
}

/** Bildnamnen lagret refererar - for testet som kontrollerar att varje ton har en bild. */
export function observationBildNamnAlla(): string[] {
  return (['bra', 'battre', 'avvikelse'] as const).map(observationBildNamn);
}


// ---------------------------------------------------------------------------
// Lager som tands i menyn (PR 8a): planens vagar i full styrka, hyttspar, Vidas traktgrans
//
// ALLA STARTAR SLACKTA (layout.visibility 'none') - standarden lagger inget nytt pa kartan. RundKarta tander dem ur egnaVarden.
// Lagrens id:n ar kontrakt mot RundKarta och lagermenyn.
// ---------------------------------------------------------------------------

const slackt = (spec: any): any => ({ ...spec, layout: { ...(spec.layout ?? {}), visibility: 'none' } });

/** Prefixet far inte borja pa "ek-p-": tryckhanteraren fragar alla lager som gor det efter kontrollpunkter, och planens vagar ska inte ga att trycka pa. */
export const PLAN_VAG_PREFIX = 'ek-plan';

/**
 * PLANENS VAGAR: basvag och stickvagar ur samma kalla som kontexten (KONTEXT_KALLA - utan dem som redan ar kontrollpunkter), i samma
 * typfarg, bredd och kant som i planeringsvyn. Ar inte tryckbara - orientering, inte innehall.
 *
 * DET HAR AR DET ENDA LAGRET SOM RITAR EN VAG (sedan 2026-12-01): kontextLager tar `utom: VAG_LINJETYPER`. Fore dess ritade kontexten
 * vagen nedtonad och det har lagret samma vag i full styrka ovanpa - nar kontexten slutade vara nedtonad hade raden "Basvag och
 * stickvagar" i lagermenyn inte gjort nagonting synligt att slacka.
 */
export function planVagLager(): any[] {
  return linjeLager(KONTEXT_KALLA, PLAN_VAG_PREFIX, null, undefined, { endast: VAG_LINJETYPER }).map(slackt);
}
export function planVagLagerIdn(): string[] {
  return planVagLager().map((l) => l.id as string);
}

export const SPAR_PREFIX = 'ek-spar';
export const SPAR_KALLA: Record<SparRoll, string> = { skordare: 'ek-spar-skordare', skotare: 'ek-spar-skotare' };
export const SPAR_LAGER_ID: Record<SparRoll, string> = { skordare: 'ek-spar-skordare', skotare: 'ek-spar-skotare' };
export const SPAR_KANT_LAGER_ID: Record<SparRoll, string> = { skordare: 'ek-spar-skordare-kant', skotare: 'ek-spar-skotare-kant' };
/** Den vita mittlinjen i skordarens band (dar skotaren kort). Finns bara pa skordarens kalla. */
export const SPAR_MITT_LAGER_ID = korsparLagerId(SPAR_PREFIX, 'skordare').mitt;

/**
 * BADA rollernas spar -> features per kalla, med klar/ute-delningen (lib/korsparLager, samma som planeringen): skordarens linjer delas
 * i bitar dar skotaren varit (`klar` -> vit mittlinje), och skotarens linjer ar BARA de bitar som ligger utanfor skordarens stråk
 * (`ute` -> eget ljust band). Darfor racker det inte att bygga en roll i taget: delningen kraver den ANDRA rollens linjer.
 *
 * Saknas en roll helt blir den andra oforandrad (bara lila band / helt "ute") - exakt som i hytten.
 */
export function sparKallor(
  spar: { roll: SparRoll; linjer: { lat: number; lng: number }[][] }[],
): Record<SparRoll, Feature[]> {
  const koord = (roll: SparRoll): Koord[][] => spar
    .filter((s) => s.roll === roll)
    .flatMap((s) => s.linjer)
    .filter((l) => l.length >= 2)
    .map((l) => l.map((p) => [p.lng, p.lat] as Koord));
  const k = korsparKallor(koord('skordare'), koord('skotare'));
  return { skordare: k.skordare as unknown as Feature[], skotare: k.skotare as unknown as Feature[] };
}

/** Hyttsparets linjer -> features, en per linje, UTAN klar/ute-delningen. Skotarlanken har bara skordarens spar och behover ingen delning. */
export function sparFeatures(linjer: { lat: number; lng: number }[][]): Feature[] {
  return linjer
    .filter((l) => l.length >= 2)
    .map((l) => ({
      type: 'Feature' as const, properties: {},
      geometry: { type: 'LineString', coordinates: l.map((p) => [p.lng, p.lat] as Koord) },
    }));
}

/**
 * Hyttsparet for en roll: EXAKT planeringsvyns korspar (lib/korsparLager, Martin 2026-12-01: "det ska se ut som i planeringsvyn inget
 * annat"). Skordaren ett LILA band i meter med mjuk ytterkant, en VIT mittlinje dar skotaren kort i bandet, och skotarens eget LJUSA
 * band dar skordaren inte kort. Utseendet bor i lib/sparStil (kartSpar) - andra det aldrig har.
 *
 * Fore 2026-12-01 ritade rundvyn en egen stil (sparStil 'plan': tunn linje med vit kant, skotaren streckad gron) - samma data sag
 * annorlunda ut an i hytten, och spar som bara har fanns i den gamla utjamningen (40-47 % for kort).
 *
 * Ligger OVER alla linjer men UNDER symbolerna (RundKarta lagger dem fore kontrollpunkternas nummer och symboler), sa en kontrollpunkt
 * aldrig doljs av ett spar man tryckt fram.
 */
export function sparLager(roll: SparRoll): any[] {
  return korsparLager(SPAR_PREFIX, roll, SPAR_KALLA[roll], false);
}
/**
 * Rollens EGNA lager (kant + band) - det lagermenyns rad slar av och pa. Mittlinjen ar UNDANTAGEN: den sager "skotaren har kort i
 * skordarens band" och syns darfor bara nar BADA rollerna ar pa (som i planeringen) - RundKarta satter den med SPAR_MITT_LAGER_ID.
 */
export function sparLagerIdn(roll: SparRoll): string[] {
  const id = korsparLagerId(SPAR_PREFIX, roll);
  return [id.kant, id.band];
}

export const VIDA_GRANS_KALLA = 'ek-vida-grans';
export const VIDA_GRANS_LAGER_ID = 'ek-vida-grans';
export const VIDA_GRANS_KANT_LAGER_ID = 'ek-vida-grans-kant';

/** Vidas traktgrans (L_TRAKTDEL, yttre ringar) som linjer. Ringar med under tre punkter ar ingen yta. */
export function vidaGransFeatures(ringar: [number, number][][]): Feature[] {
  return ringar
    .filter((r) => r.length >= 3)
    .map((r) => ({ type: 'Feature' as const, properties: {}, geometry: { type: 'LineString', coordinates: r } }));
}

/**
 * Vidas traktgrans: vit streckad linje med morkt skugga - skild fran var EGEN traktgrans (rod/gul randig, ritad av planeraren), sa att de tva
 * kan ligga bredvid varandra och man ser vilken som ar Vidas. Underst bland linjerna: det ar underlag att jamfora mot.
 */
export function vidaGransLager(): any[] {
  return [
    slackt({
      id: VIDA_GRANS_KANT_LAGER_ID, type: 'line', source: VIDA_GRANS_KALLA,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': 'rgba(0,0,0,0.55)', 'line-width': 4.5 },
    }),
    slackt({
      id: VIDA_GRANS_LAGER_ID, type: 'line', source: VIDA_GRANS_KALLA,
      layout: { 'line-cap': 'butt', 'line-join': 'round' },
      paint: { 'line-color': '#ffffff', 'line-width': 2, 'line-dasharray': [3, 2] },
    }),
  ];
}
export function vidaGransLagerIdn(): string[] {
  return vidaGransLager().map((l) => l.id as string);
}
