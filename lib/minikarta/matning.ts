// Minikarta (TESTSIDA): vad ritningen kostar. Webbläsaren ger ingen CPU-siffra per sida, så vi mäter det vi själva styr: hur ofta vi ritar och hur lång tid
// varje ritning tar på huvudtråden, separat med och utan flygfoto. Det är en UNDRE gräns (rasterisering och komposition sker utanför) — jämför med
// Chromes aktivitetshanterare (Skift+Esc) för helheten.

export interface Ritning { t: number; ms: number; flyg: boolean }
export interface Matning { ritningar: Ritning[]; start: number }
export const SPARA_MS = 10 * 60_000;

export const nyMatning = (nu: number): Matning => ({ ritningar: [], start: nu });

export function laggRitning(m: Matning, r: Ritning): void {
  m.ritningar.push(r);
  const grans = r.t - SPARA_MS;
  let i = 0;
  while (i < m.ritningar.length && m.ritningar[i].t < grans) i++;
  if (i > 0) m.ritningar.splice(0, i);
}

export interface Sammanfattning { antal: number; medelMs: number; maxMs: number; /** summa ritningstid / fönstret, i procent av EN kärna */ andelProcent: number }

/** Sammanfatta ritningarna i fönstret [nu - fonsterMs, nu]; `flyg` = bara med/utan flygfoto, null = alla. */
export function sammanfatta(m: Matning, nu: number, fonsterMs = 60_000, flyg: boolean | null = null): Sammanfattning {
  const v = m.ritningar.filter((r) => r.t >= nu - fonsterMs && r.t <= nu && (flyg === null || r.flyg === flyg));
  if (!v.length) return { antal: 0, medelMs: 0, maxMs: 0, andelProcent: 0 };
  const summa = v.reduce((a, r) => a + r.ms, 0);
  return { antal: v.length, medelMs: summa / v.length, maxMs: Math.max(...v.map((r) => r.ms)), andelProcent: (summa / fonsterMs) * 100 };
}

export const rund = (n: number, d = 1): string => (Math.round(n * 10 ** d) / 10 ** d).toString().replace('.', ',');
export const sekText = (ms: number): string => { const s = Math.round(ms / 1000); return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`; };

export function sammanfattningText(s: Sammanfattning): string {
  return s.antal ? `${s.antal} ritn · medel ${rund(s.medelMs)} ms · max ${rund(s.maxMs)} ms · ${rund(s.andelProcent, 2)} % av en kärna` : 'inga ritningar';
}
