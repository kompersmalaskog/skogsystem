'use client';
// /uppfoljning = master-vyn. Menyn bor i ramens aside (UppfoljningRam); den här sidan är BARA
// högra halvan på stor skärm. Innan man valt en trakt visar den "Ligger i skogen" — tid och
// väder för alla trakter som ligger eller skördas (Martin 2026-12-06: inget objekt ska visas
// där, och det ska inte vara produktion). På smal skärm göms halvan av ramen; då renderas
// ingenting här, så listan och vädret inte hämtas för något som inte syns.
import { useMatchMedia } from '@/lib/hooks/useMatchMedia';
import ISkogenInnehall from './i-skogen/ISkogenInnehall';

/** Samma gräns som ramen (UppfoljningRam FRAN_PX). */
export const HOGER_FRAN_PX = 1100;

export default function UppfoljningPage() {
  const bred = useMatchMedia(`(min-width: ${HOGER_FRAN_PX}px)`);
  if (!bred) return null;
  return <ISkogenInnehall tillbaka={false} />;
}
