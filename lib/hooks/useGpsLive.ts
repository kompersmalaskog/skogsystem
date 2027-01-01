'use client';

// Hooks ovanpå lib/gpsLive: det som beror på GPS-positionen prenumererar på butiken i stället för att få positionen som render-värde.
// Sidan (components/planering/PlannerKarna.tsx) renderas alltså INTE om av en fix — bara av det som verkligen ändras.

import { useEffect, useReducer, useRef, type DependencyList } from 'react';
import type { GpsLive } from '../gpsLive';

type Stad = void | (() => void);

/**
 * Som `useEffect(effect, deps)`, men effekten körs OCKSÅ vid varje GPS-fix (efter varje `gps.satt`), utan att sidan renderas om.
 *  • Effekten läser positionen med `gps.pos()` när den körs — aldrig ur ett värde fångat vid renderingen.
 *  • Städfunktionen som effekten returnerar körs före nästa körning och när deps byts / sidan avmonteras, som vanligt.
 *  • Effekten använder den SENASTE renderingens stängning (`ref`): det den ser av övrigt state är därför minst lika färskt som när positionen var render-state.
 */
export function useGpsEffekt(gps: GpsLive, effekt: () => Stad, deps: DependencyList): void {
  const ref = useRef(effekt);
  ref.current = effekt;
  useEffect(() => {
    let stad: Stad = ref.current();
    const av = gps.prenumerera(() => {
      try { if (typeof stad === 'function') stad(); } catch (e) { console.error('[useGpsEffekt] städning kastade:', e); }
      stad = undefined;
      try { stad = ref.current(); } catch (e) { console.error('[useGpsEffekt] effekt kastade:', e); }
    });
    return () => { av(); if (typeof stad === 'function') stad(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gps, ...deps]);
}

/**
 * Ett värde som beror på positionen och som sidan VISAR eller använder när den ändå renderas (ett larmkort, en rad, ett läge). Beräknas vid varje rendering (med positionen ur
 * butiken) och när en fix kommer; sidan renderas om BARA när resultatet skiljer sig från förra (`lika`). Utan `lika` jämförs med `Object.is`.
 *
 * Skriv `berakna` rent: den körs vid varje fix. Ett tungt värde som bara ändras ibland ska ha en billig nyckel i `lika` (t.ex. id + avrundat avstånd).
 */
export function useGpsAvledd<T>(gps: GpsLive, berakna: () => T, lika: (a: T, b: T) => boolean = Object.is): T {
  const beraknaRef = useRef(berakna);
  beraknaRef.current = berakna;
  const likaRef = useRef(lika);
  likaRef.current = lika;
  const [, tvinga] = useReducer((n: number) => n + 1, 0);
  const senast = useRef<{ v: T } | null>(null);
  const nu = berakna();
  // Vid en vanlig rendering: behåll förra objektet om innehållet är lika (stabil identitet till hooks och effekter nedströms).
  const v = senast.current && lika(senast.current.v, nu) ? senast.current.v : nu;
  senast.current = { v };
  useEffect(() => gps.prenumerera(() => {
    let ny: T;
    try { ny = beraknaRef.current(); } catch (e) { console.error('[useGpsAvledd] kastade:', e); return; }
    if (!senast.current || !likaRef.current(senast.current.v, ny)) tvinga();
  }), [gps]);
  return v;
}
