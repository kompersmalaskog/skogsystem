// Flyttad ur components/planering/PlannerKarna.tsx (uppdelningen, steg 2A) — ordagrant, ingen ändring av innehållet.

// Innehålls-hash för en markör (typ + kommentar). Kvittens lagrar hashen; ändras innehållet skiljer
// hashen → symbolen återuppstår OKVITTERAD. djb2 → base36 (kort, deterministisk, ingen krypto behövs).
export function markerInnehallHash(m: { type?: string; comment?: string }): string {
  const s = `${m.type ?? ''}|${m.comment ?? ''}`;
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

// iOS installerad PWA (hemskärm-app) kräver en RIKTIG användargest för geolocation-prompten —
// samma familj som DeviceOrientation-kompassen (#313). Auto-anrop vid mount avfärdas TYST (ingen
// dialog, ingen Plats-rad). Detektera så vi kan dröja auto-anropet tills föraren tryckt "Aktivera
// plats". Desktop och Safari-flik har inte kravet → returnerar false där (auto funkar).
export function isIOSStandalonePWA(): boolean {
  try {
    if (typeof navigator === 'undefined' || typeof window === 'undefined') return false;
    const ua = navigator.userAgent || '';
    const iOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && (navigator as any).maxTouchPoints > 1);
    const standalone = (navigator as any).standalone === true || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
    return iOS && !!standalone;
  } catch { return false; }
}

// Avstånd i meter mellan två punkter (haversine). Flyttad ur PlannerPage (steg 2B-3) — ordagrant.
export function haversineM(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
