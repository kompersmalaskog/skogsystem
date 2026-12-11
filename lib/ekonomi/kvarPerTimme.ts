// Kvar per körd timme — vad en maskin lämnar per G15-timme efter sina egna
// kostnader och sin värdeminskning (Martin 2026-12-11: "en jätte bra
// överblick där det går bäst och sämst så vi kan ta bra beslut").
//
// ÄRLIGHETSREGELN: intäkt, kostnad och timmar räknas på SAMMA månader, och
// bara på månader där maskinen har både bokförd intäkt och bokförd lön.
// Bokföringen släpar olika mycket per serie (2026-12-11: lön t.o.m. 18 sep,
// kundfakturor t.o.m. 26 okt) — räknar man timmarna till idag men
// intäkten till oktober blir en maskin orättvist dålig, och räknar man
// intäkten utan lönen blir den orättvist bra. Båda felen gjordes i
// chatten innan den här regeln fanns.
//
// Bokförd avskrivning (78xx) tas aldrig med — värdeminskningen är appens
// kalkyl (lib/ekonomi/vardeminskning.ts), och båda vore dubbel kostnad.
// Gemensamma kostnader (ledning, kontor, försäkring) ligger utan
// kostnadsställe och ingår inte: talet är vad maskinen BIDRAR med.
//
// Summan är summan av det som visas: varje rad i uppdelningen avrundas till
// hela kronor per timme, och "kvar" är de avrundade raderna ihop.

import { vardeminskningPeriod, arSaldForAr, type MaskinVardeminskning } from './vardeminskning';

export type ManadKostnader = {
  drivmedel: number;
  drift_service: number;
  loner: number;
  avskrivning: number;
  ovrigt: number;
  total: number;
};

export type ManadEkonomi = { intakter: number; kostnader: ManadKostnader };

export type KvarIn = {
  maskin_id: string;
  namn: string;
  /** dim_maskin.maskin_typ: Harvester | Forwarder | annat/null */
  typ: string | null;
  /** Bokfört per månad (YYYY-MM) på maskinens kostnadsställen. */
  perManad: Record<string, ManadEkonomi>;
  /** G15-timmar per månad (YYYY-MM), ur fakt_tid via g15Sek. */
  g15PerManad: Record<string, number>;
  vardeminskning: MaskinVardeminskning;
};

export type Del = 'intakt' | 'lon' | 'diesel' | 'drift' | 'ovrigt' | 'vardeminskning';

export type PerTimme = Record<Del, number>;

export type KvarRad = {
  maskin_id: string;
  namn: string;
  typ: string | null;
  status: 'ok' | 'inga_timmar' | 'ej_bokfort';
  /** Månaderna som räknats (YYYY-MM, stigande). */
  manader: string[];
  timmar: number;
  /** Hela kronor per timme, var del avrundad för sig. Kostnader positiva. */
  perTimme: PerTimme | null;
  /** = intakt − alla kostnader i perTimme (de avrundade talen). */
  kvar: number | null;
  /** Kr kvar totalt i de räknade månaderna (oavrundat, för snittet). */
  kvarKr: number | null;
  /** Ingen värdeminskning räknad: såld maskin eller saknat kr/tim. */
  utanVardeminskning: 'sald' | 'saknas' | null;
  /** En mening om varför raden ligger under typens bästa, eller null. */
  skal: string | null;
};

export type KvarResultat = {
  rader: KvarRad[];
  /** SUM(kvar kr) / SUM(timmar) över raderna med status ok. */
  snitt: { kvar: number; timmar: number } | null;
};

const MANAD_KORT = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];

/** "jan–aug", "mar", eller "6 mån, jan–sep" när det finns luckor. */
export function manadSpann(manader: string[]): string {
  if (manader.length === 0) return '';
  const nr = (m: string) => Number(m.slice(5, 7));
  const forsta = MANAD_KORT[nr(manader[0]) - 1];
  const sista = MANAD_KORT[nr(manader[manader.length - 1]) - 1];
  if (manader.length === 1) return forsta;
  const sammanhangande = nr(manader[manader.length - 1]) - nr(manader[0]) + 1 === manader.length;
  return sammanhangande ? `${forsta}–${sista}` : `${manader.length} mån, ${forsta}–${sista}`;
}

/** En månad räknas när den har bokförd intäkt, bokförd lön och körda timmar. */
export function arKomplettManad(e: ManadEkonomi | undefined, timmar: number): boolean {
  return !!e && e.intakter > 0 && e.kostnader.loner > 0 && timmar > 0;
}

const DEL_TEXT: Record<Exclude<Del, 'intakt'>, string> = {
  lon: 'Högre förarlön per timme',
  diesel: 'Mer diesel per timme',
  drift: 'Mer reparationer och service per timme',
  ovrigt: 'Högre övriga kostnader per timme',
  vardeminskning: 'Högre värdeminskning per timme',
};

const typOrd = (typ: string | null) =>
  typ === 'Harvester' ? 'skördarna' : typ === 'Forwarder' ? 'skotarna' : 'maskinerna';

const kr = (n: number) => `${Math.round(n).toLocaleString('sv-SE')} kr`;

export function byggKvarPerTimme(maskiner: KvarIn[], ar: number): KvarResultat {
  const rader: KvarRad[] = maskiner.map(m => {
    const allaTimmar = Object.values(m.g15PerManad).reduce((s, h) => s + (h || 0), 0);
    const manader = Object.keys(m.perManad)
      .filter(k => arKomplettManad(m.perManad[k], m.g15PerManad[k] || 0))
      .sort();
    const tom = {
      maskin_id: m.maskin_id, namn: m.namn, typ: m.typ, manader,
      perTimme: null, kvar: null, kvarKr: null, utanVardeminskning: null, skal: null,
    };
    if (manader.length === 0) {
      return { ...tom, timmar: 0, status: allaTimmar > 0 ? 'ej_bokfort' : 'inga_timmar' } as KvarRad;
    }
    let timmar = 0, intakt = 0, lon = 0, diesel = 0, drift = 0, ovrigt = 0;
    for (const k of manader) {
      const e = m.perManad[k];
      timmar += m.g15PerManad[k] || 0;
      intakt += e.intakter;
      lon += e.kostnader.loner;
      diesel += e.kostnader.drivmedel;
      drift += e.kostnader.drift_service;
      ovrigt += e.kostnader.ovrigt;   // 78xx (avskrivning) medvetet utanför
    }
    const vm = vardeminskningPeriod(m.vardeminskning, timmar, ar);
    const utanVardeminskning: KvarRad['utanVardeminskning'] =
      vm != null ? null : arSaldForAr(m.vardeminskning, ar) ? 'sald' : 'saknas';
    const perTimme: PerTimme = {
      intakt: Math.round(intakt / timmar),
      lon: Math.round(lon / timmar),
      diesel: Math.round(diesel / timmar),
      drift: Math.round(drift / timmar),
      ovrigt: Math.round(ovrigt / timmar),
      vardeminskning: Math.round((vm || 0) / timmar),
    };
    const kvar = perTimme.intakt - perTimme.lon - perTimme.diesel - perTimme.drift - perTimme.ovrigt - perTimme.vardeminskning;
    const kvarKr = intakt - lon - diesel - drift - ovrigt - (vm || 0);
    return { ...tom, status: 'ok', timmar, perTimme, kvar, kvarKr, utanVardeminskning } as KvarRad;
  });

  // Varför ligger raden under typens bästa? Den del som skiljer mest i
  // kronor per timme mot bästa maskinen av samma typ — en mening, aldrig
  // en gissning: bara med minst två räknade maskiner av typen.
  const ok = rader.filter(r => r.status === 'ok');
  for (const r of ok) {
    const sammaTyp = ok.filter(o => o.typ === r.typ);
    if (sammaTyp.length < 2) continue;
    const bast = sammaTyp.reduce((a, b) => (b.kvar! > a.kvar! ? b : a));
    if (bast === r || bast.kvar === r.kvar) continue;
    const a = r.perTimme!, b = bast.perTimme!;
    const skillnader: [Del, number][] = [
      ['intakt', b.intakt - a.intakt],
      ['lon', a.lon - b.lon],
      ['diesel', a.diesel - b.diesel],
      ['drift', a.drift - b.drift],
      ['ovrigt', a.ovrigt - b.ovrigt],
      ['vardeminskning', a.vardeminskning - b.vardeminskning],
    ];
    const [del, diff] = skillnader.reduce((x, y) => (y[1] > x[1] ? y : x));
    if (diff <= 0) continue;
    r.skal = del === 'intakt'
      ? `Lägre intäkt per timme än ${bast.namn}: ${kr(a.intakt)} mot ${kr(b.intakt)}`
      : `${DEL_TEXT[del]} än ${bast.namn}: ${kr(a[del])} mot ${kr(b[del])}`;
    if (sammaTyp.length >= 3 && r === sammaTyp.reduce((x, y) => (y.kvar! < x.kvar! ? y : x))) {
      r.skal = `Lägst bland ${typOrd(r.typ)}. ${r.skal}`;
    }
  }

  rader.sort((x, y) => {
    if (x.status === 'ok' && y.status === 'ok') return y.kvar! - x.kvar!;
    if (x.status === 'ok') return -1;
    if (y.status === 'ok') return 1;
    return x.namn.localeCompare(y.namn, 'sv');
  });

  const sumKr = ok.reduce((s, r) => s + r.kvarKr!, 0);
  const sumH = ok.reduce((s, r) => s + r.timmar, 0);
  return { rader, snitt: sumH > 0 ? { kvar: Math.round(sumKr / sumH), timmar: sumH } : null };
}
