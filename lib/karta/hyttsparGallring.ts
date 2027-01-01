// Flyttad ur components/planering/PlannerKarna.tsx (uppdelningen, steg 2A) — ordagrant, ingen ändring av innehållet.

// HYTTSPÅR avsluts-skydd: ett långt glapp utan punkter (skärmlås/bakgrund, t.ex. hemresan) följt av en
// punkt LÅNGT bort är inte en kontinuerlig del av arbetet. GPS-vakten (#398) släpper ändå in den för att
// stora Δt ger låg beräknad hastighet. Tröskel: glapp > 20 min OCH hopp > 1,5 km → försegla spåret vid
// sista giltiga punkten och kasta hopp-punkten. Kort glapp eller nära återkomst (samma trakt) rör vi inte.
export const HYTTSPAR_MAX_GAP_MS = 20 * 60 * 1000;   // 20 min utan accepterad punkt = loggningen tystnade
export const HYTTSPAR_MAX_RESUME_M = 1500;           // + hopp längre än så = annan plats, inte arbetsforts.

// HYTTSPÅR: RDP-gallring av ett körspår ({lat,lng,tid}) — perp-avstånd i meter via lokal planprojektion.
// Håller den SPARADE arrayen liten över ett helt skift (billiga skrivningar); behåller tid + ändpunkter.
export function rdpThin(pts: { lat: number; lng: number; tid: string }[], epsM: number): { lat: number; lng: number; tid: string }[] {
  if (pts.length < 3) return pts;
  const rad = Math.PI / 180, R = 6371000, cosLat = Math.cos(pts[0].lat * rad);
  const X = (p: { lat: number; lng: number }) => p.lng * rad * R * cosLat;
  const Y = (p: { lat: number; lng: number }) => p.lat * rad * R;
  const keep = new Array(pts.length).fill(false);
  keep[0] = keep[pts.length - 1] = true;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    if (b <= a + 1) continue;
    const ax = X(pts[a]), ay = Y(pts[a]), bx = X(pts[b]), by = Y(pts[b]);
    const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
    let maxD = -1, maxI = -1;
    for (let i = a + 1; i < b; i++) {
      const px = X(pts[i]), py = Y(pts[i]);
      let t = len2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
      t = Math.max(0, Math.min(1, t));
      const cx = ax + t * dx, cy = ay + t * dy;
      const d = Math.hypot(px - cx, py - cy);
      if (d > maxD) { maxD = d; maxI = i; }
    }
    if (maxD > epsM && maxI > 0) { keep[maxI] = true; stack.push([a, maxI], [maxI, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
