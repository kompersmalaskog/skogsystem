// Minikarta (TESTSIDA): simulerad körning längs traktgränsen (eller en cirkel när geometri saknas). Läget beräknas ur KLOCKAN, inte ur antal tick —
// ett strypt tick (dolt fönster) ger ändå rätt position när nästa kommer, så strypningen syns som glapp i loggen och inte som en maskin som stannat.

import { franLokal, riktning, tillLokal, type LatLng } from './projektion';
import type { Ring } from './forenkla';

export interface SimBana { mitt: LatLng; pts: LatLng[]; kum: number[]; langd: number }

/** Bana ur första ringen (sluten slinga) — eller en cirkel med radie 60 m runt `reservMitt`. */
export function byggBana(ringar: Ring[], reservMitt: LatLng): SimBana {
  let pts: LatLng[];
  if (ringar[0] && ringar[0].length >= 3) {
    pts = ringar[0].map(([lng, lat]) => ({ lat, lng }));
  } else {
    pts = Array.from({ length: 48 }, (_, i) => franLokal(reservMitt, { x: 60 * Math.cos((i / 48) * 2 * Math.PI), y: 60 * Math.sin((i / 48) * 2 * Math.PI) }));
  }
  const first = pts[0];
  if (pts[pts.length - 1].lat !== first.lat || pts[pts.length - 1].lng !== first.lng) pts = [...pts, first];
  const kum = [0];
  for (let i = 1; i < pts.length; i++) { const d = tillLokal(pts[i - 1], pts[i]); kum.push(kum[i - 1] + Math.hypot(d.x, d.y)); }
  return { mitt: reservMitt, pts, kum, langd: kum[kum.length - 1] };
}

export interface SimLage { pos: LatLng; kurs: number }

/** Position och kurs efter `strackaM` meter längs banan (slingar runt). */
export function simPosition(b: SimBana, strackaM: number): SimLage {
  const s = b.langd > 0 ? ((strackaM % b.langd) + b.langd) % b.langd : 0;
  let i = 1;
  while (i < b.kum.length - 1 && b.kum[i] < s) i++;
  const a = b.pts[i - 1], c = b.pts[i];
  const seg = b.kum[i] - b.kum[i - 1] || 1;
  const t = (s - b.kum[i - 1]) / seg;
  return { pos: { lat: a.lat + (c.lat - a.lat) * t, lng: a.lng + (c.lng - a.lng) * t }, kurs: riktning(a, c) };
}

/** Simulatorn: kör med `fartKmh` när `kor`, annars står den. Sträckan räknas ur klockan (varje anrop lägger till tiden sedan förra). */
export interface SimState { strackaM: number; sistaMs: number | null; kor: boolean }
export const nySim = (): SimState => ({ strackaM: 0, sistaMs: null, kor: true });
export function stegaSim(s: SimState, nu: number, fartKmh: number): SimState {
  const dt = s.sistaMs == null ? 0 : Math.max(0, Math.min(nu - s.sistaMs, 120_000)) / 1000;
  return { ...s, sistaMs: nu, strackaM: s.strackaM + (s.kor ? (fartKmh / 3.6) * dt : 0) };
}
