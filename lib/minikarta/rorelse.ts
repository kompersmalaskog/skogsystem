// Minikarta: kör eller står still? En liten tillståndsmaskin med fördröjning åt båda håll, så att ett kort stopp (grip, vändning, ett träd som ska fällas)
// inte får fönstret att blinka. Ren — tiden kommer in som argument. Värdena är FÖRSLAG som testet ska pröva i hytten.

export const RORELSE = {
  /** Över denna fart (km/h) räknas maskinen som körande. Under är den stilla (GPS-brus vid stillastående ger 0,2–0,6 km/h). */
  korFartKmh: 1,
  /** Så länge måste maskinen köra innan "kör" gäller (undviker att ett rullningssteg tänder kartan). */
  korTidMs: 5_000,
  /** Så länge måste maskinen stå still innan "står still" gäller (ett kort stopp krymper inte kartan). */
  stillTidMs: 20_000,
};
export type RorelseParam = typeof RORELSE;
export type Lage = 'kor' | 'still';
export interface RorelseState { lage: Lage; /** vad som håller på att ta över, och sedan när (ms) */ kandidat: Lage | null; sedan: number }

export const nyRorelse = (lage: Lage = 'kor', nu = 0): RorelseState => ({ lage, kandidat: null, sedan: nu });

/** Ett steg per GPS-fix. fartKmh null (okänd fart) ändrar ingenting — vi gissar aldrig. */
export function stegaRorelse(s: RorelseState, fartKmh: number | null, nu: number, p: RorelseParam = RORELSE): RorelseState {
  if (fartKmh == null || !Number.isFinite(fartKmh)) return s;
  const vill: Lage = fartKmh > p.korFartKmh ? 'kor' : 'still';
  if (vill === s.lage) return s.kandidat === null ? s : { ...s, kandidat: null };
  if (s.kandidat !== vill) return { ...s, kandidat: vill, sedan: nu };
  if (nu - s.sedan >= (vill === 'kor' ? p.korTidMs : p.stillTidMs)) return { lage: vill, kandidat: null, sedan: nu };
  return s;
}
