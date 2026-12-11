// Kvar per körd timme — vad en maskin lämnar per G15-timme efter sina egna
// kostnader och sin värdeminskning (Martin 2026-12-11: "en jätte bra
// överblick där det går bäst och sämst så vi kan ta bra beslut").
//
// ALLT RÄKNAS PÅ DE DAGAR MASKINEN KÖRDE, ur appens egen data:
//   intäkt          = appens "vi körde in" (lib/ekonomi/kordIn.ts, prislistan)
//   diesel          = maskinens liter × dieselpriset (kr/l ur Fortnox)
//   förarlön        = arbetsrapportens timmar på maskinen × lön per förartimme (ur Fortnox)
//   reparationer    = G15-timmar × maskinens snitt per timme (ur Fortnox)
//   värdeminskning  = kalkylen (lib/ekonomi/vardeminskning.ts)
//
// Varför inte bokföringen rakt av: fakturor och lön bokas MÅNADEN EFTER
// jobbet och bokföringen släpar (2026-12-11: lön t.o.m. 18 sep, fakturor
// t.o.m. 26 okt). Första versionen parade ihop timmar och bokföring per
// kalendermånad — H8E -26 räknades då på 597 av 1 425 timmar och juli fick
// 370 tkr faktura mot 3 timmar (reverterad, PR 1373). Fortnox används här
// bara till SATSER (kr/l, kr/förartimme, kr/G15h) över så lång tid som det
// finns bokfört, där en månads förskjutning knappt märks.
//
// Gemensamma kostnader (utan kostnadsställe) ingår inte. Summan är summan
// av det som visas: varje rad avrundas till hela kr/h, "kvar" är raderna ihop.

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

/** Satser per maskin, ur bokfört i Fortnox. null = går inte att räkna (inget bokfört). */
export type Satser = {
  lonPerForartimme: number | null;
  driftPerG15h: number | null;
};

const foregaendeManad = (ym: string) => {
  const [a, m] = ym.split('-').map(Number);
  return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, '0')}`;
};

/**
 * Lön per förartimme: bokförd lön delad med förarnas timmar MÅNADEN INNAN
 * (lönen betalas i efterskott). Reparationer m.m. per G15-timme: bokfört
 * delat med G15-timmarna t.o.m. sista månaden med något bokfört.
 */
export function beraknaSatser(
  perManad: Record<string, ManadEkonomi>,
  g15PerManad: Record<string, number>,
  forartimPerManad: Record<string, number>,
): Satser {
  let lon = 0, lonTim = 0;
  for (const [ym, e] of Object.entries(perManad)) {
    if (!(e.kostnader.loner > 0)) continue;
    const tim = forartimPerManad[foregaendeManad(ym)] || 0;
    if (tim <= 0) continue;   // lön utan förartimmar bakom: säger inget om timpriset
    lon += e.kostnader.loner;
    lonTim += tim;
  }
  const bokfordaManader = Object.keys(perManad).sort();
  const sista = bokfordaManader[bokfordaManader.length - 1];
  let drift = 0, h = 0;
  if (sista) {
    for (const e of Object.values(perManad)) drift += e.kostnader.drift_service + e.kostnader.ovrigt;
    for (const [ym, t] of Object.entries(g15PerManad)) if (ym <= sista) h += t || 0;
  }
  return {
    lonPerForartimme: lonTim > 0 ? lon / lonTim : null,
    driftPerG15h: h > 0 ? drift / h : null,
  };
}

/**
 * EN lön per förartimme för alla förare: all förarlön på maskinernas
 * kostnadsställen delad med alla förartimmar MÅNADEN INNAN, t.o.m. sista
 * månaden med lön bokförd. Per maskin gick det inte: H8E -23 och -26 delar
 * kostnadsställe (M12), så aprils lön för marsjobbet på -23 hamnade på -26
 * (937 kr/h), och en maskin som börjar mitt i perioden (EK26) fick en enda
 * månad att räkna på. Förarna har samma avtal, så en sats är ärligare.
 */
export function lonPerForartimmeGemensam(
  lonPerManad: Record<string, number>[],
  forartimPerManad: Record<string, number>[],
): number | null {
  const lon: Record<string, number> = {};
  for (const m of lonPerManad) for (const [ym, v] of Object.entries(m)) lon[ym] = (lon[ym] || 0) + (v || 0);
  const manader = Object.keys(lon).filter(ym => lon[ym] > 0).sort();
  if (!manader.length) return null;
  const forsta = foregaendeManad(manader[0]);
  const sista = manader[manader.length - 1];
  let l = 0, h = 0;
  for (const ym of manader) l += lon[ym];
  for (const m of forartimPerManad) for (const [ym, t] of Object.entries(m)) if (ym >= forsta && ym < sista) h += t || 0;
  return h > 0 ? l / h : null;
}

/** Dieselpris kr/l: bokförd diesel (56xx) på maskinernas kostnadsställen / deras liter, samma månader. */
export function dieselKrPerLiter(
  maskiner: { perManad: Record<string, ManadEkonomi>; literPerManad: Record<string, number> }[],
): number | null {
  let kr = 0, l = 0;
  for (const m of maskiner) {
    for (const [ym, e] of Object.entries(m.perManad)) {
      const liter = m.literPerManad[ym] || 0;
      if (!(e.kostnader.drivmedel > 0) || liter <= 0) continue;
      kr += e.kostnader.drivmedel;
      l += liter;
    }
  }
  return l > 0 ? kr / l : null;
}

export type KvarIn = {
  maskin_id: string;
  namn: string;
  /** dim_maskin.maskin_typ: Harvester | Forwarder | annat/null */
  typ: string | null;
  /** Periodens intäkt ur appen (vi körde in). */
  intakt: number;
  /** Periodens G15-timmar (fakt_tid via g15Sek). */
  g15: number;
  /** Periodens diesel i liter (fakt_tid.bransle_liter). */
  liter: number;
  /** Periodens förartimmar på maskinen (arbetsdag.arbetad_min / 60). */
  forartimmar: number;
  satser: Satser;
  vardeminskning: MaskinVardeminskning;
};

export type Del = 'intakt' | 'lon' | 'diesel' | 'drift' | 'vardeminskning';
export type PerTimme = Record<Del, number>;

export type KvarRad = {
  maskin_id: string;
  namn: string;
  typ: string | null;
  status: 'ok' | 'inga_timmar' | 'ingen_intakt';
  timmar: number;
  perTimme: PerTimme | null;
  /** = intakt − alla kostnader i perTimme (de avrundade talen). */
  kvar: number | null;
  /** Kr kvar totalt (oavrundat, för snittet). */
  kvarKr: number | null;
  /** Delar som inte kunde räknas (inget bokfört att ta satsen ur). */
  saknas: Del[];
  /** Ingen värdeminskning: såld maskin eller saknat kr/tim. */
  utanVardeminskning: 'sald' | 'saknas' | null;
  /** En mening om varför raden ligger under typens bästa, eller null. */
  skal: string | null;
};

export type KvarResultat = {
  rader: KvarRad[];
  /** SUM(kvar kr) / SUM(timmar) över raderna med status ok. */
  snitt: { kvar: number; timmar: number } | null;
};

const DEL_TEXT: Record<Exclude<Del, 'intakt'>, string> = {
  lon: 'Högre förarlön per timme',
  diesel: 'Mer diesel per timme',
  drift: 'Mer reparationer och service per timme',
  vardeminskning: 'Högre värdeminskning per timme',
};

const typOrd = (typ: string | null) =>
  typ === 'Harvester' ? 'skördarna' : typ === 'Forwarder' ? 'skotarna' : 'maskinerna';

const kr = (n: number) => `${Math.round(n).toLocaleString('sv-SE')} kr`;

export function byggKvarPerTimme(maskiner: KvarIn[], dieselPris: number | null, ar: number): KvarResultat {
  const rader: KvarRad[] = maskiner.map(m => {
    const tom = {
      maskin_id: m.maskin_id, namn: m.namn, typ: m.typ, timmar: m.g15,
      perTimme: null, kvar: null, kvarKr: null, saknas: [] as Del[], utanVardeminskning: null, skal: null,
    };
    if (!(m.g15 > 0)) return { ...tom, timmar: 0, status: 'inga_timmar' } as KvarRad;
    if (!(m.intakt > 0)) return { ...tom, status: 'ingen_intakt' } as KvarRad;

    const saknas: Del[] = [];
    const lonKr = m.satser.lonPerForartimme != null ? m.satser.lonPerForartimme * m.forartimmar : (saknas.push('lon'), 0);
    const dieselKr = dieselPris != null ? dieselPris * m.liter : (saknas.push('diesel'), 0);
    const driftKr = m.satser.driftPerG15h != null ? m.satser.driftPerG15h * m.g15 : (saknas.push('drift'), 0);
    const vm = vardeminskningPeriod(m.vardeminskning, m.g15, ar);
    const utanVardeminskning: KvarRad['utanVardeminskning'] =
      vm != null ? null : arSaldForAr(m.vardeminskning, ar) ? 'sald' : 'saknas';
    const h = m.g15;
    const perTimme: PerTimme = {
      intakt: Math.round(m.intakt / h),
      lon: Math.round(lonKr / h),
      diesel: Math.round(dieselKr / h),
      drift: Math.round(driftKr / h),
      vardeminskning: Math.round((vm || 0) / h),
    };
    const kvar = perTimme.intakt - perTimme.lon - perTimme.diesel - perTimme.drift - perTimme.vardeminskning;
    const kvarKr = m.intakt - lonKr - dieselKr - driftKr - (vm || 0);
    return { ...tom, status: 'ok', perTimme, kvar, kvarKr, saknas, utanVardeminskning } as KvarRad;
  });

  // Varför ligger raden under typens bästa? Den del som skiljer mest i kr
  // per timme mot bästa maskinen av samma typ — bara med minst två räknade.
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
