// "Så kördes trakten" (skiss tavla 4): vad skördaren och skotaren gjorde,
// dag för dag, bredvid vädret. Svarar på frågan som kommer så fort rundan
// hittat något dåligt: var det maskinen, föraren eller vädret?
//
// BARA FAKTA, INGA SLUTSATSER. Vyn säger aldrig "skotaren körde i regn" eller
// liknande - den visar volymen och vädret på samma rad och låter den som läser
// dra slutsatsen. Samma regel som skotningsrapporten och Färgspråket.
//
// KÄLLOR, var för sig, aldrig joinade:
//   - skördat per dag: fakt_produktion (volym_m3sub)
//   - skotat per dag: helikopter_lass (Opti OCH appens lass, aldrig dubbelt)
//   - vädret: rundans sparade väder (egenkontroll.vader, ERA5, hämtat en gång).
//     Där vädret inte sparades står "–", aldrig en gissning.
// Objektets nummer = objektIds (VO + extra nummer + dim_objekt_id + maskin-
// objekt med samma VO), samma som Objektöversikten.

import type { VaderSnapshot } from './egenkontrollvader';

export type KorningDygn = { datum: string; maskin_id: string; volym: number };

export type KorningRoll = {
  roll: 'skordare' | 'skotare';
  /** Maskinernas namn, flest m³ först. */
  maskiner: string[];
  /** Summan av de avrundade dagarna, så den går att räkna ihop. */
  m3: number;
  dagar: number;
};

export type KorningDag = {
  datum: string;
  /** Avrundat till hela m³. 0 = ingen körning den dagen. */
  skord: number;
  skot: number;
  /** null = vädret sparades inte för den dagen. */
  nederbord: number | null;
  minTemp: number | null;
  harVader: boolean;
};

export type Korning = {
  fran: string;
  till: string;
  roller: KorningRoll[];
  dagar: KorningDag[];
  /** Största dagen (m³), för stapelns skala. Minst 1. */
  maxDag: number;
  /** Bara dagar med körning visas när perioden är längre än så här. */
  baraKordaDagar: boolean;
};

/** En lång period (t.ex. skördat i juli, skotat i december) visar bara dagarna med körning. */
export const MAX_KALENDERDAGAR = 31;

function dagarMellan(fran: string, till: string): string[] {
  const ut: string[] = [];
  const d = new Date(`${fran}T00:00:00Z`);
  const slut = new Date(`${till}T00:00:00Z`).getTime();
  while (d.getTime() <= slut && ut.length < 400) {
    ut.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return ut;
}

function perDag(rader: readonly KorningDygn[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const r of rader) {
    if (!r.datum || !Number.isFinite(r.volym)) continue;
    m.set(r.datum, (m.get(r.datum) ?? 0) + r.volym);
  }
  // Avrunda per dag EN gång, så att summan är summan av det som visas.
  for (const [k, v] of m) m.set(k, Math.round(v));
  return m;
}

function roll(rollNamn: 'skordare' | 'skotare', rader: readonly KorningDygn[], dag: Map<string, number>, namn: ReadonlyMap<string, string>): KorningRoll | null {
  const kordaDagar = [...dag.entries()].filter(([, v]) => v > 0);
  if (kordaDagar.length === 0) return null;
  const perMaskin = new Map<string, number>();
  for (const r of rader) perMaskin.set(r.maskin_id, (perMaskin.get(r.maskin_id) ?? 0) + (Number.isFinite(r.volym) ? r.volym : 0));
  const maskiner = [...perMaskin.entries()]
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => namn.get(id) ?? 'Okänd maskin');
  return {
    roll: rollNamn,
    maskiner: [...new Set(maskiner)],
    m3: kordaDagar.reduce((s, [, v]) => s + v, 0),
    dagar: kordaDagar.length,
  };
}

/** Ren funktion: bygger vyn. null = ingen maskin har kört på trakten. */
export function byggKorning(
  skordat: readonly KorningDygn[],
  skotat: readonly KorningDygn[],
  namn: ReadonlyMap<string, string>,
  vader: VaderSnapshot | null,
): Korning | null {
  const skordDag = perDag(skordat);
  const skotDag = perDag(skotat);
  const roller = [roll('skordare', skordat, skordDag, namn), roll('skotare', skotat, skotDag, namn)]
    .filter((r): r is KorningRoll => r !== null);
  if (roller.length === 0) return null;

  const korda = [...new Set([...skordDag.keys(), ...skotDag.keys()])]
    .filter((d) => (skordDag.get(d) ?? 0) > 0 || (skotDag.get(d) ?? 0) > 0)
    .sort();
  const fran = korda[0];
  const till = korda[korda.length - 1];
  const kalender = dagarMellan(fran, till);
  const baraKordaDagar = kalender.length > MAX_KALENDERDAGAR;
  const datum = baraKordaDagar ? korda : kalender;

  const vaderDag = new Map((vader?.status === 'ok' ? vader.dygn : []).map((d) => [d.datum, d]));
  const dagar: KorningDag[] = datum.map((d) => {
    const v = vaderDag.get(d);
    return {
      datum: d,
      skord: skordDag.get(d) ?? 0,
      skot: skotDag.get(d) ?? 0,
      nederbord: v?.nederbord_mm ?? null,
      minTemp: v?.min_temp ?? null,
      harVader: !!v,
    };
  });

  return {
    fran,
    till,
    roller,
    dagar,
    maxDag: Math.max(1, ...dagar.map((d) => Math.max(d.skord, d.skot))),
    baraKordaDagar,
  };
}

const VECKODAG = ['sön', 'mån', 'tis', 'ons', 'tor', 'fre', 'lör'];

/** "mån 3" */
export function dagEtikett(datum: string): string {
  const d = new Date(`${datum}T12:00:00Z`);
  return `${VECKODAG[d.getUTCDay()]} ${d.getUTCDate()}`;
}

/** "Regn 6 mm", "Uppehåll" (under 1 mm), "–" när vädret saknas. */
export function vaderText(d: KorningDag): string {
  if (!d.harVader || d.nederbord == null) return '–';
  const mm = Math.round(d.nederbord);
  return mm >= 1 ? `Regn ${mm} mm` : 'Uppehåll';
}

/** "−2°", "+3°", null när temperaturen saknas. */
export function tempText(d: KorningDag): string | null {
  if (!d.harVader || d.minTemp == null) return null;
  const t = Math.round(d.minTemp);
  return t < 0 ? `−${Math.abs(t)}°` : t > 0 ? `+${t}°` : '0°';
}

export function dagarText(n: number): string {
  return n === 1 ? '1 dag' : `${n} dagar`;
}
