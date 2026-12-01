// Markägarrapportens vymodell — ALL text, alla tal och alla avrundningar. Sidan ritar bara.
//
// Rapporten ska gå att förstå för ett barn (Martin 2026-10-21): varje del är en fråga i vanliga ord och svaret står
// först. Slutrapporten (2026-12-01) går till virkesköparen (Vida) inför mötet med markägaren: inga kronor, inga
// volymer, ingen jämförelse med resten av Sverige. Facit: Husjönäs och Akelius Tåget i vy.test.ts.

import { SORTIMENTFARG } from '@/lib/design/tokens';
import { tradslagStil } from '@/lib/tradslag';
import type { MarkagarRapport } from './types';
import { GROV_CM } from './slut';

/** Heltal med svenska tusentalsavgränsare (vanligt mellanslag, så det går att söka och testa på). */
export function heltal(n: number): string {
  const r = Math.round(n);
  const s = String(Math.abs(r)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return (r < 0 ? '−' : '') + s;
}

/** Heltalsprocent som alltid summerar till 100 (största-rest-metoden). Tom eller nollsumma → nollor. */
export function procentSomSummerar(varden: number[]): number[] {
  const summa = varden.reduce((s, v) => s + Math.max(0, v), 0);
  if (summa <= 0) return varden.map(() => 0);
  const exakta = varden.map(v => (Math.max(0, v) / summa) * 100);
  const golv = exakta.map(Math.floor);
  let kvar = 100 - golv.reduce((s, v) => s + v, 0);
  const ordning = exakta
    .map((v, i) => ({ i, rest: v - golv[i] }))
    .sort((a, b) => b.rest - a.rest || a.i - b.i);
  for (const { i } of ordning) {
    if (kvar <= 0) break;
    golv[i] += 1;
    kvar -= 1;
  }
  return golv;
}

/**
 * Andelen friska som ett enkelt bråk: minsta nämnare av 2, 3, 4, 5 och 10 där bråket ligger inom 3 procentenheter
 * (bara bråk man ser framför sig — "9 av 10", aldrig "7 av 8").
 * Både friska och rötade måste få minst ett träd (annars säger bilden "alla friska" fast några var rötade).
 * null = inget enkelt bråk passar; sidan skriver då procent i stället.
 */
export function enkeltBrak(andelFriska: number): { friska: number; av: number } | null {
  if (!(andelFriska > 0 && andelFriska < 1)) return null;
  for (const av of [2, 3, 4, 5, 10]) {
    const friska = Math.round(andelFriska * av);
    if (friska <= 0 || friska >= av) continue;
    if (Math.abs(friska / av - andelFriska) <= 0.03) return { friska, av };
  }
  return null;
}

export type Stapeldel = { nyckel: string; andel: number; farg: string };
export type VyRad = {
  nyckel: string;
  namn: string;
  under?: string;
  hoger: string;
  hogerUnder?: string;
  /** Prickens färg; kontur bara där fyllningen inte syns mot kortet. */
  farg?: string;
  kontur?: string | null;
};

/**
 * Slutrapporten (Martin 2026-12-01): går till Vida inför mötet med markägaren. INGA kronor, inga volymer (bara
 * fördelningen, och den är ungefärlig), ingen jämförelse med "vanligt i Sverige". Sidan och PDF:en visar exakt
 * samma vy.
 */
export type RapportVy = {
  /** Avverkningens namn och skogsägaren. */
  namn: string;
  skogsagare: string | null;
  /** "Till Vida inför mötet med Akelius" — eller till skogsägaren. null = ingen mottagare känd. */
  mottagare: string | null;
  /** Knappens text: "Skicka till Vida" / "Skicka till markägaren". */
  knapp: string;
  /** Filnamn utan ändelse för PDF:en ("markagarrapport-husjonas-1-18-je-g-lrk-25"). */
  filnamn: string;
  huvud: string;
  svar: string;
  underSvar: string;
  virket: { stapel: Stapeldel[]; rader: VyRad[]; fakta: string[]; not: string } | null;
  trad: { stapel: Stapeldel[]; rader: VyRad[] } | null;
  grovlek: { rader: GrovlekRad[]; not: string } | null;
  granar: GranVy | null;
  nar: { rader: VyRad[] } | null;
  matning: { rader: VyRad[] } | null;
  hansyn: { rader: VyRad[]; foton: { url: string; text: string }[] } | null;
  kontakt: { rader: VyRad[] } | null;
  /** Omgångarnas namn på kartan ("Augusti", "September"). */
  kartEtiketter: { lat: number; lng: number; text: string }[];
  /** Bara på sidan: det som ska vara gjort innan rapporten skickas. */
  innanSkicka: string[];
};

export type GrovlekRad = { nyckel: string; namn: string; antal: number; andel: number; hoger: string };

export type GranVy = {
  /** null = inget enkelt bråk; då ritas inga små granar. */
  bild: { friska: number; rotade: number } | null;
  rubrik: string;
  text: string | null;
  /** "Föraren kapade bort rötan på 120 granar …" — null när ingen kapades bort. */
  avkap: string | null;
};

// Sortimentgrupperna i ordning mörkast (mest värt) först. aggregate.ts ger Timmer/Klentimmer/Kubb/Massa/Energi/Övrigt.
const VIRKE: { nyckel: keyof typeof SORTIMENTFARG; namn: string; forklaring: string; grupper: string[] }[] = [
  { nyckel: 'timmer', namn: 'Timmer', forklaring: 'blir plankor och brädor', grupper: ['Timmer', 'Klentimmer'] },
  { nyckel: 'kubb', namn: 'Kubb', forklaring: 'blir korta brädor', grupper: ['Kubb'] },
  { nyckel: 'massa', namn: 'Massaved', forklaring: 'blir papper', grupper: ['Massa'] },
  { nyckel: 'ovrigt', namn: 'Övrigt', forklaring: 'blir ved och flis', grupper: ['Energi', 'Övrigt'] },
];

function byggVirket(d: MarkagarRapport): RapportVy['virket'] {
  const delar = VIRKE
    .map(v => ({
      ...v,
      volym: d.fordelning.filter(f => v.grupper.includes(f.grupp)).reduce((s, f) => s + f.volym_m3sub, 0),
    }))
    .filter(v => Math.round(v.volym) > 0);
  if (delar.length === 0) return null;
  const pct = procentSomSummerar(delar.map(v => v.volym));
  return {
    stapel: delar.map(v => ({ nyckel: v.nyckel, andel: v.volym, farg: SORTIMENTFARG[v.nyckel] })),
    // Ingen volym (Martin 2026-12-01): bara fördelningen, och den är ungefärlig.
    rader: delar.map((v, i) => ({
      nyckel: v.nyckel,
      namn: v.namn,
      under: v.forklaring,
      hoger: `ca ${pct[i]} %`,
      farg: SORTIMENTFARG[v.nyckel],
    })),
    fakta: virketFakta(d),
    not: 'Ungefärligt – skördarens mätning. Det officiella är Vidas mätbesked.',
  };
}

/** "9 av 10 grova barrträd gav timmer" och vad björken blev. */
function virketFakta(d: MarkagarRapport): string[] {
  const s = d.slut;
  if (!s) return [];
  const ut: string[] = [];
  const g = s.grova_barr;
  if (g.totalt >= 10) {
    const andel = g.timmer / g.totalt;
    const brak = enkeltBrak(andel);
    const mening = g.timmer === g.totalt ? 'Alla grova granar och tallar gav timmer.'
      : brak ? `${brak.friska} av ${brak.av} grova granar och tallar gav timmer.`
      : `${Math.round(andel * 100)} % av de grova granarna och tallarna gav timmer.`;
    ut.push(`${mening} Grova = minst ${GROV_CM} cm tjocka.`);
  }
  const bjorkTotal = Object.values(s.bjork).reduce((x, v) => x + v, 0);
  if (bjorkTotal >= 1) {
    // Grupperna som i "Vad blev virket?"; okänt räknas inte (Unclassified).
    const perVirke = VIRKE.map(v => ({ v, volym: v.grupper.reduce((x, g2) => x + (s.bjork[g2] ?? 0), 0) }));
    const kand = perVirke.filter(x => x.v.nyckel !== 'ovrigt' || x.volym > 0).filter(x => x.volym > 0).sort((a, b) => b.volym - a.volym);
    const total = perVirke.reduce((x, y) => x + y.volym, 0);
    if (kand.length > 0 && total > 0) {
      const storst = kand[0];
      const andel = storst.volym / total;
      const namn = storst.v.namn.toLowerCase();
      if (andel >= 0.95) ut.push(`Björken blev ${namn}.`);
      else {
        const brak = enkeltBrak(andel);
        ut.push(`Björken blev mest ${namn} (${brak ? `${brak.friska} av ${brak.av}` : `${Math.round(andel * 100)} %`}).`);
      }
    }
  }
  return ut;
}

/** Rapportens trädslagsnamn ("Övr löv") till appens ("Övrigt löv"), så att färgen kommer ur TRADSLAG_STIL. */
function appensTradslag(namn: string): string {
  return namn === 'Övr löv' ? 'Övrigt löv' : namn;
}

function byggTrad(d: MarkagarRapport): RapportVy['trad'] {
  type Grupp = { namn: string; stilNamn: string; stammar: number; dbhSumma: number; dbhVikt: number };
  const grupper = new Map<string, Grupp>();
  const harBjork = d.tradslag.some(t => t.namn === 'Björk');
  const harLov = d.tradslag.some(t => appensTradslag(t.namn) === 'Övrigt löv');
  for (const t of d.tradslag) {
    const app = appensTradslag(t.namn);
    const lov = app === 'Björk' || app === 'Övrigt löv';
    const nyckel = lov ? 'löv' : app;
    const namn = lov
      ? (harBjork && harLov ? 'Björk och annat löv' : harBjork ? 'Björk' : 'Annat löv')
      : app;
    const stilNamn = lov ? (harBjork ? 'Björk' : 'Övrigt löv') : app;
    const g = grupper.get(nyckel) ?? { namn, stilNamn, stammar: 0, dbhSumma: 0, dbhVikt: 0 };
    g.stammar += t.stammar;
    if (t.medeldiameter_cm != null) {
      g.dbhSumma += t.medeldiameter_cm * t.stammar;
      g.dbhVikt += t.stammar;
    }
    grupper.set(nyckel, g);
  }
  const lista = [...grupper.values()].filter(g => g.stammar > 0).sort((a, b) => b.stammar - a.stammar);
  if (lista.length === 0) return null;
  return {
    stapel: lista.map((g, i) => ({ nyckel: g.namn, andel: g.stammar, farg: tradslagStil(g.stilNamn, i).fyll })),
    rader: lista.map((g, i) => {
      const stil = tradslagStil(g.stilNamn, i);
      return {
        nyckel: g.namn,
        namn: g.namn,
        under: g.dbhVikt > 0 ? `${heltal(g.dbhSumma / g.dbhVikt)} cm tjock i snitt` : undefined,
        hoger: `${heltal(g.stammar)} träd`,
        farg: stil.fyll,
        // Mot det mörka kortet syns vit björk, men en tunn grå kant skiljer den från bakgrundens vita text.
        kontur: stil.kontur,
      };
    }),
  };
}

function byggGranar(d: MarkagarRapport): GranVy | null {
  const r = d.rotrota;
  if (!(r.gran_stammar > 0)) return null;
  const lyckade = d.avkap_skicklighet.lyckade;
  const avkap = lyckade > 0
    ? `På ${heltal(lyckade)} ${lyckade === 1 ? 'gran' : 'granar'} kapade föraren bort den ruttna biten, så att resten av stammen blev timmer.`
    : null;
  if (r.gran_med_rot <= 0) {
    return { bild: null, rubrik: 'Alla granar var friska', text: null, avkap: null };
  }
  const rotProcent = (r.gran_med_rot / r.gran_stammar) * 100;
  const brak = enkeltBrak(1 - r.gran_med_rot / r.gran_stammar);
  if (brak) {
    const rotade = brak.av - brak.friska;
    return {
      bild: { friska: brak.friska, rotade },
      rubrik: `${brak.friska} av ${brak.av} granar var friska`,
      text: `${rotade} av ${brak.av} var rutten i roten.`,
      avkap,
    };
  }
  return {
    bild: null,
    rubrik: `${100 - Math.round(rotProcent)} % av granarna var friska`,
    text: `${Math.round(rotProcent)} % var rutten i roten.`,
    avkap,
  };
}

/** "Husjönäs 1:18 JE-G" → "husjonas-1-18-je-g" (filnamn utan å, ä, ö och skiljetecken). */
export function slug(s: string): string {
  return s.toLowerCase().replace(/[åä]/g, 'a').replace(/ö/g, 'o').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

const MAN_KORT = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
const MAN_LANG = ['Januari', 'Februari', 'Mars', 'April', 'Maj', 'Juni', 'Juli', 'Augusti', 'September', 'Oktober', 'November', 'December'];

function delar(iso: string): { ar: number; m: number; d: number } {
  const [ar, m, d] = iso.slice(0, 10).split('-').map(Number);
  return { ar, m, d };
}

/** "21 sep" ur ett ISO-datum. */
export function kortDatum(iso: string): string {
  const x = delar(iso);
  return `${x.d} ${MAN_KORT[x.m - 1] ?? ''}`;
}

/** "11–13 aug", "28 aug – 2 sep", "11 aug". */
export function datumSpann(fran: string, till: string): string {
  const a = delar(fran), b = delar(till);
  if (fran.slice(0, 10) === till.slice(0, 10)) return kortDatum(fran);
  if (a.ar === b.ar && a.m === b.m) return `${a.d}–${b.d} ${MAN_KORT[a.m - 1]}`;
  return `${kortDatum(fran)} – ${kortDatum(till)}`;
}

/** Var på trakten en omgång låg, i förhållande till de andra: "södra", "norra", "östra", "västra". null = går inte att säga. */
export function omgangDelar(omg: { lat: number | null; lng: number | null }[]): (string | null)[] {
  if (omg.length < 2 || omg.some(o => o.lat == null || o.lng == null)) return omg.map(() => null);
  const lat0 = omg.reduce((x, o) => x + o.lat!, 0) / omg.length;
  const lng0 = omg.reduce((x, o) => x + o.lng!, 0) / omg.length;
  const cos = Math.cos((lat0 * Math.PI) / 180);
  const ord = omg.map(o => {
    const dy = o.lat! - lat0, dx = (o.lng! - lng0) * cos;
    return Math.abs(dy) >= Math.abs(dx) ? (dy > 0 ? 'norra' : 'södra') : (dx > 0 ? 'östra' : 'västra');
  });
  return new Set(ord).size === ord.length ? ord : omg.map(() => null);
}

function byggNar(d: MarkagarRapport): { nar: RapportVy['nar']; kartEtiketter: RapportVy['kartEtiketter'] } {
  const s = d.slut;
  if (!s) return { nar: null, kartEtiketter: [] };
  const rader: VyRad[] = [];
  const omg = s.omgangar;
  const del = omgangDelar(omg);
  const manader = omg.map(o => `${o.fran.slice(0, 7)}|${o.till.slice(0, 7)}`);
  const egnaManader = omg.every(o => o.fran.slice(0, 7) === o.till.slice(0, 7)) && new Set(manader).size === manader.length;
  const kartEtiketter: RapportVy['kartEtiketter'] = [];
  omg.forEach((o, i) => {
    rader.push({
      nyckel: `omg-${o.fran}`,
      namn: `Avverkat ${datumSpann(o.fran, o.till)}`,
      under: del[i] ? `${del[i]} delen` : undefined,
      hoger: `${heltal(o.stammar)} träd`,
    });
    if (omg.length > 1 && o.lat != null && o.lng != null) {
      kartEtiketter.push({ lat: o.lat, lng: o.lng, text: egnaManader ? MAN_LANG[delar(o.fran).m - 1] : datumSpann(o.fran, o.till) });
    }
  });
  if (s.skotning_klar) {
    rader.push({
      nyckel: 'framkort',
      namn: 'Allt virke är framkört',
      under: s.avlagg > 0 ? `till ${s.avlagg === 1 ? 'avlägget' : `${s.avlagg} avlägg`} vid vägen` : undefined,
      hoger: kortDatum(s.skotning_klar),
    });
  } else if (omg.length > 0) {
    rader.push({ nyckel: 'framkort', namn: 'Virket körs fram', under: s.avlagg > 0 ? `till ${s.avlagg === 1 ? 'avlägget' : `${s.avlagg} avlägg`} vid vägen` : undefined, hoger: 'pågår' });
  }
  if (s.grot.anpassad) {
    rader.push({
      nyckel: 'grot',
      namn: 'Riset ligger i högar',
      under: 'tas ut som bränsle (GROT)',
      hoger: s.grot.hamtad ? `hämtat ${kortDatum(s.grot.hamtad)}` : '',
    });
  }
  return { nar: rader.length > 0 ? { rader } : null, kartEtiketter };
}

function byggMatning(d: MarkagarRapport): RapportVy['matning'] {
  const s = d.slut;
  if (!s) return null;
  const rader: VyRad[] = [];
  if (s.kontroller != null && s.kontroller > 0) {
    rader.push({
      nyckel: 'kontroller',
      namn: 'Skördarens mätning kontrollerades',
      under: 'stockar mättes om med klave och måttband',
      hoger: `${heltal(s.kontroller)} ${s.kontroller === 1 ? 'gång' : 'gånger'}`,
    });
  }
  if (s.langder) {
    const { bedomda, utanfor } = s.langder;
    if (utanfor === 0) {
      rader.push({ nyckel: 'langder', namn: 'Stockarnas längd', under: 'alla kapade i längder som Vida tillåter', hoger: 'alla' });
    } else {
      const pct = ((bedomda - utanfor) / bedomda) * 100;
      rader.push({
        nyckel: 'langder',
        namn: 'Stockarnas längd',
        under: 'kapade i längder som Vida tillåter',
        hoger: `${pct >= 99.95 ? '99,9' : pct.toFixed(1).replace('.', ',')} %`,
        hogerUnder: `${heltal(utanfor)} av ${heltal(bedomda)} utanför`,
      });
    }
  }
  return rader.length > 0 ? { rader } : null;
}

function byggHansyn(d: MarkagarRapport): RapportVy['hansyn'] {
  const s = d.slut;
  if (!s || s.hansyn.length === 0) return null;
  return {
    rader: s.hansyn.map(h => ({ nyckel: h.typ, namn: h.typ, hoger: `${heltal(h.antal)} st` })),
    foton: s.foton.map(f => ({ url: f.url, text: f.kommentar ? `${f.typ} · ${f.kommentar}` : f.typ })),
  };
}

function byggKontakt(d: MarkagarRapport): RapportVy['kontakt'] {
  const s = d.slut;
  if (!s) return null;
  const rader: VyRad[] = [];
  rader.push({ nyckel: 'kompersmala', namn: 'Kompersmåla Skog', under: s.kontakt?.namn, hoger: s.kontakt?.tel ?? '' });
  if (s.inkopare) rader.push({ nyckel: 'inkopare', namn: s.bolag ?? 'Virkesköparen', under: s.inkopare.namn, hoger: s.inkopare.tel ?? '' });
  return { rader };
}

function byggGrovlek(d: MarkagarRapport): RapportVy['grovlek'] {
  const g = d.slut?.grovlek ?? [];
  const total = g.reduce((x, k) => x + k.stammar, 0);
  if (total === 0) return null;
  const max = Math.max(...g.map(k => k.stammar));
  return {
    rader: g.map((k, i) => ({
      nyckel: `g${k.fran_cm}`,
      namn: k.till_cm == null ? `${k.fran_cm} cm och grövre` : i === 0 && k.fran_cm === 0 ? `under ${k.till_cm} cm` : `${k.fran_cm}–${k.till_cm} cm`,
      antal: k.stammar,
      andel: max > 0 ? k.stammar / max : 0,
      hoger: `${heltal(k.stammar)} träd`,
    })),
    not: 'Tjocklek i brösthöjd, mätt av skördaren.',
  };
}

function svarText(d: MarkagarRapport): { svar: string; underSvar: string } {
  const s = d.slut;
  const klar = !!(s && (s.skotning_klar || s.skordning_klar));
  const ha = d.oversikt.yta_ha;
  const haText = ha != null && ha > 0 ? ` på ${String(Math.round(ha * 10) / 10).replace('.', ',')} hektar` : '';
  return {
    svar: !s ? 'Så gick avverkningen' : klar ? 'Avverkningen är klar' : 'Avverkningen pågår',
    underSvar: `${heltal(d.oversikt.stammar)} träd${haText}`,
  };
}

export function byggRapportVy(d: MarkagarRapport): RapportVy {
  const namn = d.objekt.namn ?? d.objekt.objekt_id;
  const skogsagare = d.objekt.skogsagare?.trim() || null;
  const bolag = d.slut?.bolag ?? null;
  const mottagare = bolag
    ? (skogsagare ? `Till ${bolag} inför mötet med ${skogsagare}` : `Till ${bolag}`)
    : skogsagare ? `Till ${skogsagare}` : null;
  const { nar, kartEtiketter } = byggNar(d);
  const innanSkicka: string[] = [];
  const ek = d.slut?.egenkontroll;
  if (ek === 'pagaende') innanSkicka.push('Egenkontrollen är inte klar.');
  if (ek === 'saknas') innanSkicka.push('Egenkontrollen är inte gjord.');
  if (d.slut?.grot.anpassad) innanSkicka.push(`${bolag ?? 'Virkesköparen'} ska bekräfta GROT-avtalet skriftligt.`);
  return {
    namn,
    skogsagare,
    mottagare,
    knapp: bolag ? `Skicka till ${bolag}` : 'Skicka till markägaren',
    filnamn: `markagarrapport-${slug(namn) || d.objekt.objekt_id}`,
    huvud: namn,
    ...svarText(d),
    virket: byggVirket(d),
    trad: byggTrad(d),
    grovlek: byggGrovlek(d),
    granar: byggGranar(d),
    nar,
    matning: byggMatning(d),
    hansyn: byggHansyn(d),
    kontakt: byggKontakt(d),
    kartEtiketter,
    innanSkicka,
  };
}
