// MARKERA HÄR (Martin 2026-12-21): på klockans karta trycker man + och väljer Fara, Hänsyn, Kultur eller Blött. Klockans GPS-punkt
// blir en vanlig symbol i planeringen (planering_markeringar, typ 'symbol') — samma rad som planeraren själv sätter, så körvyns larm,
// fällningscirkeln och klockans egen karta tar den utan ändring. BESLUT Martin 2026-12-21: en Fara från klockan larmar i körvyn
// direkt, inget godkännande först. Ångra på klockan i 5 sekunder tar bort raden igen.
//
// x/y räknas mot SAMMA origo som planeringen skriver med (objektStartKamera i lib/objektFlyg — regeln planeringsvyn använder när
// den sätter mapCenter). Fel origo flyttar punkten flera mil (#278, #322), därför: inget origo = ingen markering, aldrig en gissning.
// Ren logik, testad i markera.test.ts. Rutten: /api/hemkomst/markera.
import { objektStartKamera } from '@/lib/objektFlyg';
import { svgToLatLon, type Origo } from '@/lib/kartkoordinater';
import { avstandKm } from './trakter';

/** Klockans fyra val → planeringens symboltyp (lib/larm/grupper: warning = Fara, naturecorner = Natur, culturemonument = Kultur, wet = Blött). */
export const MARKERA_SLAG = {
  fara: 'warning',
  hansyn: 'naturecorner',
  kultur: 'culturemonument',
  blott: 'wet',
} as const;
export type MarkeraSlag = keyof typeof MARKERA_SLAG;

/** Sämre GPS än så här skrivs i kommentaren, så att den som läser vet att punkten är ungefärlig. */
export const MARKERA_OSAKER_M = 15;
/** Klockan och trakten måste ligga så här nära varandra — en punkt flera km bort är fel trakt eller fel GPS. */
export const MARKERA_MAX_FRAN_TRAKT_KM = 5;
/** Ångra fungerar så här länge efter att markeringen sattes (klockan visar knappen i 5 s, servern ger lite marginal för nätet). */
export const ANGRA_MAX_SEK = 10 * 60;

/** WGS84 → planeringens x/y. Exakt invers till svgToLatLon (samma skala), så punkten läses tillbaka där den sattes. */
export function latLonTillSvg(lat: number, lng: number, c: Origo): { x: number; y: number } {
  const scale = (156543.03392 * Math.cos((c.lat * Math.PI) / 180)) / Math.pow(2, c.zoom);
  const mPerDegLon = 111320 * Math.cos((c.lat * Math.PI) / 180);
  return { x: ((lng - c.lng) * mPerDegLon) / scale, y: (-(lat - c.lat) * 111320) / scale };
}

export type MarkeraIn = {
  objekt: { id: string; lat: number | null; lng: number | null; kartbild_bounds: unknown; status: string | null };
  slag: string;
  lat: number;
  lng: number;
  noggrannhet: number | null;
  id: number;
  medarbetare: { id: string; namn: string | null };
  nu: number;
};

export type MarkeraRad = { objekt_id: string; marker_id: string; typ: 'symbol'; data: Record<string, unknown> };

const forNamn = (namn: string | null) => (namn ?? '').trim().split(/\s+/)[0] || null;

/** Bygger raden, eller säger varför den inte får skrivas. */
export function byggMarkering(a: MarkeraIn, avslutad: ReadonlySet<string>): { ok: true; rad: MarkeraRad } | { ok: false; fel: string } {
  if (!(a.slag in MARKERA_SLAG)) return { ok: false, fel: 'Okänt val' };
  if (!Number.isSafeInteger(a.id) || a.id <= 0) return { ok: false, fel: 'Ogiltigt id' };
  if (avslutad.has(String(a.objekt.status ?? ''))) return { ok: false, fel: 'Trakten är avslutad' };
  const origo = objektStartKamera(a.objekt);
  if (!origo) return { ok: false, fel: 'Trakten saknar position' };
  if (a.objekt.lat != null && a.objekt.lng != null && avstandKm({ lat: a.lat, lng: a.lng }, { lat: a.objekt.lat, lng: a.objekt.lng }) > MARKERA_MAX_FRAN_TRAKT_KM) {
    return { ok: false, fel: 'Du står inte i trakten' };
  }
  const { x, y } = latLonTillSvg(a.lat, a.lng, origo);
  const nogg = a.noggrannhet != null && Number.isFinite(a.noggrannhet) && a.noggrannhet >= 0 ? Math.round(a.noggrannhet) : null;
  const namn = forNamn(a.medarbetare.namn);
  return {
    ok: true,
    rad: {
      objekt_id: a.objekt.id,
      marker_id: String(a.id),
      typ: 'symbol',
      data: {
        x, y, id: a.id, type: MARKERA_SLAG[a.slag as MarkeraSlag], isMarker: true,
        comment: nogg != null && nogg > MARKERA_OSAKER_M ? `Osäker plats ±${nogg} m` : '',
        andradAv: a.medarbetare.id, andradTs: a.nu, ...(namn ? { andradAvNamn: namn } : {}),
        franKlockan: true, ...(nogg != null ? { noggrannhetM: nogg } : {}),
      },
    },
  };
}

/** Kontroll i test: punkten läses tillbaka (svgToLatLon med samma origo) inom en centimeter. */
export function lasTillbaka(rad: MarkeraRad, objekt: MarkeraIn['objekt']) {
  const origo = objektStartKamera(objekt)!;
  return svgToLatLon(rad.data.x as number, rad.data.y as number, origo);
}
