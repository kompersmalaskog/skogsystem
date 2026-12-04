// VAR UPPSTOD DET? (skiss tavla 11, 2026-12-04, Martin: "kör på").
// Ett Dåligt foto i egenkontrollen frågar efter orsaken: planeringen, inköpet (Vidas underlag), skördaren, skotaren, eller vädret/annat.
// Flera val går. Appen FÖRESLÅR utifrån vad fotot gäller och vad den vet om platsen — föraren godkänner eller ändrar. När ett tiotal trakter
// har orsaker går det att se mönstren (tavla 12–13, inte byggt).
//
// Fakta om platsen (vilken maskin körde här, vem körde, regnet dagen innan) räknas av SERVERN (egenkontroll_orsak_kontext) och sparas på raden
// av databasen — appen visar dem bara. Saknas något står det inte, aldrig en gissning.
//
// RENT — ingen React, ingen databas.

import type { ObservationTyp } from './egenkontrollObservation';

export const ORSAKER = ['planering', 'inkop', 'skordare', 'skotare', 'vader_annat'] as const;
export type Orsak = (typeof ORSAKER)[number];

export const ORSAK_ETIKETT: Record<Orsak, string> = {
  planering: 'Planeringen',
  inkop: 'Inköpet',
  skordare: 'Skördaren',
  skotare: 'Skotaren',
  vader_annat: 'Vädret eller annat',
};

/** En rad under valet, så att ordet inte behöver gissas. */
export const ORSAK_UNDER: Record<Orsak, string> = {
  planering: 'Vägar, avlägg, markeringar',
  inkop: 'Vidas underlag',
  skordare: 'Fällning, kapning, upplägg',
  skotare: 'Körning, lastning, avlägg',
  vader_annat: 'Regn, tjäle, något annat',
};

export const ATGARD_MAX = 280;

/** Över så här mycket regn dagen innan föreslås vädret. 10 mm = ett riktigt regn, inte ett stänk. */
export const REGN_FORESLA_MM = 10;

/** Det servern vet om platsen. Samma form som egenkontroll_orsak_kontext() och kolumnen kontext. */
export type OrsakKontext = {
  maskiner: { roll: 'skordare' | 'skotare'; maskin_id: string; namn: string | null; forare: string | null; datum: string }[];
  regn: { datum: string; mm: number } | null;
};

/** Vilken roll som brukar orsaka det fotot gäller. Bara där det är rimligt — gränser och annat har ingen. */
const ROLL_FOR_TYP: Partial<Record<ObservationTyp, 'skordare' | 'skotare'>> = {
  korspar: 'skotare',
  stubbhojd: 'skordare',
  upplagg: 'skordare',
  toppar: 'skordare',
  risning: 'skordare',
  avlagg: 'skotare',
  hansyn: 'skordare',
};

/**
 * Förslaget, i ORSAKER-ordning. Rollen ur fotots ämne; vädret när det regnat minst REGN_FORESLA_MM dagen innan och fotot gäller marken
 * (körspår, risning). Gränser föreslår planeringen (gränsen sattes av planeraren). Annat föreslår inget.
 */
export function foreslaOrsaker(typ: ObservationTyp | null, kontext: OrsakKontext | null): Orsak[] {
  if (!typ) return [];
  const ut = new Set<Orsak>();
  const roll = ROLL_FOR_TYP[typ];
  if (roll) ut.add(roll);
  if (typ === 'grans') ut.add('planering');
  if ((typ === 'korspar' || typ === 'risning') && kontext?.regn && kontext.regn.mm >= REGN_FORESLA_MM) ut.add('vader_annat');
  return ORSAKER.filter((o) => ut.has(o));
}

const MANAD = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
function datumText(iso: string): string {
  const [, m, d] = iso.split('-').map(Number);
  return m && d ? `${d} ${MANAD[m - 1]}` : iso;
}

/** Raderna på bildens kort: "18 mm regn dagen innan", "Elefant 26 · Daniel · 6 nov". Inget = tom lista. */
export function kontextRader(k: OrsakKontext | null): string[] {
  if (!k) return [];
  const rader: string[] = [];
  if (k.regn) rader.push(k.regn.mm < 0.5 ? 'Inget regn dagen innan' : `${Math.round(k.regn.mm)} mm regn dagen innan`);
  for (const m of k.maskiner) rader.push([m.namn ?? 'Okänd maskin', m.forare, datumText(m.datum)].filter(Boolean).join(' · '));
  return rader;
}

export function vaxlaOrsak(valda: readonly Orsak[], o: Orsak): Orsak[] {
  const s = new Set(valda);
  if (s.has(o)) s.delete(o); else s.add(o);
  return ORSAKER.filter((x) => s.has(x));
}

/** "Vad ändrar vi …": en rad, kapad, tom = null. */
export function rensaAtgard(t: string): string {
  return t.replace(/\s+/g, ' ').slice(0, ATGARD_MAX);
}

/** Det servern svarar — tolkas försiktigt; allt som inte ser rätt ut blir null. */
export function lasKontext(v: unknown): OrsakKontext | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as { maskiner?: unknown; regn?: unknown };
  const maskiner = Array.isArray(o.maskiner)
    ? o.maskiner.flatMap((m) => {
        const x = m as Record<string, unknown>;
        if ((x.roll !== 'skordare' && x.roll !== 'skotare') || typeof x.maskin_id !== 'string' || typeof x.datum !== 'string') return [];
        return [{ roll: x.roll as 'skordare' | 'skotare', maskin_id: x.maskin_id, namn: typeof x.namn === 'string' ? x.namn : null, forare: typeof x.forare === 'string' ? x.forare : null, datum: x.datum }];
      })
    : [];
  const r = o.regn as Record<string, unknown> | null | undefined;
  const regn = r && typeof r.datum === 'string' && typeof r.mm === 'number' && Number.isFinite(r.mm) ? { datum: r.datum, mm: r.mm } : null;
  return { maskiner, regn };
}
