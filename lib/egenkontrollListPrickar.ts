// Egenkontrollens lista som prickar på kartan — samma prickar, lager och tryck som planeringsvyns objektlista (lib/objektKarta,
// lib/hooks/useObjektPrickar). Ren funktion: vilka objekt som ritas och med vilken färg. Sidan (app/egenkontroll/page.tsx) äger listan.
//
//   Vit   = månadens stickprov som inte är klart (det du ska göra) — vinner namnplatsen.
//   Grå   = påbörjade och övriga objekt som kan startas.
//   Ihålig grå ring = klar runda.
//
// Kartan visar det LISTAN visar: huvudlistan = månaden + påbörjade + övriga (klara ligger bakom sin rad och ritas inte där), underlistorna
// bara sina rader. Objekt utan koordinat finns bara i listan. `nyckel` byter när mängden byter, så kameran passas om (useObjektPrickar).

import type { KartPrick, PrickFarg } from './objektKarta';

export interface ListRadPrick {
  objekt_id: string;
  namn: string;
  lat: number | null;
  lng: number | null;
  rundstatus: string;
}

export type ListVy = 'huvud' | 'paborjade' | 'klara' | 'annat';

export interface ListKategorier<R extends ListRadPrick> {
  manad: readonly R[];
  paborjade: readonly R[];
  klara: readonly R[];
}

const harPos = (r: ListRadPrick): r is ListRadPrick & { lat: number; lng: number } =>
  typeof r.lat === 'number' && typeof r.lng === 'number' && Number.isFinite(r.lat) && Number.isFinite(r.lng);

export function egenkontrollPrickar<R extends ListRadPrick>(vy: ListVy, kat: ListKategorier<R>, annat: readonly R[]): { prickar: KartPrick[]; nyckel: string } {
  const ut: KartPrick[] = [];
  const sett = new Set<string>();
  const lagg = (r: R, farg: PrickFarg, prio: number) => {
    if (!harPos(r) || sett.has(r.objekt_id)) return;
    sett.add(r.objekt_id);
    ut.push({ id: r.objekt_id, namn: (r.namn ?? '').trim() || 'Namnlöst objekt', lat: r.lat, lng: r.lng, farg, har: false, prio });
  };
  const fargFor = (r: R, manad: boolean): PrickFarg => (r.rundstatus === 'klar' ? 'ihalig' : manad ? 'vit' : 'gra');

  if (vy === 'huvud') {
    for (const r of kat.manad) lagg(r, fargFor(r, true), r.rundstatus === 'klar' ? 3 : 0);
    for (const r of kat.paborjade) lagg(r, 'gra', 1);
    for (const r of annat) lagg(r, 'gra', 2);
  } else if (vy === 'paborjade') {
    for (const r of kat.paborjade) lagg(r, 'gra', 1);
  } else if (vy === 'klara') {
    for (const r of kat.klara) lagg(r, 'ihalig', 3);
  } else {
    for (const r of annat) lagg(r, 'gra', 2);
  }
  return { prickar: ut, nyckel: `${vy}:${ut.map((p) => p.id).sort().join(',')}` };
}
