// Klockans karta "Var är jag i trakten?" (Martin 2026-12-16: "det kan inte vara bra att se på klockan vart man är i gallring, bara lyfta och kolla").
// Servern skickar de pågående och planerade trakterna som färdiga koordinater, så klockan bara ritar. Klockan sparar svaret och
// visar det utan täckning.
//
// Koordinaterna räknas med SAMMA origobeslut som egenkontrollen och besökssidan (`beslutaOrigo`): planeringens markeringar ligger som
// x/y relativt ett origo, och ett annat origo flyttar allt flera mil. Kan origot inte styrkas skickas inga egna markeringar för trakten,
// bara Vidas geometri (som redan är lat/lng). Hellre inga linjer än fel linjer.
//
// Färgerna är appens (lib/larm/grupper, lib/basvag) så klockan ser ut som planeringen. Klockan har ingen egen färgtabell för kartan.

import type { SupabaseClient } from '@supabase/supabase-js';
import { beslutaOrigo, lasVidaGrans, markeringsGranser, markeringsPunkter, type VidaGrans } from '@/lib/egenkontrollOrigo';
import { svgToLatLon, type Origo } from '@/lib/kartkoordinater';
import { basvagFargHex } from '@/lib/basvag';
import { GRUPPER, LARMFRIA_SYMBOLER, VIDA, YTA, gruppForSymbol, symbolNamn, type FargGrupp } from '@/lib/larm/grupper';
import { klassaTraktFeature } from '@/lib/traktGeometri';

/** [lat, lng], sex decimaler (dm-nivå). */
export type Ll = [number, number];

export type KartLinje = { slag: 'grans' | 'basvag' | 'stickvag' | 'fara' | 'kultur'; farg: string; punkter: Ll[] };
export type KartYta = { namn: string; farg: string; ring: Ll[] };
export type KartPunkt = { namn: string; farg: string; lat: number; lng: number };
export type KartTrakt = { id: string; namn: string; mitt: Ll; linjer: KartLinje[]; ytor: KartYta[]; punkter: KartPunkt[] };

/** Trakter längre bort än så här från klockan skickas inte (dagens trakter ligger inom en bilresa). */
export const TRAKT_MAX_KM = 60;
/** Fler punkter än så här per linje tunnas ut: klockan ritar bättre med färre, och en stickväg behöver inte 2 000 punkter. */
export const MAX_PUNKTER_PER_LINJE = 300;
/** Status som räknas som avslutad: trakten skickas inte. */
export const AVSLUTAD = new Set(['avslutat', 'klar']);

const avrunda = (v: number) => Math.round(v * 1e6) / 1e6;
const ll = (lat: number, lng: number): Ll => [avrunda(lat), avrunda(lng)];
const arTal = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Tar bort upprepade punkter och tunnar ut jämnt till högst `max` (första och sista behålls alltid). */
export function tunna(punkter: Ll[], max = MAX_PUNKTER_PER_LINJE): Ll[] {
  const ut: Ll[] = [];
  for (const p of punkter) {
    const f = ut[ut.length - 1];
    if (!f || f[0] !== p[0] || f[1] !== p[1]) ut.push(p);
  }
  if (ut.length <= max) return ut;
  const steg = (ut.length - 1) / (max - 1);
  return Array.from({ length: max }, (_, i) => ut[Math.round(i * steg)]);
}

/** Avstånd i km mellan två punkter (haversine). */
export function avstandKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

type Rad = { typ?: string | null; data?: Record<string, unknown> | null };

/** En egen markerings linje i lat/lng, eller null om den saknar punkter. */
function pathLl(path: unknown, origo: Origo): Ll[] {
  if (!Array.isArray(path)) return [];
  return path.flatMap((p) => {
    const x = (p as { x?: unknown })?.x, y = (p as { y?: unknown })?.y;
    if (!arTal(x) || !arTal(y)) return [];
    const q = svgToLatLon(x, y, origo);
    return [ll(q.lat, q.lng)];
  });
}

/**
 * Planeringens egna markeringar → kartans linjer, ytor och punkter. Ren: tar raderna och ett STYRKT origo.
 * Traktgräns, basväg (i sin färg), stickvägar (i sin snitselfärg), stenmur, el-ledning; ytor med appens gruppfärg; symboler som larmar
 * (inte högstubbar, evighetsträd, odlingsrösen — de är brus på en klocka).
 */
export function egnaMarkeringar(rader: Rad[], origo: Origo): Pick<KartTrakt, 'linjer' | 'ytor' | 'punkter'> {
  const linjer: KartLinje[] = [], ytor: KartYta[] = [], punkter: KartPunkt[] = [];
  for (const r of rader) {
    const d = r.data ?? {};
    const lineType = typeof d.lineType === 'string' ? d.lineType : null;
    const zoneType = typeof d.zoneType === 'string' ? d.zoneType : null;
    const typ = typeof d.type === 'string' ? d.type : null;
    if (lineType) {
      const p = tunna(pathLl(d.path, origo));
      if (p.length < 2) continue;
      if (lineType === 'boundary') linjer.push({ slag: 'grans', farg: GRUPPER.fara.farg, punkter: p });
      else if (lineType === 'mainRoad') linjer.push({ slag: 'basvag', farg: basvagFargHex(d.farg), punkter: p });
      else if (lineType === 'sideRoadRed' || lineType === 'sideRoadYellow' || lineType === 'sideRoadBlue') {
        const farg = lineType === 'sideRoadRed' ? 'red' : lineType === 'sideRoadYellow' ? 'yellow' : 'blue';
        linjer.push({ slag: 'stickvag', farg: basvagFargHex(farg), punkter: p });
      } else if (lineType === 'powerline') linjer.push({ slag: 'fara', farg: GRUPPER.fara.farg, punkter: p });
      else if (lineType === 'stonewall') linjer.push({ slag: 'kultur', farg: GRUPPER.kultur.farg, punkter: p });
    } else if (zoneType) {
      const def = YTA[zoneType];
      const ring = tunna(pathLl(d.path, origo));
      if (!def || ring.length < 3) continue;
      ytor.push({ namn: def.namn, farg: GRUPPER[def.grupp].farg, ring });
    } else if (typ && !LARMFRIA_SYMBOLER.includes(typ)) {
      const grupp: FargGrupp = gruppForSymbol(typ);
      if (grupp === 'info' || grupp === 'att_gora') continue;
      const x = d.x, y = d.y;
      if (!arTal(x) || !arTal(y)) continue;
      const q = svgToLatLon(x, y, origo);
      punkter.push({ namn: symbolNamn(typ), farg: GRUPPER[grupp].farg, lat: avrunda(q.lat), lng: avrunda(q.lng) });
    }
  }
  return { linjer, ytor, punkter };
}

type Geo = { type?: string; coordinates?: unknown };
type Feature = { properties?: Record<string, unknown> | null; geometry?: Geo | null };

const ringLl = (ring: unknown): Ll[] => (Array.isArray(ring) ? ring.flatMap((c) => (Array.isArray(c) && arTal(c[0]) && arTal(c[1]) ? [ll(c[1], c[0])] : [])) : []);

function polygonRingar(g: Geo | null | undefined): Ll[][] {
  if (g?.type === 'Polygon' && Array.isArray(g.coordinates)) return [ringLl(g.coordinates[0])];
  if (g?.type === 'MultiPolygon' && Array.isArray(g.coordinates)) return (g.coordinates as unknown[]).map((p) => ringLl((p as unknown[])?.[0]));
  return [];
}

function linjeStrackor(g: Geo | null | undefined): Ll[][] {
  if (g?.type === 'LineString') return [ringLl(g.coordinates)];
  if (g?.type === 'MultiLineString' && Array.isArray(g.coordinates)) return (g.coordinates as unknown[]).map(ringLl);
  return [];
}

/**
 * Vidas geometri → traktgränsen (L_TRAKTDEL), hänsyn/nyckelbiotop/fornlämning som ytor, fornlämningar som är en punkt (RAÄ) som punkter
 * och kraftledning som linje. Ren.
 */
export function vidasGeometri(vida: VidaGrans): Pick<KartTrakt, 'linjer' | 'ytor' | 'punkter'> {
  const linjer: KartLinje[] = [], ytor: KartYta[] = [], punkter: KartPunkt[] = [];
  if (vida.typ !== 'ok') return { linjer, ytor, punkter };
  for (const r of vida.ringar ?? []) {
    const p = tunna(r.flatMap((c) => (arTal(c[0]) && arTal(c[1]) ? [ll(c[1], c[0])] : [])));
    if (p.length >= 2) linjer.push({ slag: 'grans', farg: GRUPPER.fara.farg, punkter: p });
  }
  for (const f of (vida.ytor ?? []) as Feature[]) {
    const k = klassaTraktFeature(f?.properties ?? null).kategori;
    const g = f?.geometry;
    if (k === 'lamning' && g?.type === 'Point' && Array.isArray(g.coordinates) && arTal(g.coordinates[0]) && arTal(g.coordinates[1])) {
      punkter.push({ namn: VIDA.raa_punkt.namn, farg: GRUPPER[VIDA.raa_punkt.grupp].farg, lat: avrunda(g.coordinates[1]), lng: avrunda(g.coordinates[0]) });
      continue;
    }
    const slag = k === 'hansyn' ? VIDA.hansynsyta : k === 'nyckelbiotop' ? VIDA.nyckelbiotop : k === 'lamning' ? VIDA.raa_yta : null;
    if (!slag) continue;
    for (const ring of polygonRingar(f?.geometry)) {
      const t = tunna(ring);
      if (t.length >= 3) ytor.push({ namn: slag.namn, farg: GRUPPER[slag.grupp].farg, ring: t });
    }
  }
  for (const f of (vida.linjer ?? []) as Feature[]) {
    const text = JSON.stringify(f?.properties ?? {}).toLowerCase();
    if (!text.includes('kraft')) continue;
    for (const s of linjeStrackor(f?.geometry)) {
      const t = tunna(s);
      if (t.length >= 2) linjer.push({ slag: 'fara', farg: GRUPPER.fara.farg, punkter: t });
    }
  }
  return { linjer, ytor, punkter };
}

type ObjektRad = { id: string; namn: string | null; status: string | null; lat: number | null; lng: number | null; kartbild_bounds: unknown };

/**
 * Läser trakterna som inte är avslutade, närmast först (inom TRAKT_MAX_KM från `nara` om den finns). Ett läsfel på objektlistan är
 * ett fel (null), så klockan behåller det den har sparat. En trakt vars markeringar inte går att läsa skickas med Vidas geometri.
 */
export async function lasTrakter(sb: SupabaseClient, nara: { lat: number; lng: number } | null): Promise<KartTrakt[] | null> {
  const o = await sb.from('objekt').select('id, namn, status, lat, lng, kartbild_bounds').not('lat', 'is', null).not('lng', 'is', null);
  if (o.error || !Array.isArray(o.data)) return null;
  let objekt = (o.data as ObjektRad[]).filter((r) => !AVSLUTAD.has(String(r.status ?? '')) && arTal(r.lat) && arTal(r.lng));
  if (nara) {
    objekt = objekt
      .map((r) => ({ r, km: avstandKm(nara, { lat: r.lat as number, lng: r.lng as number }) }))
      .filter((x) => x.km <= TRAKT_MAX_KM)
      .sort((a, b) => a.km - b.km)
      .map((x) => x.r);
  }
  return Promise.all(objekt.map(async (r): Promise<KartTrakt> => {
    const vida = await lasVidaGrans(sb, r.id);
    const v = vidasGeometri(vida);
    const trakt: KartTrakt = { id: r.id, namn: (r.namn ?? '').trim() || 'Trakt', mitt: ll(r.lat as number, r.lng as number), linjer: [...v.linjer], ytor: [...v.ytor], punkter: [...v.punkter] };
    const m = await sb.from('planering_markeringar').select('typ, data').eq('objekt_id', r.id);
    if (m.error || !Array.isArray(m.data) || m.data.length === 0) return trakt;
    const rader = m.data as Rad[];
    const beslut = beslutaOrigo({ objekt: { lat: r.lat, lng: r.lng, kartbild_bounds: r.kartbild_bounds }, punkter: markeringsPunkter(rader), granser: markeringsGranser(rader), vida, rader });
    if (!beslut.ok) return trakt;
    const e = egnaMarkeringar(rader, beslut.origo);
    trakt.linjer.push(...e.linjer);
    trakt.ytor.push(...e.ytor);
    trakt.punkter.push(...e.punkter);
    return trakt;
  }));
}
