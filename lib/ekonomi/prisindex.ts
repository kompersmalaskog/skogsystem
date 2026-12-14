// Prisindex — priset mot kund följer Skogsmaskinindex (Martin 2026-12-14:
// "så inköparna kan se det också så ingen känner sig lurad").
//
// nytt pris = baspris × (indexvärde nu / indexvärde basmånaden)
//
// Indexvärdena skrivs in för hand en gång i månaden ur prenumerationen på
// transportindex.se (SBIX tar fram serierna sedan 2026, SCB t.o.m. 2025).
// Appen hittar aldrig på ett värde: saknas basmånadens eller en senare månads
// värde står det så, och inget nytt pris räknas.

import type { Dokument } from '@/lib/arbetsmiljo/dokument';

// T23 = maskin + lön, alltså hela timpriset. T14 (utan lön) används bara med
// separat lönereglering — läggs till den dag ett avtal behöver det.
export const SERIER = [
  { id: 'T23_skordare', namn: 'Skördare med lön (T23)' },
  { id: 'T23_skotare', namn: 'Skotare med lön (T23)' },
] as const;
export type SerieId = (typeof SERIER)[number]['id'];
export const serieNamn = (id: string) => SERIER.find(s => s.id === id)?.namn ?? id;

export type IndexVarde = { serie: string; manad: string; varde: number }; // manad = 'YYYY-MM-01'
export type IndexAvtal = {
  id: string;
  namn: string;
  kund: string | null;
  serie: string;
  enhet: string;          // "kr per timme" | "kr per m³fub"
  baspris: number;
  basmanad: string;       // 'YYYY-MM-01'
  /** Fast tillägg som inte indexeras (ForestLink +10 kr/h). Fakturapris = grundpris indexerat + tillägg. */
  tillagg?: number;
};

export type Justering =
  | { status: 'ok'; basVarde: number; nuVarde: number; nuManad: string; forandringProcent: number; nyttPris: number }
  | { status: 'saknar_bas' }
  | { status: 'saknar_nu' };

const MANADER = ['januari', 'februari', 'mars', 'april', 'maj', 'juni', 'juli', 'augusti', 'september', 'oktober', 'november', 'december'];
export const manadText = (iso: string) => { const [a, m] = iso.split('-').map(Number); return `${MANADER[m - 1]} ${a}`; };

/** Pris med två decimaler när det är under 1 000 kr (kr per m³), annars hela kronor. */
export const avrundaPris = (p: number) => (p < 1000 ? Math.round(p * 100) / 100 : Math.round(p));

/** Det senaste indexvärdet i serien (efter basmånaden) mot basmånadens. */
export function justering(avtal: IndexAvtal, varden: IndexVarde[]): Justering {
  const serie = varden.filter(v => v.serie === avtal.serie && Number(v.varde) > 0);
  const bas = serie.find(v => v.manad.slice(0, 7) === avtal.basmanad.slice(0, 7));
  if (!bas) return { status: 'saknar_bas' };
  const senare = serie.filter(v => v.manad.slice(0, 7) > avtal.basmanad.slice(0, 7)).sort((a, b) => b.manad.localeCompare(a.manad));
  if (!senare.length) return { status: 'saknar_nu' };
  const nu = senare[0];
  const kvot = Number(nu.varde) / Number(bas.varde);
  return {
    status: 'ok',
    basVarde: Number(bas.varde),
    nuVarde: Number(nu.varde),
    nuManad: nu.manad,
    forandringProcent: Math.round((kvot - 1) * 1000) / 10,
    nyttPris: avrundaPris(Number(avtal.baspris) * kvot) + Number(avtal.tillagg ?? 0),
  };
}

/** Priset på fakturan idag: grundpris + fast tillägg. */
export const prisIdag = (a: IndexAvtal) => Number(a.baspris) + Number(a.tillagg ?? 0);

const kr = (n: number) => n.toLocaleString('sv-SE', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
const tal = (n: number) => n.toLocaleString('sv-SE', { maximumFractionDigits: 2 });
/** Alltid en decimal — så att +1,0 % och +13,4 % står likadant under varandra. */
const procent1 = (p: number) => `${p > 0 ? '+' : p < 0 ? '−' : '±'}${Math.abs(p).toLocaleString('sv-SE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`;
const procent = (p: number) => `${p > 0 ? '+' : p < 0 ? '−' : '±'}${tal(Math.abs(p))} %`;

/** Raden i appen: "1 275 → 1 323 kr per timme (+3,8 %)". */
export function justeringText(avtal: IndexAvtal, j: Justering): string {
  if (j.status === 'saknar_bas') return `Indexvärdet för ${manadText(avtal.basmanad)} saknas`;
  if (j.status === 'saknar_nu') return `Inget indexvärde efter ${manadText(avtal.basmanad)} än`;
  return `${kr(prisIdag(avtal))} → ${kr(j.nyttPris)} ${avtal.enhet} (${procent(j.forandringProcent)})`;
}

/** A4:n till inköparen — samma tal och samma formel som appen, steg för steg. */
export function prisjusteringDokument(avtal: IndexAvtal, j: Extract<Justering, { status: 'ok' }>, giltigFran: string): Dokument {
  return {
    titel: 'Prisjustering enligt index',
    filnamn: `prisjustering-${avtal.namn.toLowerCase().replace(/[^a-z0-9åäö]+/g, '-')}-${j.nuManad.slice(0, 7)}`,
    fakta: [
      ...(avtal.kund ? [{ etikett: 'Kund', varde: avtal.kund }] : []),
      { etikett: 'Avtal', varde: avtal.namn },
      { etikett: 'Index', varde: `Skogsmaskinindex, ${serieNamn(avtal.serie)}` },
      { etikett: 'Gäller från', varde: giltigFran },
    ],
    svar: `Nytt pris: ${kr(j.nyttPris)} ${avtal.enhet} (${procent(j.forandringProcent)})`,
    sektioner: [{
      rubrik: 'Så är priset räknat',
      under: 'Nytt pris = baspris × (indexvärde nu ÷ indexvärde basmånaden)',
      rader: [
        { titel: 'Baspris', status: `${kr(Number(avtal.baspris))} ${avtal.enhet}`, text: `Avtalat pris i ${manadText(avtal.basmanad)}` },
        { titel: `Index ${manadText(avtal.basmanad)}`, status: tal(j.basVarde), text: 'Basmånaden' },
        { titel: `Index ${manadText(j.nuManad)}`, status: tal(j.nuVarde), text: 'Senast publicerade värdet' },
        { titel: 'Förändring', status: procent(j.forandringProcent), text: `${tal(j.nuVarde)} ÷ ${tal(j.basVarde)}` },
        { titel: 'Nytt pris', status: `${kr(j.nyttPris)} ${avtal.enhet}`, text: `${kr(Number(avtal.baspris))} × ${tal(j.nuVarde)} ÷ ${tal(j.basVarde)}` },
      ],
    }],
    not: 'Indexvärdena kommer från Skogsmaskinindex (Skogsentreprenörerna, transportindex.se) och kan kontrolleras där. Justeringen gäller åt båda hållen.',
  };
}

// ── Vad har blivit dyrare? ─────────────────────────────────────────────────────────────────────────────────────────
// Indexet är en korg av kostnader. Varje kostnads påverkan på priset = hur stor del av korgen den var i basmånaden ×
// hur mycket den själv har ändrats. Diesel som är 14 kr av varje 100 kr och blivit 97 % dyrare lyfter priset 13,4 %.

export type IndexDel = { serie: string; manad: string; del: string; varde: number; andel: number };

/** Sju kostnadsslag i indexet → fem ord man förstår direkt. */
export const GRUPPER = [
  { id: 'diesel', namn: 'Diesel', delar: ['diesel'] },
  { id: 'lon', namn: 'Löner', delar: ['lon'] },
  { id: 'maskin', namn: 'Själva maskinen', delar: ['avskrivning', 'ranta'], forklaring: 'köpet och räntan' },
  { id: 'reparation', namn: 'Reparationer och däck', delar: ['reparation', 'dack'] },
  { id: 'kontor', namn: 'Kontor och administration', delar: ['administration'] },
] as const;

export type GruppForklaring = {
  id: string;
  namn: string;
  /** Kr av varje 100 kr i basmånaden, hela kronor. */
  avHundra: number;
  /** Hur mycket gruppen själv blivit dyrare, i %. */
  forandringProcent: number;
  /** Procentenheter av prishöjningen, en decimal. Summan = totalens förändring. */
  paverkan: number;
};
export type Forklaring = { serie: string; basmanad: string; nuManad: string; total: number; grupper: GruppForklaring[] };

/** Avrundar så att delarna summerar exakt till målet (största resten först) — summan är summan av det som visas. */
export function avrundaTillSumma(varden: number[], mal: number, steg: number): number[] {
  const skala = 1 / steg;
  const malI = Math.round(mal * skala);
  const golv = varden.map(v => Math.floor(v * skala));
  let kvar = malI - golv.reduce((a, b) => a + b, 0);
  const ordning = varden.map((v, i) => ({ i, rest: v * skala - golv[i] })).sort((a, b) => (kvar >= 0 ? b.rest - a.rest : a.rest - b.rest));
  const ut = [...golv];
  for (let k = 0; kvar !== 0 && k < 10 * ordning.length; k++) {
    const { i } = ordning[k % ordning.length];
    if (kvar > 0) { ut[i] += 1; kvar -= 1; } else { ut[i] -= 1; kvar += 1; }
  }
  return ut.map(x => Math.round(x) / skala);
}

/**
 * Förklaringen för en serie mellan två månader. null om något kostnadsslag saknas i någon av månaderna —
 * då säger appen det i stället för att visa en halv bild.
 */
export function forklaring(serie: string, basmanad: string, nuManad: string, totalProcent: number, delar: IndexDel[]): Forklaring | null {
  const las = (manad: string) => new Map(delar.filter(d => d.serie === serie && d.manad.slice(0, 7) === manad.slice(0, 7)).map(d => [d.del, d]));
  const bas = las(basmanad), nu = las(nuManad);
  const alla = GRUPPER.flatMap(g => [...g.delar]);
  if (alla.some(d => !bas.get(d) || !nu.get(d) || !(Number(bas.get(d)!.varde) > 0))) return null;
  const rå = GRUPPER.map(g => {
    let andel = 0, pav = 0;
    for (const d of g.delar) {
      const b = bas.get(d)!, n = nu.get(d)!;
      andel += Number(b.andel);
      pav += Number(b.andel) * (Number(n.varde) / Number(b.varde) - 1);
    }
    return { id: g.id, namn: g.namn, andel, pav, forandring: andel > 0 ? (pav / andel) * 100 : 0 };
  });
  const paverkan = avrundaTillSumma(rå.map(r => r.pav), totalProcent, 0.1);
  const avHundra = avrundaTillSumma(rå.map(r => r.andel), 100, 1);
  return {
    serie, basmanad, nuManad, total: totalProcent,
    grupper: rå.map((r, i) => ({ id: r.id, namn: r.namn, avHundra: avHundra[i], forandringProcent: Math.round(r.forandring), paverkan: paverkan[i] }))
      .sort((a, b) => b.paverkan - a.paverkan),
  };
}

/** "nästan dubbelt så dyr", "en tiondel dyrare" … — talet med ord, för meningen överst. */
export function dyrareOrd(p: number): string {
  if (p >= 90 && p < 110) return 'nästan dubbelt så dyr';
  if (p >= 110) return `${Math.round(p / 100 + 1)} gånger så dyr`;
  if (p < 0) return `${Math.abs(p)} % billigare`;
  return `${p} % dyrare`;
}

/** En mening som ett barn förstår: vad som drivit priset mest. */
export function forklaringMening(f: Forklaring): string {
  const [storst] = f.grupper;
  if (!storst || f.total === 0) return 'Kostnaderna är desamma som när priset sattes.';
  const huvud = f.total > 0 ? 'blivit dyrare' : 'blivit billigare';
  if (storst.paverkan / f.total >= 0.5) {
    return `Det är mest ${storst.namn.toLowerCase()} som ${huvud}: ${dyrareOrd(storst.forandringProcent)} sedan ${manadText(f.basmanad)}.`;
  }
  return `Flera kostnader har ${huvud} sedan ${manadText(f.basmanad)}, mest ${storst.namn.toLowerCase()}.`;
}

const SERIE_ORD: Record<string, string> = { T23_skordare: 'skördare', T23_skotare: 'skotare' };

/**
 * EN prisjustering för alla avtal (Martin 2026-12-14: "när jag vill skicka indexet så ska det ju vara på alla maskiner").
 * Avtal utan uträknat pris (saknat indexvärde) står med en rad som säger det, aldrig ett påhittat pris.
 */
export function prisjusteringAllaDokument(avtal: IndexAvtal[], varden: IndexVarde[], delar: IndexDel[], giltigFran: string): Dokument {
  const rader = avtal.map(a => ({ a, j: justering(a, varden) }));
  const ok = rader.filter((r): r is { a: IndexAvtal; j: Extract<Justering, { status: 'ok' }> } => r.j.status === 'ok');
  const serier = [...new Set(ok.map(r => r.a.serie))];
  const per = serier.map(s => {
    const forsta = ok.find(r => r.a.serie === s)!;
    return { serie: s, j: forsta.j, bas: forsta.a.basmanad };
  });
  const svar = per.length === 0
    ? 'Inget nytt pris kan räknas än – indexvärden saknas.'
    : per.length === 1
      ? `Priserna ändras med ${procent(per[0].j.forandringProcent)}`
      : `Priserna ändras med ${per.map(p => `${procent(p.j.forandringProcent)} för ${SERIE_ORD[p.serie] ?? p.serie}`).join(' och ')}`;
  const harTillagg = avtal.some(a => Number(a.tillagg ?? 0) > 0);
  const basmanader = [...new Set(ok.map(r => r.a.basmanad.slice(0, 7)))];
  const nuManader = [...new Set(ok.map(r => r.j.nuManad.slice(0, 7)))];

  const sektioner: Dokument['sektioner'] = [{
    rubrik: 'Nya priser',
    under: harTillagg ? 'Fakturapris idag och från ' + giltigFran + '. ForestLink-tillägget (+10 kr per timme) ligger kvar och räknas inte upp.' : undefined,
    rader: rader.map(({ a, j }) => j.status === 'ok'
      ? { titel: a.namn, text: `Idag ${kr(prisIdag(a))} ${a.enhet} (${procent(j.forandringProcent)})`, status: `${kr(j.nyttPris)} ${a.enhet}` }
      : { titel: a.namn, text: j.status === 'saknar_bas' ? `Indexvärdet för ${manadText(a.basmanad)} saknas` : 'Inget nytt indexvärde än', status: `${kr(prisIdag(a))} ${a.enhet}`, ton: 'dampad' as const }),
  }];

  for (const p of per) sektioner.push(dyrareSektion(p.serie, p.bas, p.j.nuManad, p.j.forandringProcent, delar));

  return {
    titel: 'Prisjustering enligt index',
    filnamn: `prisjustering-${nuManader[0] ?? 'index'}`,
    fakta: [
      { etikett: 'Index', varde: 'Skogsmaskinindex T23 (maskin och lön)' },
      ...(basmanader.length === 1 && nuManader.length === 1 ? [{ etikett: 'Jämfört', varde: `${manadText(basmanader[0] + '-01')} till ${manadText(nuManader[0] + '-01')}` }] : []),
      { etikett: 'Gäller från', varde: giltigFran },
    ],
    svar,
    sektioner,
    not: 'Nytt pris = pris i basmånaden × (index nu ÷ index basmånaden). Indexvärdena kommer från Skogsmaskinindex (Skogsentreprenörerna, transportindex.se) och kan kontrolleras där. Justeringen gäller åt båda hållen.',
  };
}

/** "Vad har blivit dyrare? – skördare": meningen överst och en rad med stapel per kostnad. Delas av timpeng och ackord. */
export function dyrareSektion(serie: string, basmanad: string, nuManad: string, total: number, delar: IndexDel[]): Dokument['sektioner'][number] {
  const namn = SERIE_ORD[serie] ?? serie;
  const rubrik = `Vad har blivit dyrare? – ${namn}`;
  const f = forklaring(serie, basmanad, nuManad, total, delar);
  if (!f) return { rubrik, rader: [{ titel: 'Uppdelningen saknas för de här månaderna', ton: 'dampad' }] };
  const storst = Math.max(...f.grupper.map(g => Math.abs(g.paverkan)), 0.0001);
  return {
    rubrik,
    under: forklaringMening(f),
    hall: true,
    rader: [
      ...f.grupper.map(g => ({
        titel: g.namn,
        text: `${g.avHundra} kr av varje 100 kr · har blivit ${g.forandringProcent >= 0 ? `${g.forandringProcent} % dyrare` : `${Math.abs(g.forandringProcent)} % billigare`}`,
        status: procent1(g.paverkan),
        stapel: Math.max(0, g.paverkan) / storst,
      })),
      { titel: 'Hela priset', status: procent1(f.total) },
    ],
  };
}

export { kr as krText, procent as procentText, SERIE_ORD };
