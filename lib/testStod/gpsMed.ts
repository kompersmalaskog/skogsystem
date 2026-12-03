// Testhjälp: en GPS-butik (lib/gpsLive) med given position. Samma position ger samma butik (identitet), så ett test som renderar om med en ny position får en ny butik —
// och effekter/hooks som beror på butiken kör om, precis som när positionen var en rad i indata.
import { skapaGpsLive, type GpsLive, type GpsLL } from '../gpsLive';

const cache = new Map<string, GpsLive>();

export function gpsMed(pos: GpsLL | null | undefined, extra?: { noggrannhet?: number | null; kurs?: number | null }): GpsLive {
  const nyckel = pos ? `${pos.lat}|${pos.lon}|${extra?.noggrannhet ?? ''}|${extra?.kurs ?? ''}` : 'ingen';
  const funnen = cache.get(nyckel);
  if (funnen) return funnen;
  const g = skapaGpsLive();
  g.satt({ pos: pos ?? null, noggrannhet: extra?.noggrannhet ?? null, kurs: extra?.kurs ?? null, fixAt: pos ? Date.now() : null });
  cache.set(nyckel, g);
  return g;
}
