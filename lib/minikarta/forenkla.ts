// Minikarta (TESTSIDA): det en minikarta behöver ur objektets geometri — traktgränsens och hänsynsytornas yttre ringar. Klassningen är appens egen
// (`klassaTraktFeature`), så en yta som kartan kallar hänsyn är hänsyn här också (Övrigt, TYP 71, är det inte).

import { klassaTraktFeature } from '../traktGeometri';
import type { TraktGeometriFC } from '../objektPlats';

export type Ring = [number, number][];   // [lng, lat]
export interface YtaRing { ring: Ring; typ: 'hansyn' | 'nyckelbiotop' }
export interface Forenklad { grans: Ring[]; ytor: YtaRing[] }

function yttreRingar(g: any): Ring[] {
  const polys: any[] = g?.type === 'MultiPolygon' ? g.coordinates : g?.type === 'Polygon' ? [g.coordinates] : [];
  const ut: Ring[] = [];
  for (const p of polys) { const r = p?.[0]; if (Array.isArray(r) && r.length >= 3) ut.push(r as Ring); }
  return ut;
}

export function forenklaGeometri(fc: TraktGeometriFC | null | undefined): Forenklad {
  const grans: Ring[] = [];
  const ytor: YtaRing[] = [];
  for (const f of fc?.features ?? []) {
    const k = klassaTraktFeature(f?.properties).kategori;
    if (k === 'traktdel') grans.push(...yttreRingar(f?.geometry));
    else if (k === 'hansyn' || k === 'nyckelbiotop') for (const r of yttreRingar(f?.geometry)) ytor.push({ ring: r, typ: k });
  }
  return { grans, ytor };
}

/** Mitten av alla gränsringar (medel av hörnen) — startpunkt för simuleringen. null = ingen gräns. */
export function mittAv(r: Ring[]): { lat: number; lng: number } | null {
  let n = 0, la = 0, lo = 0;
  for (const ring of r) for (const [x, y] of ring) { lo += x; la += y; n++; }
  return n ? { lat: la / n, lng: lo / n } : null;
}
