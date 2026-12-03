'use client';

// Avståndet på larm- och fastighetskortet visas i STEG och uppdateras av kortet självt — inte av sidan (2026-12-03, #1310).
//
// Förut låg meterna i larmets state (och fastighetskortets), så sidan renderade om vid varje fix så länge något larm låg inom 40–50 m. Nu ändrar ett nytt avstånd inget i sidans state: kortet
// räknar sitt eget avstånd ur positionen (`useLarmAvstand`), visar det i steg och renderar bara sig självt när steget ändras. Sidan väcks bara när kortet kommer eller går.
//
// STEG: närmare än 20 m hela meter (där varje meter räknas), längre bort var 5:e meter (ingen läser av 38 m mot 37 m).

import { createContext, useContext } from 'react';
import { skapaGpsLive, type GpsLive } from '../gpsLive';
import { useGpsAvledd } from '../hooks/useGpsLive';

export const AVSTAND_STEG_NARA_M = 20;
export const AVSTAND_STEG_LANGT_M = 5;

/** Avståndet som visas: hela meter under 20 m, annars närmaste 5-tal. */
export function stegaAvstand(d: number): number {
  if (!Number.isFinite(d)) return d;
  if (d < AVSTAND_STEG_NARA_M) return Math.max(0, Math.round(d));
  return Math.round(d / AVSTAND_STEG_LANGT_M) * AVSTAND_STEG_LANGT_M;
}

/** Var ett kort hämtar sitt avstånd: GPS-butiken och en funktion som ger det råa avståndet (m) till ett larmobjekt, eller null. */
export interface LarmAvstandKalla {
  gps: GpsLive;
  hamta: (id: string) => number | null;
}

export const LarmAvstandContext = createContext<LarmAvstandKalla | null>(null);

const UTAN_GPS = skapaGpsLive();

/** Ett avstånd i steg som kortet själv håller aktuellt: `hamta` ger det råa avståndet (m) vid varje fix; saknas den (tester, andra sidor) visas `reserv`. Renderar bara om när steget ändras. */
export function useStegatAvstand(gps: GpsLive | null | undefined, hamta: (() => number | null) | null | undefined, reserv: number | null): number | null {
  return useGpsAvledd(gps ?? UTAN_GPS, () => {
    const d = hamta ? hamta() : null;
    const v = d ?? reserv;
    return v == null || !Number.isFinite(v) ? null : stegaAvstand(v);
  });
}

/** Avståndet för ett larmobjekt i steg (kortets egen uppdatering, via sammanhanget som sidan ger). */
export function useLarmAvstand(id: string, reserv: number | null): number | null {
  const k = useContext(LarmAvstandContext);
  return useStegatAvstand(k?.gps, k ? () => k.hamta(id) : null, reserv);
}
