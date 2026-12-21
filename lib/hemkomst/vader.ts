// Farligt väder på klockan (säker hemkomst): hård vind och åska där klockan står, bara medan man är ute i skogen.
// Källa: Open-Meteos prognos för klockans punkt (byar 10 m, vädertyp). Det är en MODELL, inte en mätning, och klockan säger det:
// "Byar 19 m/s nu" betyder prognosens byar för den här timmen, och åska heter "Risk för åska", aldrig "Blixt 6 km bort".
// SMHI:s öppna blixtdata kom inte i fråga: den läggs ut per dygn i efterhand (2026-12-21 var senaste dagen den 20:e) — för sent för en varning.
//
// Regler (Martin 2026-12-21: vind 15 m/s, åska):
//  - Hård vind  = byarna når VIND_HARD_MS den här timmen.
//  - Blåsigt idag = byarna når VIND_HARD_MS senare idag (resten av dagen), men inte nu. Visas bara när Farligt jobb startar.
//  - Åska      = vädertyp 95/96/99 den här eller nästa timme.
// Åska går före vind. Ett läsfel är null — klockan säger då ingenting, aldrig "inget farligt väder".

export const VIND_HARD_MS = 15;
/** Vädertyperna (WMO) som betyder åska: 95 åska, 96/99 åska med hagel. */
export const ASKA_KODER: readonly number[] = [95, 96, 99];
/** En varning sägs igen bara om byarna blivit så här mycket värre sedan sist. */
export const VARRE_MS = 3;

export type Prognos = {
  /** Timmarna i svensk tid, "2026-12-21T14:00", samma längd som byar och kod. */
  tider: string[];
  byar: (number | null)[];
  kod: (number | null)[];
};

export type FarligtVader =
  | { lage: 'lugnt' }
  | { lage: 'blasigt'; byarMax: number; fran: string; till: string }
  | { lage: 'hard_vind'; byarNu: number; byarMax: number; fran: string; till: string }
  | { lage: 'aska'; fran: string };

/** Svensk timme "YYYY-MM-DDTHH:00" för ett ögonblick. */
export function svenskTimme(nuMs: number): string {
  const d = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Stockholm', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(nuMs));
  const v = (t: string) => d.find(p => p.type === t)?.value ?? '';
  return `${v('year')}-${v('month')}-${v('day')}T${v('hour')}:00`;
}

const klock = (tid: string) => tid.slice(11, 16);

export function farligtVader(p: Prognos, nuMs: number): FarligtVader {
  const nu = svenskTimme(nuMs);
  const i = p.tider.indexOf(nu);
  if (i < 0) return { lage: 'lugnt' };
  const dag = nu.slice(0, 10);

  for (const j of [i, i + 1]) {
    const k = p.kod[j];
    if (k != null && ASKA_KODER.includes(k) && p.tider[j]?.startsWith(dag)) return { lage: 'aska', fran: klock(p.tider[j]) };
  }

  // Resten av dagen från den här timmen: värsta byarna och det sammanhängande fönstret runt dem över gränsen.
  let max = -1, iMax = -1;
  for (let j = i; j < p.tider.length && p.tider[j].startsWith(dag); j++) {
    const b = p.byar[j];
    if (b != null && b > max) { max = b; iMax = j; }
  }
  if (iMax < 0 || max < VIND_HARD_MS) return { lage: 'lugnt' };
  let a = iMax, b = iMax;
  while (a - 1 >= i && (p.byar[a - 1] ?? 0) >= VIND_HARD_MS) a--;
  while (b + 1 < p.tider.length && p.tider[b + 1].startsWith(dag) && (p.byar[b + 1] ?? 0) >= VIND_HARD_MS) b++;
  // "till" = slutet på sista timmen över gränsen.
  const tillTim = Number(p.tider[b].slice(11, 13)) + 1;
  const till = `${String(tillTim).padStart(2, '0')}:00`;
  const byarMax = Math.round(max);
  const nuByar = p.byar[i];
  if (nuByar != null && nuByar >= VIND_HARD_MS) {
    return { lage: 'hard_vind', byarNu: Math.round(nuByar), byarMax, fran: klock(p.tider[a]), till };
  }
  return { lage: 'blasigt', byarMax, fran: klock(p.tider[a]), till };
}

/** Hur allvarligt: lugnt 0, blåsigt 1, hård vind 2, åska 3. */
export const niva = (v: FarligtVader): number => ({ lugnt: 0, blasigt: 1, hard_vind: 2, aska: 3 })[v.lage];

/** Open-Meteos svar → Prognos. null = svaret går inte att läsa. */
export function lasPrognos(j: unknown): Prognos | null {
  const h = (j as { hourly?: { time?: unknown; wind_gusts_10m?: unknown; weather_code?: unknown } } | null)?.hourly;
  if (!h || !Array.isArray(h.time) || !Array.isArray(h.wind_gusts_10m) || !Array.isArray(h.weather_code)) return null;
  if (h.time.length !== h.wind_gusts_10m.length || h.time.length !== h.weather_code.length) return null;
  const tal = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : null);
  return {
    tider: h.time.map(String),
    byar: h.wind_gusts_10m.map(tal),
    kod: h.weather_code.map(tal),
  };
}

export const prognosUrl = (lat: number, lng: number): string =>
  'https://api.open-meteo.com/v1/forecast'
  + `?latitude=${lat.toFixed(3)}&longitude=${lng.toFixed(3)}`
  + '&hourly=wind_gusts_10m,weather_code&wind_speed_unit=ms&timezone=Europe%2FStockholm&forecast_days=2';
