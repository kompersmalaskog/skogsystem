// Bygger larmobjekt (lib/larm/larm) av det sidan har: egna symboler, egna linjer och ytor, och Vidas geometri.
// Rena funktioner: positionen och koordinaterna kommer in, avstånd och "inne" räknas här.

import { arInnePolygon, avstandPunktM, avstandTillLinjeM, avstandTillYtaM, narRuta, type LatLon } from './geo';
import { LARMFRIA_SYMBOLER, LINJE_NAMN, VIDA, gruppForLinje, gruppForSymbol, ytaDef, type VidaSlag } from './grupper';
import { innehallHash, type LarmObjekt } from './larm';
import { vidaNycklar } from '../vidaNycklar';
import { arHansynsyta } from '../vidaYtaTyp';
import { vidaYtaNamn } from '../ytaNamn';
import { linjeKort } from '../symboler';

/** Riktning i grader medurs från norr, från a till b. */
export function bearingM(a: LatLon, b: LatLon): number {
  const dx = (b.lon - a.lon) * Math.cos(((a.lat + b.lat) / 2) * Math.PI / 180);
  const dy = b.lat - a.lat;
  return ((Math.atan2(dx, dy) * 180 / Math.PI) + 360) % 360;
}

/**
 * Högstubbe och Evighetsträd larmar aldrig — varken prickarna föraren sätter med pillräknaren eller planerarens symboler av samma typ
 * (`LARMFRIA_SYMBOLER`). Naturhörna larmar som övrig Natur. Dessutom larmar aldrig en symbol föraren själv just satt i den här sessionen.
 */
export function arUndantagen(typ: string | undefined, sattDennaSession: boolean, harViktigt = false): boolean {
  // En Viktigt-rad går före "larmfri": planeraren har uttryckligen skrivit något föraren ska se. En symbol föraren själv just satt larmar aldrig.
  return sattDennaSession || (!!typ && LARMFRIA_SYMBOLER.includes(typ) && !harViktigt);
}

export interface SymbolIn { id: string | number; type?: string; comment?: string; /** Viktigt-raden (kartkommentar.viktigt). */ viktigt?: string | null; lat: number; lon: number }

export function symbolObjekt(m: SymbolIn, namn: string, pos: LatLon, sattDennaSession: boolean): LarmObjekt {
  const p = { lat: m.lat, lon: m.lon };
  return {
    id: String(m.id), kalla: 'symbol', grupp: gruppForSymbol(m.type), namn, typ: m.type,
    hash: innehallHash({ type: m.type, comment: m.comment, viktigt: m.viktigt }), kommentar: m.comment || null, viktigt: m.viktigt || null,
    avstandM: avstandPunktM(pos, p), bearing: bearingM(pos, p), undantagen: arUndantagen(m.type, sattDennaSession, !!m.viktigt),
  };
}

export interface LinjeIn { id: string | number; lineType?: string; comment?: string; viktigt?: string | null; koordinater: readonly LatLon[] }

/**
 * Egen ritad linje i en grupp (Stenmur, El-ledning). Övriga linjer larmar inte — utom med en Viktigt-rad: då larmar den som alla andra (basväg, stickväg, dike …), i sin egen grupp
 * (Naturvård: Natur) eller Info. Traktgränsen är ingen linje att larma på (dess Viktigt gäller hela området).
 */
export function linjeObjekt(l: LinjeIn, pos: LatLon): LarmObjekt | null {
  const viktigt = l.lineType === 'boundary' ? null : (l.viktigt || null);
  const grupp = gruppForLinje(l.lineType) ?? (viktigt ? linjeKort(l.lineType).grupp : null);
  if (!grupp) return null;
  return {
    id: String(l.id), kalla: 'linje', grupp, namn: LINJE_NAMN[l.lineType as string] ?? (viktigt ? linjeKort(l.lineType).namn : 'Linje'), typ: l.lineType,
    hash: innehallHash({ type: l.lineType, comment: l.comment, viktigt }), kommentar: l.comment || null, viktigt,
    avstandM: avstandTillLinjeM(pos, l.koordinater),
  };
}

export interface YtaIn { id: string | number; zoneType?: string; comment?: string; viktigt?: string | null; ring: readonly LatLon[] }

/**
 * Egen ritad yta. Gallringszonen och okända typer är ingen varningsyta, och Ungskog ("Fäll inte ut här") larmar aldrig — utom med en Viktigt-rad: då larmar ytan vid inkörning
 * som Natur (EN varning), och en yta utan känd typ blir en Info-yta.
 */
export function ytaObjekt(y: YtaIn, pos: LatLon, risaInne?: boolean): LarmObjekt | null {
  const viktigt = y.viktigt || null;
  const d = ytaDef(y.zoneType);
  if (!viktigt && (!d || d.larmar === false)) return null;
  const def = d ?? { grupp: 'info' as const, namn: 'Yta', forbjuden: false };
  const inne = risaInne ?? arInnePolygon(pos, [y.ring]);
  return {
    id: String(y.id), kalla: 'yta', grupp: def.grupp, namn: def.namn, typ: y.zoneType, forbjuden: def.forbjuden,
    hash: innehallHash({ type: y.zoneType, comment: y.comment, viktigt }), kommentar: y.comment || null, viktigt,
    avstandM: null, inne,
    // En yta med Viktigt-rad larmar när maskinen närmar sig KANTEN utifrån (som en symbol), innan den kör in. Avståndet räknas bara då (billigt för övriga ytor).
    ...(viktigt && !inne ? { kantM: avstandTillYtaM(pos, [y.ring]) } : viktigt ? { kantM: 0 } : {}),
  };
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Vidas geometri (objekt_geometri, GeoJSON i WGS84)
// ---------------------------------------------------------------------------------------------------------------------------------

type Pos = [number, number];
const tillLatLon = (c: Pos): LatLon => ({ lat: c[1], lon: c[0] });
const ringLL = (r: Pos[]): LatLon[] => r.map(tillLatLon);

/** Vidas lager som aldrig blir larmobjekt, inte ens med Viktigt: traktdelen (hela området) och fastighetsgränserna. */
const VIDA_UTAN_LARM = new Set(['L_TRAKTDEL', 'SV_FASTIGHET']);
/** Namnet på ett Vida-objekt som bara larmar för sin Viktigt-rad (avlägg, basväg, övrig yta/linje). */
function vidaOvrigtNamn(props: Record<string, any> | null | undefined, geomTyp: string | undefined): string {
  const bricka = vidaYtaNamn(props)?.bricka;
  if (bricka) return bricka;
  if (geomTyp === 'Point' || geomTyp === 'MultiPoint') return 'Avlägg';
  if (geomTyp === 'LineString' || geomTyp === 'MultiLineString') return 'Linje';
  return 'Yta';
}

/** Vilket larmslag är en Vida-feature? null = inget som larmar (traktgräns, avlägg, larmpunkt, basväg …). */
export function vidaSlag(props: Record<string, any> | null | undefined, geomTyp: string | undefined): VidaSlag | null {
  const lager = String(props?._lager ?? '');
  const typ = String(props?._typ ?? '');
  const flb = String(props?.FLBESKR ?? '').toLowerCase();
  const yta = geomTyp === 'Polygon' || geomTyp === 'MultiPolygon';
  const linje = geomTyp === 'LineString' || geomTyp === 'MultiLineString';
  const punkt = geomTyp === 'Point' || geomTyp === 'MultiPoint';
  // Vidas fria ytkod (TYP 71 "Övrigt") är ingen hänsyn: inget zonlarm (lib/vidaYtaTyp).
  if (yta && arHansynsyta(props)) return 'hansynsyta';
  if (lager === 'SV_SKS_NYCKELBIOTOP_101' && yta) return 'nyckelbiotop';
  if (lager === 'L_RAA_POLY_101' && yta) return 'raa_yta';
  if (lager === 'L_RAA_POINT_101' && punkt) return 'raa_punkt';
  if (lager === 'L_RAA_LINE_101' && linje) return 'raa_punkt';          // RAÄ-linjer behandlas som Kultur (tills kvitterat)
  if (typ === 'linje' && linje && flb.includes('kraftled')) return 'kraftledning';
  return null;
}

/**
 * Alla Vida-features som larmar, med id `vida:<lager>:<index>` (index = featurens plats i samlingen). Pos filtrerar bort det som är långt bort.
 * `kommentarer` = vår kommentar per Vida-objekt (nyckel ur lib/vidaNycklar → text, ur objekt_yta_anteckning): visas i larmkortet och ingår i hashen, så en
 * kvittens gäller inte längre när kommentaren ändrats. Vidas egen data ändras aldrig.
 */
export function vidaObjekt(fc: { features?: any[] } | null | undefined, pos: LatLon, marginM = 60, kommentarer: Readonly<Record<string, string>> = {}, viktigtPer: ReadonlyMap<string, string> | null = null): LarmObjekt[] {
  const ut: LarmObjekt[] = [];
  const nycklar = vidaNycklar(fc?.features);
  (fc?.features ?? []).forEach((f, i) => {
    const g = f?.geometry;
    if (!g) return;
    const nyckel = nycklar[i];
    // Viktigt på ett Vida-objekt (nyckeln ur lib/vidaNycklar). Hela traktdelen och fastigheten är inget larmobjekt: deras Viktigt visas i "Det här ska du veta".
    const viktigt = (nyckel && viktigtPer?.get(nyckel)) || null;
    const lager = String(f.properties?._lager ?? 'okant');
    const slagEgen = vidaSlag(f?.properties, g?.type);
    const slag = slagEgen ?? (viktigt && !VIDA_UTAN_LARM.has(lager) ? ('vida_ovrigt' as const) : null);
    if (!slag) return;
    const d = slag === 'vida_ovrigt' ? { grupp: 'info' as const, namn: vidaOvrigtNamn(f.properties, g.type), forbjuden: false } : VIDA[slag];
    const id = `vida:${lager}:${i}`;
    const komm = ((nyckel && kommentarer[nyckel]) || '').trim();
    // Vidas hänsynsyta heter som på kartan och i listan: "Hänsyn 6" (Vidas löpnummer, lib/ytaNamn) — inte bara "Hänsyn" (Martin 2026-10-29).
    const namn = slag === 'hansynsyta' ? (vidaYtaNamn(f.properties)?.bricka ?? d.namn) : d.namn;
    const bas = { id, grupp: d.grupp, namn, typ: slag, hash: innehallHash({ type: slag, comment: komm, viktigt }), kommentar: (komm || null) as string | null, viktigt };
    if (g.type === 'Polygon' || g.type === 'MultiPolygon') {
      const polys: Pos[][][] = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
      let inne = false;
      let kant = Infinity;
      for (const p of polys) {
        const ringar = p.map(ringLL);
        if (!narRuta(pos, ringar[0] ?? [], marginM)) continue;
        if (arInnePolygon(pos, ringar)) { inne = true; kant = 0; break; }
        // Avståndet till kanten behövs bara för en yta med Viktigt-rad (närmandet utifrån); för övriga sparas det inte.
        if (viktigt) kant = Math.min(kant, avstandTillYtaM(pos, ringar));
      }
      const bricka = vidaYtaNamn(f.properties)?.bricka;   // "Hänsyn 6" — samma som kartans etikett och instruktionskortet (passageraden)
      ut.push({ ...bas, kalla: 'yta', forbjuden: d.forbjuden, avstandM: null, inne, ...(viktigt ? { kantM: kant } : {}), ...(bricka ? { bricka } : {}) });
    } else if (g.type === 'LineString' || g.type === 'MultiLineString') {
      const linjer: Pos[][] = g.type === 'LineString' ? [g.coordinates] : g.coordinates;
      let min = Infinity;
      for (const l of linjer) {
        const ll = ringLL(l);
        if (!narRuta(pos, ll, marginM)) continue;
        min = Math.min(min, avstandTillLinjeM(pos, ll));
      }
      ut.push({ ...bas, kalla: 'linje', avstandM: min });
    } else if (g.type === 'Point' || g.type === 'MultiPoint') {
      const punkter: Pos[] = g.type === 'Point' ? [g.coordinates] : g.coordinates;
      let min = Infinity, nar: LatLon | null = null;
      for (const c of punkter) { const p = tillLatLon(c); const dd = avstandPunktM(pos, p); if (dd < min) { min = dd; nar = p; } }
      ut.push({ ...bas, kalla: 'symbol', avstandM: min, bearing: nar ? bearingM(pos, nar) : null });
    }
  });
  return ut;
}
