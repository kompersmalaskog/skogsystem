// Testhjälp: en GPS-ström som en maskin skickar den, längs ett RIKTIGT spår (ur prod). Används av paritetstesterna för GPS-takten (lib/gpsTakt) och av mätriggen.
//
// Spåren i fixturerna är redan gallrade (en punkt var några meter) — själva 8–23 Hz-strömmen finns inte sparad någonstans. Därför KÖRS maskinen längs spårets geometri med en fart, med stopp mitt i
// (en skördare står still och fäller), och varje fix får ett brus som liknar en riktig mottagare i skog: långsam drift (AR(1)) + lite vitt brus. Allt är deterministiskt (fast frö).
//
//   hz       fixar i sekunden som kommer in i appen (Giant ~8, H8 ~23)
//   upprepa  hur många gånger varje mätning levereras (H8 via Eltima: ~3 → 23 Hz av ~7,7 Hz unika mätningar). 1 = inga dubbletter.

export interface StromFix { nu: number; lat: number; lon: number; sann: { lat: number; lon: number } }
export interface StromOpt { hz: number; upprepa?: number; fartMps?: number; korSek?: number; stoppSek?: number; driftM?: number; vittM?: number; driftSek?: number; startNu?: number; frö?: number }

const M_LAT = 1 / 111_320;

function slump(frö: number): () => number {
  let s = frö >>> 0 || 1;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}
// Normalfördelat (Box–Muller) ur en liknande slumpgenerator.
function normal(r: () => number): number { return Math.sqrt(-2 * Math.log(Math.max(1e-12, r()))) * Math.cos(2 * Math.PI * r()); }

/** Punkt längs en linje [lat,lng][] på avståndet `s` meter från början (linjen klampas). */
function langs(linje: number[][], kum: number[], s: number): { lat: number; lon: number } {
  const slut = kum[kum.length - 1];
  if (s <= 0) return { lat: linje[0][0], lon: linje[0][1] };
  if (s >= slut) return { lat: linje[linje.length - 1][0], lon: linje[linje.length - 1][1] };
  let lo = 0, hi = kum.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (kum[mid] <= s) lo = mid; else hi = mid; }
  const d = kum[hi] - kum[lo] || 1; const f = (s - kum[lo]) / d;
  return { lat: linje[lo][0] + (linje[hi][0] - linje[lo][0]) * f, lon: linje[lo][1] + (linje[hi][1] - linje[lo][1]) * f };
}

export function langdLinjeM(linje: number[][]): number { return kumulativ(linje)[linje.length - 1] ?? 0; }
function kumulativ(linje: number[][]): number[] {
  const k = [0];
  for (let i = 1; i < linje.length; i++) {
    const dy = (linje[i][0] - linje[i - 1][0]) * 111_320;
    const dx = (linje[i][1] - linje[i - 1][1]) * 111_320 * Math.cos(((linje[i][0] + linje[i - 1][0]) / 2) * Math.PI / 180);
    k.push(k[i - 1] + Math.hypot(dx, dy));
  }
  return k;
}

export function gpsStrom(linje: number[][], o: StromOpt): StromFix[] {
  const upprepa = Math.max(1, o.upprepa ?? 1);
  const fart = o.fartMps ?? 1.5;
  const kor = o.korSek ?? 40, stopp = o.stoppSek ?? 12;
  const drift = o.driftM ?? 0.7, vitt = o.vittM ?? 0.15, tau = o.driftSek ?? 1.5;
  const start = o.startNu ?? 1_700_000_000_000;
  const r = slump(o.frö ?? 1);
  const kum = kumulativ(linje);
  const slut = kum[kum.length - 1];
  const dt = 1 / o.hz;
  const uniktSteg = dt * upprepa;   // tid mellan unika mätningar
  const cos = Math.cos(linje[0][0] * Math.PI / 180);
  const ut: StromFix[] = [];
  let ex = 0, ny = 0;   // brus (m) öst/nord
  let s = 0, tid = 0, sistUnik = -1e9;
  let senaste: StromFix | null = null;
  const cykel = kor + stopp;
  for (let i = 0; s < slut && i < 2_000_000; i++) {
    const t = i * dt; tid = t;
    // hur långt maskinen kommit: kör `kor` sekunder med `fart`, står `stopp` sekunder
    const c = Math.floor(t / cykel), inom = t - c * cykel;
    s = c * kor * fart + Math.min(inom, kor) * fart;
    if (t - sistUnik >= uniktSteg - 1e-9 || !senaste) {
      sistUnik = t;
      const a = Math.exp(-uniktSteg / tau), sd = drift * Math.sqrt(1 - a * a);
      ex = a * ex + sd * normal(r); ny = a * ny + sd * normal(r);
      const sann = langs(linje, kum, Math.min(s, slut));
      const lat = sann.lat + (ny + vitt * normal(r)) * M_LAT;
      const lon = sann.lon + (ex + vitt * normal(r)) * M_LAT / cos;
      senaste = { nu: Math.round(start + t * 1000), lat, lon, sann };
      ut.push(senaste);
    } else {
      // Dubblett: SAMMA mätning levererad igen (samma position), men tiden är ny.
      ut.push({ nu: Math.round(start + t * 1000), lat: senaste.lat, lon: senaste.lon, sann: senaste.sann });
    }
  }
  void tid;
  return ut;
}
